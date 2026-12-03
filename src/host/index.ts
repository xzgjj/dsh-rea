/**
 * Host half of the dsh-rea bundle.
 *
 * Mounts the `/rea/api/*` routes used by the workbench and the CLI, and mounts
 * the MCP client for the REA server from inside this plugin (desktop profiles
 * keep mcp-client Loader rows disabled). The MCP server is stdio; its tools
 * register as `mcp__rea__<tool>`.
 *
 * Every request passes the browser-trust fence in `request-trust.ts` before it
 * reaches the routes: the DSH webserver has no authentication of its own, and
 * this API can start local analysis processes.
 */

import { readdir, realpath, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  ERROR_CODES,
  ReaError,
  type CatalogProviderView,
  type CatalogView,
  type DirView,
  type DriveEntry,
  type DriveListView,
  type McpInfo,
  type ModelCatalogView,
  type ModelProviderView,
  type RuntimeInfo,
} from '../shared/contract.js'
import { validateTargetInput } from '../shared/target.js'
import { FORMAT_ROWS, isAnalyzableExtension } from '../shared/formats.js'
import { resolveConfig, type ReaConfig } from './config.js'
import { inspectTarget } from './analysis.js'
import { cancelAgentTurn, disposeAgents, runAgentTurn, type AgentFactoryLike } from './agent.js'
import { runChat, type LlmLike } from './chat.js'
import { runReaJob } from './exec.js'
import { pickFolder, type NativeDirectoryPicker } from './folder-picker.js'
import { ConversationStore } from './history.js'
import { providerEnvironment, providerStatuses, resolveProviders } from './providers.js'
import { saveDroppedFile } from './imports.js'
import { JobManager } from './jobs.js'
import { JobFileHistory } from './jobs-store.js'
import {
  countServerTools,
  mountMcpClient,
  unmountMcpClient,
  type MountState,
} from './mcp-mount.js'
import { isTrustedApiRequest } from './request-trust.js'
import { probeRuntime } from './runtime.js'
import { asSubagentService, interruptSubagent, listSubagents } from './subagents.js'
import { handleApi, statusForError, type RouteDeps } from './routes.js'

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

interface DefaultModelLike {
  currentSelection(): { provider: string; model: string } | null
}

interface HostContext {
  webServer: {
    register(route: WebRoute): () => void
  }
  get(name: 'mcpManager'): McpManagerLike | undefined
  get(name: 'tools'): ToolsLike | undefined
  get(name: 'llm'): LlmLike | undefined
  get(name: 'agentDefaultModel'): DefaultModelLike | undefined
  get(name: 'agents'): AgentFactoryLike | undefined
  get(name: 'directoryPicker'): NativeDirectoryPicker | undefined
  get(name: 'subagents'): unknown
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
/** Dropped files arrive as base64 JSON; 64 MiB becomes ~86 MiB on the wire. */
const MAX_IMPORT_BODY_BYTES = 96 << 20
const STAT_TIMEOUT_MS = 3_000
const RUNTIME_CACHE_MS = 30_000
const MAX_DIR_ENTRIES = 300

/**
 * Mount the Host half.
 *
 * @param ctx - Cordis host context.
 * @param rawConfig - the row's `config` mapping.
 * @throws ReaError `INVALID_REQUEST` when the config is malformed.
 */
export function apply(ctx: HostContext, rawConfig?: Record<string, unknown>): void {
  const config = resolveConfig(rawConfig)
  const mount: MountState = { status: 'idle', generation: 0 }
  // Read on every mount, catalog request and job so a providers.json edit is
  // picked up by "重启连接" without restarting the DSH session.
  const providerOptions = (): Parameters<typeof resolveProviders>[0] => ({
    env: process.env,
    dataDir: config.dataDir,
    defaults: { GHIDRA_INSTALL_DIR: config.ghidraHome, JAVA_HOME: config.javaHome },
  })
  const providerEnv = (): Record<string, string> => providerEnvironment(config)

  const jobs = new JobManager({
    timeoutMs: config.jobTimeoutMs,
    maxJobs: config.maxJobs,
    maxOutputChars: config.maxOutputChars,
    // Terminal jobs outlive the process so 「最近任务」 still explains the last
    // analysis after a restart.
    history: new JobFileHistory(join(config.dataDir, 'jobs.json')),
    run: (request, context) =>
      runReaJob(config, request, {
        timeoutMs: context.timeoutMs,
        signal: context.signal,
        maxOutputBytes: config.maxOutputChars * 4,
        providerEnv: providerEnv(),
      }),
  })

  let runtimeCache: { at: number; value: RuntimeInfo } | undefined
  let runtimeInFlight: Promise<RuntimeInfo> | undefined
  const runtime = async (force = false): Promise<RuntimeInfo> => {
    if (!force && runtimeCache !== undefined && Date.now() - runtimeCache.at < RUNTIME_CACHE_MS) {
      return runtimeCache.value
    }
    if (runtimeInFlight !== undefined) return runtimeInFlight
    runtimeInFlight = probeRuntime(config)
      .then(value => {
        runtimeCache = { at: Date.now(), value }
        return value
      })
      .finally(() => {
        runtimeInFlight = undefined
      })
    return runtimeInFlight
  }

  let restartQueue: Promise<void> = Promise.resolve()
  const enqueueRestart = (): Promise<void> => {
    const run = restartQueue.then(async () => {
      await restartServer(ctx, config, mount, providerEnv)
    })
    restartQueue = run.catch(() => {})
    return run.finally(() => {
      runtimeCache = undefined
    })
  }

  const store = new ConversationStore(config.dataDir)
  const llm = ctx.get('llm') as LlmCatalogLike | undefined
  const llmDeps = {
    llm: llm as LlmLike | undefined,
    selection: () => ctx.get('agentDefaultModel')?.currentSelection() ?? null,
  }
  const agents = ctx.get('agents')

  const deps: RouteDeps = {
    runtime,
    mcp: async () => readMcp(ctx, config, mount),
    jobs,
    restart: enqueueRestart,
    catalog: () => readCatalog(ctx, config.mcpServerName, () => providerStatuses(providerOptions())),
    models: () => readModels(llm, llmDeps.selection),
    targetInfo: inspectTarget,
    chat: request => runChat(llmDeps, request),
    chatStream: async (request, hooks) => {
      if (request.mode === 'annotate') return runChat(llmDeps, request, hooks)
      const selection = hooks.signal.aborted ? null : (request.model ?? llmDeps.selection())
      const conversationId = hooks.conversationId ?? request.conversationId
      if (conversationId === undefined) {
        return Promise.reject(new ReaError(ERROR_CODES.INVALID_REQUEST, 'conversationId is required'))
      }
      const reasoningEffort =
        request.model?.reasoningEffort ?? await preferredEffort(llm, request.model ?? selection)
      return runAgentTurn(agents, {
        conversationId,
        message: request.message,
        ...(reasoningEffort === undefined ? {} : { reasoningEffort }),
        ...(request.profile === undefined ? {} : { profile: request.profile }),
        ...(request.replay === undefined ? {} : { replay: request.replay }),
        ...(hooks.workspace === undefined ? {} : { cwd: hooks.workspace }),
        ...(request.model === undefined && selection === null ? {} : { model: request.model ?? selection ?? undefined }),
        ...(hooks.priorTurns === undefined ? {} : { priorTurns: hooks.priorTurns }),
        ...(hooks.priorStats === undefined ? {} : { priorStats: hooks.priorStats }),
        onDelta: hooks.onDelta,
        ...(hooks.onEvent === undefined ? {} : { onEvent: hooks.onEvent }),
        signal: hooks.signal,
      })
    },
    cancelChat: conversationId => cancelAgentTurn(conversationId),
    history: store,
    listDir: inspectDirectory,
    listDrives: inspectDrives,
    pickFolder: (defaultPath?: string) =>
      pickFolder(defaultPath, { directoryPicker: ctx.get('directoryPicker') }),
    importFile: (name, data) => saveDroppedFile(config.dataDir, name, data),
    subagents: conversationId => listSubagents(asSubagentService(ctx.get('subagents')), conversationId),
    cancelSubagent: sessionId => interruptSubagent(asSubagentService(ctx.get('subagents')), sessionId),
    maxJobs: config.maxJobs,
  }

  const dispose = ctx.webServer.register({
    kind: 'prefix',
    path: '/rea/api',
    handler: createHandler(deps),
  })
  ctx.effect?.(() => () => {
    dispose()
    unmountMcpClient(mount)
    void disposeAgents()
  })

  mountMcpClient(ctx, config, mount, undefined, providerEnv)
}

export function createHandler(
  deps: RouteDeps,
): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  return async (req, res) => {
    if (!isTrustedApiRequest(req)) {
      writeJson(res, 403, {
        ok: false,
        error: { code: ERROR_CODES.FORBIDDEN, message: 'request is not from a trusted local page' },
      })
      return
    }
    let removeClose: (() => void) | undefined
    try {
      const isImport = (req.url ?? '').startsWith('/rea/api/files/import')
      const body = await readJsonBody(req, isImport ? MAX_IMPORT_BODY_BYTES : MAX_BODY_BYTES)
      const controller = new AbortController()
      const onClose = (): void => {
        if (!res.writableEnded) controller.abort()
      }
      req.on('close', onClose)
      removeClose = () => req.off('close', onClose)
      const response = await handleApi(
        {
          method: req.method ?? 'GET',
          url: req.url ?? '/',
          ...(body === undefined ? {} : { body }),
          signal: controller.signal,
        },
        deps,
      )
      if (response.sse !== undefined) {
        await writeSse(req, res, response.sse, controller, onClose)
        return
      }
      writeJson(res, response.status, response.body)
      removeClose()
    } catch (error) {
      const payload =
        error instanceof ReaError
          ? error.toPayload()
          : {
              code: ERROR_CODES.INTERNAL,
              message: error instanceof Error ? error.message : String(error),
            }
      // A 413 must reach the client before the socket closes; drain the rest
      // of the request instead of destroying it first.
      if (payload.code === ERROR_CODES.PAYLOAD_TOO_LARGE) {
        writeJson(res, 413, { ok: false, error: payload }, { connection: 'close' })
        req.resume()
        return
      }
      writeJson(res, statusForError(error), { ok: false, error: payload })
    } finally {
      removeClose?.()
    }
  }
}

async function readJsonBody(req: IncomingMessage, maxBytes = MAX_BODY_BYTES): Promise<unknown> {
  const contentType = req.headers['content-type']
  if (contentType !== undefined && !contentType.toLowerCase().includes('application/json')) {
    throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'content-type must be application/json')
  }
  const declared = Number(req.headers['content-length'])
  if (Number.isFinite(declared) && declared > maxBytes) {
    // Browsers declare the body size; reject before reading a single chunk.
    throw new ReaError(ERROR_CODES.PAYLOAD_TOO_LARGE, 'request body is too large')
  }
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.length
    if (size > maxBytes) {
      throw new ReaError(ERROR_CODES.PAYLOAD_TOO_LARGE, 'request body is too large')
    }
    chunks.push(buffer)
  }
  if (chunks.length === 0) return undefined
  const text = Buffer.concat(chunks).toString('utf8').trim()
  // The concatenated copy owns the bytes now; drop the chunk references before
  // parsing so the JSON tree is the only large structure alive.
  chunks.length = 0
  if (text === '') return undefined
  try {
    return JSON.parse(text)
  } catch {
    throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'request body is not valid JSON')
  }
}

function writeJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  extraHeaders: Record<string, string> = {},
): void {
  if (res.headersSent || res.writableEnded) return
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    ...extraHeaders,
  })
  res.end(JSON.stringify(body))
}

/**
 * Pump an SSE body to the socket.
 *
 * @param req - the request (kept for symmetry with the close hook).
 * @param res - the response to write frames into.
 * @param frames - pre-formatted `event:`/`data:` frames.
 * @param controller - aborted when the client goes away.
 */
async function writeSse(
  req: IncomingMessage,
  res: ServerResponse,
  frames: AsyncIterable<string>,
  controller: AbortController,
  onClose: () => void,
): Promise<void> {
  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-store, no-transform',
    'x-accel-buffering': 'no',
  })
  try {
    for await (const frame of frames) {
      if (res.writableEnded || controller.signal.aborted) break
      if (!res.write(frame)) {
        // Ignoring backpressure buffers an unbounded reply in the socket queue;
        // pause the pump until the client drains (or goes away).
        await new Promise<void>(resolve => {
          const done = (): void => {
            res.off('drain', done)
            res.off('close', done)
            resolve()
          }
          res.once('drain', done)
          res.once('close', done)
        })
      }
    }
  } finally {
    // Let the async generator run its own finally instead of waiting for GC.
    if (!controller.signal.aborted) controller.abort()
    await (frames as AsyncGenerator<string>).return?.(undefined)
    if (!res.writableEnded) res.end()
    req.off('close', onClose)
  }
}

/**
 * Read the roots the file picker can jump to.
 *
 * Windows exposes every readable drive letter plus the user's desktop; other
 * platforms expose `/` and the desktop so the same UI still works.
 *
 * @returns drives in letter order and at most one desktop entry.
 */
async function inspectDrives(): Promise<DriveListView> {
  const candidates: DriveEntry[] =
    process.platform === 'win32'
      ? Array.from({ length: 26 }, (_, index) => {
          const letter = String.fromCharCode(65 + index)
          return { name: `${letter}:`, path: `${letter}:\\`, kind: 'drive' as const }
        })
      : [{ name: '/', path: '/', kind: 'drive' as const }]

  const drives = (
    await Promise.all(
      candidates.map(async candidate => {
        try {
          if ((await withTimeout(stat(candidate.path), STAT_TIMEOUT_MS)).isDirectory()) return candidate
        } catch {
          // A missing or unreadable drive is simply absent from the menu.
        }
        return null
      }),
    )
  ).filter((entry): entry is DriveEntry => entry !== null)

  const home = homedir()
  const desktopCandidates = [
    join(home, 'Desktop'),
    join(home, 'OneDrive', 'Desktop'),
    join(home, '桌面'),
  ]
  let desktop: DriveEntry | null = null
  for (const path of desktopCandidates) {
    try {
      if ((await withTimeout(stat(path), STAT_TIMEOUT_MS)).isDirectory()) {
        desktop = { name: '桌面', path, kind: 'desktop' }
        break
      }
    } catch {
      // Try the next localized or OneDrive-backed desktop location.
    }
  }
  return { drives, desktop }
}

/**
 * Read-only directory listing for the page's file picker.
 *
 * Directories are always listed; files are limited to the extensions REA can
 * open, so a picker never advertises something the Host would reject.
 *
 * @param dir - absolute directory path from the query string.
 * @returns the listing with a parent pointer for navigation.
 */
async function inspectDirectory(dir: string): Promise<DirView> {
  const target = validateTargetInput(dir)
  if (!target.ok) throw new ReaError(ERROR_CODES.INVALID_TARGET, target.reason)

  let resolved: string
  try {
    resolved = await withTimeout(realpath(target.path), STAT_TIMEOUT_MS)
  } catch {
    throw new ReaError(ERROR_CODES.TARGET_NOT_FOUND, 'directory does not exist', { dir: target.path })
  }
  const info = await withTimeout(stat(resolved), STAT_TIMEOUT_MS)
  if (!info.isDirectory()) {
    throw new ReaError(ERROR_CODES.INVALID_TARGET, 'not a directory', { dir: resolved })
  }

  let rows: Array<{ name: string; isDirectory: boolean }>
  try {
    rows = await withTimeout(readdir(resolved, { withFileTypes: true }), STAT_TIMEOUT_MS)
      .then(entries =>
        entries.map(entry => ({ name: entry.name, isDirectory: entry.isDirectory() })),
      )
  } catch (error) {
    throw new ReaError(ERROR_CODES.INVALID_TARGET, `cannot list directory: ${String((error as { code?: unknown }).code ?? 'unknown')}`, {
      dir: resolved,
    })
  }

  const entries = rows
    .filter(row => (row.isDirectory ? !row.name.startsWith('$') : isAnalyzableExtension(extensionOf(row.name))))
    .sort((left, right) => {
      if (left.isDirectory !== right.isDirectory) return left.isDirectory ? -1 : 1
      return left.name.localeCompare(right.name, 'en')
    })
    .slice(0, MAX_DIR_ENTRIES)
    .map(row => {
      const path = join(resolved, row.name)
      return { name: row.name, path, isDirectory: row.isDirectory }
    })

  const parent = dirname(resolved)
  return {
    dir: resolved,
    parent: parent === resolved ? null : parent,
    entries,
    truncated: rows.length > entries.length,
  }
}

function extensionOf(name: string): string {
  const index = name.lastIndexOf('.')
  return index < 0 ? '' : name.slice(index).toLowerCase()
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`operation timed out after ${ms} ms`)), ms)
    timer.unref?.()
    promise.then(
      value => {
        clearTimeout(timer)
        resolve(value)
      },
      error => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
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
  providerEnv?: () => Record<string, string>,
): Promise<void> {
  const manager = ctx.get('mcpManager')
  let hasRow = false
  try {
    hasRow = manager?.list().some(view => (view as McpView).name === config.mcpServerName) ?? false
  } catch {
    hasRow = false
  }
  if (manager !== undefined && hasRow) {
    await manager.restart(config.mcpServerName)
    return
  }
  unmountMcpClient(mount)
  mountMcpClient(ctx, config, mount, undefined, providerEnv)
}

/** Shape of the `llm` service this plugin reads; extra members are ignored. */
interface LlmCatalogLike {
  listProviders?: () => Array<{ id: string; name?: string }>
  listModels?: (provider: string) => Promise<Array<{ id: string; name?: string }>>
  resolveModelInfo?: (provider: string, model: string) => Promise<{
    reasoning?: {
      efforts: ReadonlyArray<{ id: string; name: string }>
      defaultEffort?: string
    }
  }>
}

/** Pick a thinking level for a route without guessing at unsupported values. */
async function preferredEffort(
  llm: LlmCatalogLike | undefined,
  route: { provider: string; model: string } | null | undefined,
): Promise<string | undefined> {
  if (llm?.resolveModelInfo === undefined || route === null || route === undefined) return undefined
  try {
    const info = await llm.resolveModelInfo(route.provider, route.model)
    const reasoning = info.reasoning
    if (reasoning === undefined || reasoning.efforts.length === 0) return undefined
    if (reasoning.efforts.some(effort => effort.id === 'high')) return 'high'
    if (reasoning.defaultEffort !== undefined) return reasoning.defaultEffort
    return reasoning.efforts.find(effort => effort.id !== 'off')?.id
      ?? reasoning.efforts[0]?.id
  } catch {
    // Unknown capability: leave the provider default instead of forcing an
    // effort the adapter may reject.
    return undefined
  }
}

/**
 * Model routes offered by the Host, for the settings dialog.
 *
 * Provider discovery is advisory: an adapter that cannot enumerate models still
 * shows its provider with the default selection's model, so the dialog never
 * presents an empty list on a Host that can chat.
 */
async function readModels(
  llm: LlmCatalogLike | undefined,
  selection: () => { provider: string; model: string } | null,
): Promise<ModelCatalogView> {
  const current = selection()
  const providers = (() => {
    try {
      return llm?.listProviders?.() ?? []
    } catch {
      return []
    }
  })()

  const rows = await Promise.all(
    providers.map(async provider => {
      let models: ModelProviderView['models'] = []
      try {
        const listed = (await llm?.listModels?.(provider.id)) ?? []
        models = await Promise.all(
          listed.map(async model => {
            const row: ModelProviderView['models'][number] = {
              id: model.id,
              name: model.name ?? model.id,
            }
            if (llm?.resolveModelInfo === undefined) return row
            try {
              const info = await llm.resolveModelInfo(provider.id, model.id)
              const reasoning = info.reasoning
              if (reasoning === undefined || reasoning.efforts.length === 0) return row
              return {
                ...row,
                reasoning: {
                  efforts: reasoning.efforts.map(effort => ({ id: effort.id, name: effort.name })),
                  ...(reasoning.defaultEffort === undefined
                    ? {}
                    : { defaultEffort: reasoning.defaultEffort }),
                },
              }
            } catch {
              // Reasoning metadata is advisory; a route that cannot resolve it
              // still stays selectable and falls back to the provider default.
              return row
            }
          }),
        )
      } catch {
        // A provider that cannot enumerate still keeps its row; the user can
        // type nothing here, so fall back to the current route below.
        models = []
      }
      return {
        id: provider.id,
        name: provider.name ?? provider.id,
        models,
      }
    }),
  )

  if (current !== null) {
    let row = rows.find(provider => provider.id === current.provider)
    if (row === undefined) {
      row = { id: current.provider, name: current.provider, models: [] }
      rows.push(row)
    }
    if (!row.models.some(model => model.id === current.model)) {
      row.models.unshift({ id: current.model, name: current.model })
    }
  }

  return { current, providers: rows }
}

/**
 * Tool catalog plus the static capability table and provider readiness.
 *
 * @param ctx - host context (tool schemas).
 * @param serverName - MCP server name.
 * @param providers - provider rows, read fresh so a settings edit shows up.
 */
function readCatalog(
  ctx: HostContext,
  serverName: string,
  providers: () => CatalogProviderView[],
): CatalogView {
  const prefix = `mcp__${serverName}__`
  let tools: ReadonlyArray<{ name: string; description?: string }> = []
  try {
    tools = ctx.get('tools')?.schemas() ?? []
  } catch {
    tools = []
  }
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
    capabilities: { formats: [...FORMAT_ROWS], providers: providers() },
  }
}

/** Exposed for tests. */
export type { ReaConfig }
