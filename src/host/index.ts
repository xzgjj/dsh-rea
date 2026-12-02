/**
 * Host half of the dsh-rea bundle.
 *
 * Mounts the `/rea/api/*` routes used by the workbench and the CLI, and mounts
 * the MCP client for the REA server from inside this plugin (desktop profiles
 * keep mcp-client Loader rows disabled). The MCP server is stdio; its tools
 * register as `mcp__rea__<tool>`.
 *
 * `webServer` is a hard dependency (the routes need it); `mcpManager` and
 * `tools` are optional and are read through `ctx.get` so the workbench still
 * loads in a profile without them.
 */

import { stat } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'

import {
  ERROR_CODES,
  ReaError,
  type CatalogView,
  type McpInfo,
  type TargetInfo,
} from '../shared/contract.js'
import { detectTargetKind } from '../shared/target.js'
import { resolveConfig, type ReaConfig } from './config.js'
import { runReaJob } from './exec.js'
import { JobManager } from './jobs.js'
import { countServerTools, mountMcpClient, type MountState } from './mcp-mount.js'
import { probeRuntime } from './runtime.js'
import { handleApi, type RouteDeps } from './routes.js'

/** Services this plugin needs before `apply` runs. */
export const inject = ['webServer']

interface WebRoute {
  kind: 'prefix' | 'exact' | 'fallback'
  path: string
  handler: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>
}

interface McpManagerLike {
  list(): readonly unknown[]
  restart(name: string): Promise<void>
}

interface ToolsLike {
  schemas(): ReadonlyArray<{ name: string; description?: string }>
}

interface HostContext {
  webServer: {
    register(route: WebRoute): () => void
  }
  get(name: 'mcpManager'): McpManagerLike | undefined
  get(name: 'tools'): ToolsLike | undefined
  plugin?(plugin: unknown, config?: unknown): unknown
  effect?(callback: () => () => void): () => void
}

interface McpView {
  name?: unknown
  status?: {
    state?: unknown
    toolCount?: unknown
    lastError?: unknown
    reason?: unknown
  }
}

const MAX_BODY_BYTES = 1 << 20

/**
 * Mount the Host half.
 *
 * @param ctx - Cordis host context.
 * @param rawConfig - the row's `config` mapping.
 * @throws ReaError `INVALID_REQUEST` when the config is malformed.
 */
export function apply(ctx: HostContext, rawConfig?: Record<string, unknown>): void {
  const config = resolveConfig(rawConfig)
  const mount: MountState = { status: 'idle' }

  const jobs = new JobManager({
    timeoutMs: config.jobTimeoutMs,
    maxJobs: config.maxJobs,
    maxOutputChars: config.maxOutputChars,
    run: (request, context) =>
      runReaJob(config, request, {
        timeoutMs: context.timeoutMs,
        signal: context.signal,
        maxOutputBytes: config.maxOutputChars * 4,
      }),
  })

  const deps: RouteDeps = {
    runtime: () => probeRuntime(config),
    mcp: async () => readMcp(ctx, config, mount),
    jobs,
    restart: async () => {
      await restartServer(ctx, config, mount)
    },
    catalog: () => readCatalog(ctx, config.mcpServerName),
    targetInfo: inspectTarget,
    maxJobs: config.maxJobs,
  }

  const dispose = ctx.webServer.register({
    kind: 'prefix',
    path: '/rea/api',
    handler: createHandler(deps),
  })
  ctx.effect?.(() => () => dispose())

  mountMcpClient(ctx, config, mount)
}

function createHandler(
  deps: RouteDeps,
): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  return async (req, res) => {
    try {
      const body = await readJsonBody(req)
      const response = await handleApi(
        {
          method: req.method ?? 'GET',
          url: req.url ?? '/',
          ...(body === undefined ? {} : { body }),
        },
        deps,
      )
      writeJson(res, response.status, response.body)
    } catch (error) {
      const payload =
        error instanceof ReaError
          ? error.toPayload()
          : {
              code: ERROR_CODES.INTERNAL,
              message: error instanceof Error ? error.message : String(error),
            }
      writeJson(res, error instanceof ReaError ? 400 : 500, { ok: false, error: payload })
    }
  }
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.length
    if (size > MAX_BODY_BYTES) {
      throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'request body is too large')
    }
    chunks.push(buffer)
  }
  if (chunks.length === 0) return undefined
  const text = Buffer.concat(chunks).toString('utf8').trim()
  if (text === '') return undefined
  try {
    return JSON.parse(text)
  } catch {
    throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'request body is not valid JSON')
  }
}

function writeJson(res: ServerResponse, status: number, body: unknown): void {
  if (res.headersSent || res.writableEnded) return
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(JSON.stringify(body))
}

function inspectTarget(path: string): Promise<TargetInfo> {
  return stat(path).then(
    info => ({ path, exists: info.isFile(), sizeBytes: info.size, kind: detectTargetKind(path) }),
    () => ({ path, exists: false, kind: detectTargetKind(path) }),
  )
}

function readMcp(ctx: HostContext, config: ReaConfig, mount: MountState): McpInfo {
  const external = readExternalView(ctx, config.mcpServerName)
  if (external !== undefined) return external

  if (mount.status === 'failed') {
    return { serverName: config.mcpServerName, connected: false, toolCount: 0, error: mount.error }
  }
  const toolCount = countServerTools(ctx, config.mcpServerName)
  if (toolCount > 0) {
    return { serverName: config.mcpServerName, connected: true, toolCount }
  }
  return {
    serverName: config.mcpServerName,
    connected: false,
    toolCount: 0,
    error: mount.status === 'mounting' ? 'connecting' : 'no tools registered',
  }
}

function readExternalView(ctx: HostContext, serverName: string): McpInfo | undefined {
  const manager = ctx.get('mcpManager')
  if (manager === undefined) return undefined
  let views: readonly unknown[]
  try {
    views = manager.list()
  } catch {
    return undefined
  }
  const view = views.map(item => item as McpView).find(item => item.name === serverName)
  if (view === undefined) return undefined
  const status = view.status ?? {}
  if (status.state === 'connected') {
    const toolCount = typeof status.toolCount === 'number' ? status.toolCount : 0
    return { serverName, connected: true, toolCount }
  }
  const reason =
    typeof status.lastError === 'string'
      ? status.lastError
      : typeof status.reason === 'string'
        ? status.reason
        : String(status.state ?? 'unknown')
  return { serverName, connected: false, toolCount: 0, error: reason }
}

async function restartServer(
  ctx: HostContext,
  config: ReaConfig,
  mount: MountState,
): Promise<void> {
  const manager = ctx.get('mcpManager')
  const hasRow = manager?.list().some(view => (view as McpView).name === config.mcpServerName)
  if (manager !== undefined && hasRow === true) {
    await manager.restart(config.mcpServerName)
    return
  }
  if (mount.status === 'failed' || mount.status === 'mounted') {
    mountMcpClient(ctx, config, mount)
    return
  }
  throw new ReaError(ERROR_CODES.ENGINE_MISSING, 'the REA MCP client is not mounted')
}

function readCatalog(ctx: HostContext, serverName: string): CatalogView {
  const prefix = `mcp__${serverName}__`
  const tools = ctx.get('tools')?.schemas() ?? []
  return {
    generatedFor: 'runtime',
    families: [
      {
        id: 'loaded',
        name: 'Loaded tools',
        summary: 'Tools currently registered from the REA MCP server',
        tools: tools
          .filter(tool => typeof tool.name === 'string' && tool.name.startsWith(prefix))
          .map(tool => ({
            name: tool.name.slice(prefix.length),
            summary: typeof tool.description === 'string' ? tool.description : '',
          })),
      },
    ],
  }
}

/** Exposed for tests. */
export type { ReaConfig }
