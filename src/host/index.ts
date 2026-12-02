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

import { execFile } from 'node:child_process'
import { readdir, realpath, stat } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { promisify } from 'node:util'

import {
  ERROR_CODES,
  ReaError,
  type CatalogView,
  type DirView,
  type DriveEntry,
  type DriveListView,
  type GitSearchView,
  type McpInfo,
  type ModelCatalogView,
  type RuntimeInfo,
  type TargetInfo,
} from '../shared/contract.js'
import { detectTargetKind, validateTargetInput } from '../shared/target.js'
import { resolveConfig, type ReaConfig } from './config.js'
import { disposeAgents, runAgentTurn, type AgentFactoryLike } from './agent.js'
import { runChat, type LlmLike } from './chat.js'
import { runReaJob } from './exec.js'
import { ConversationStore } from './history.js'
import { JobManager } from './jobs.js'
import {
  countServerTools,
  mountMcpClient,
  unmountMcpClient,
  type MountState,
} from './mcp-mount.js'
import { isTrustedApiRequest } from './request-trust.js'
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
const STAT_TIMEOUT_MS = 3_000
const RUNTIME_CACHE_MS = 30_000
const MAX_DIR_ENTRIES = 300
const GIT_SEARCH_TIMEOUT_MS = 8_000
const MAX_GIT_HITS = 60
const runFile = promisify(execFile)

/** Extensions the picker offers: formats REA documents it can open. */
const PICKER_EXTENSIONS = new Set([
  '.exe',
  '.dll',
  '.sys',
  '.so',
  '.dylib',
  '.bin',
  '.elf',
  '.apk',
  '.jar',
  '.msi',
  '.js',
  '.pcap',
  '.pcapng',
  '.hex',
  '.rom',
])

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
      await restartServer(ctx, config, mount)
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
    catalog: () => readCatalog(ctx, config.mcpServerName),
    models: () => readModels(llm, llmDeps.selection),
    searchGit,
    targetInfo: inspectTarget,
    chat: request => runChat(llmDeps, request),
    chatStream: (request, hooks) => {
      if (request.mode === 'annotate') return runChat(llmDeps, request, hooks)
      const selection = hooks.signal.aborted ? null : (request.model ?? llmDeps.selection())
      const conversationId = hooks.conversationId ?? request.conversationId
      if (conversationId === undefined) {
        return Promise.reject(new ReaError(ERROR_CODES.INVALID_REQUEST, 'conversationId is required'))
      }
      return runAgentTurn(agents, {
        conversationId,
        message: request.message,
        ...(hooks.workspace === undefined ? {} : { cwd: hooks.workspace }),
        ...(request.model === undefined && selection === null ? {} : { model: request.model ?? selection ?? undefined }),
        ...(hooks.priorTurns === undefined ? {} : { priorTurns: hooks.priorTurns }),
        ...(hooks.priorStats === undefined ? {} : { priorStats: hooks.priorStats }),
        onDelta: hooks.onDelta,
        ...(hooks.onEvent === undefined ? {} : { onEvent: hooks.onEvent }),
        signal: hooks.signal,
      })
    },
    history: store,
    listDir: inspectDirectory,
    listDrives: inspectDrives,
    pickFolder: pickNativeFolder,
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

  mountMcpClient(ctx, config, mount)
}

function createHandler(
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
    try {
      const body = await readJsonBody(req)
      const controller = new AbortController()
      const onClose = (): void => {
        if (!res.writableEnded) controller.abort()
      }
      req.on('close', onClose)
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
      req.off('close', onClose)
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
      writeJson(res, error instanceof ReaError ? 400 : 500, { ok: false, error: payload })
    }
  }
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const contentType = req.headers['content-type']
  if (contentType !== undefined && !contentType.toLowerCase().includes('application/json')) {
    throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'content-type must be application/json')
  }
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.length
    if (size > MAX_BODY_BYTES) {
      throw new ReaError(ERROR_CODES.PAYLOAD_TOO_LARGE, 'request body is too large')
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
      res.write(frame)
    }
  } finally {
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
 * Open the operating-system folder dialog from the Electron Host.
 *
 * In a plain CLI process `require('electron')` resolves to the binary path
 * string, so a missing `dialog` service is reported as an unsupported Host
 * capability instead of crashing.
 *
 * @param defaultPath - optional folder the dialog starts in.
 * @returns the selected absolute path, or null when canceled.
 * @throws ReaError `PROVIDER_ERROR` when no native dialog is available.
 */
async function pickNativeFolder(defaultPath?: string): Promise<string | null> {
  const electron = loadElectronDialog()
  if (electron === null) {
    throw new ReaError(
      ERROR_CODES.PROVIDER_ERROR,
      'the operating-system folder dialog is only available in the desktop Host',
    )
  }
  const options = {
    title: '选择工作区文件夹',
    properties: ['openDirectory', 'createDirectory'],
    ...(defaultPath === undefined ? {} : { defaultPath }),
  }
  const parent = electron.parentWindow()
  const result = parent === null
    ? await electron.dialog.showOpenDialog(options)
    : await electron.dialog.showOpenDialog(parent, options)
  if (result.canceled || result.filePaths.length === 0) return null
  return result.filePaths[0] ?? null
}

interface ElectronDialogHost {
  dialog: {
    showOpenDialog(
      options: Record<string, unknown>,
    ): Promise<{ canceled: boolean; filePaths: string[] }>
    showOpenDialog(
      parent: unknown,
      options: Record<string, unknown>,
    ): Promise<{ canceled: boolean; filePaths: string[] }>
  }
  parentWindow(): unknown | null
}

function loadElectronDialog(): ElectronDialogHost | null {
  try {
    const electron = createRequire(import.meta.url)('electron') as {
      dialog?: { showOpenDialog?: unknown }
      BrowserWindow?: {
        getFocusedWindow?: () => unknown
        getAllWindows?: () => unknown[]
      }
    }
    if (typeof electron?.dialog?.showOpenDialog !== 'function') return null
    const browserWindow = electron.BrowserWindow
    return {
      dialog: electron.dialog as ElectronDialogHost['dialog'],
      parentWindow: () => {
        if (browserWindow?.getFocusedWindow === undefined) return null
        const focused = browserWindow.getFocusedWindow()
        if (focused !== null && focused !== undefined) return focused
        const windows = browserWindow.getAllWindows?.() ?? []
        return windows[0] ?? null
      },
    }
  } catch {
    return null
  }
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
    .filter(row => (row.isDirectory ? !row.name.startsWith('$') : PICKER_EXTENSIONS.has(extensionOf(row.name))))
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

/**
 * `git grep` inside a repository folder.
 *
 * The pattern goes after `-e` so a leading dash is data, not an option; the
 * working directory is validated first. Exit code 1 means "no matches" and is
 * not an error.
 */
async function searchGit(dir: string, query: string): Promise<GitSearchView> {
  let resolved: string
  try {
    resolved = await realpath(dir)
    if (!(await stat(resolved)).isDirectory()) {
      throw new ReaError(ERROR_CODES.INVALID_TARGET, 'search folder is not a directory', { path: dir })
    }
  } catch (error) {
    if (error instanceof ReaError) throw error
    throw new ReaError(ERROR_CODES.INVALID_TARGET, 'search folder does not exist', { path: dir })
  }

  try {
    const result = await runFile('git', ['grep', '-n', '-I', '-F', '--no-color', '-m', '20', '-e', query], {
      cwd: resolved,
      timeout: GIT_SEARCH_TIMEOUT_MS,
      maxBuffer: 2 * 1024 * 1024,
      windowsHide: true,
    })
    return parseGitGrep(resolved, result.stdout)
  } catch (error) {
    const failure = error as { code?: unknown; stdout?: unknown; stderr?: unknown; killed?: unknown }
    if (failure.code === 1) return { dir: resolved, hits: [], truncated: false }
    if (failure.killed === true) {
      throw new ReaError(ERROR_CODES.TIMEOUT, 'git search timed out', { dir: resolved })
    }
    const detail = typeof failure.stderr === 'string' && failure.stderr.trim() !== ''
      ? failure.stderr.trim().slice(0, 300)
      : 'git grep failed'
    throw new ReaError(ERROR_CODES.INVALID_REQUEST, detail, { dir: resolved })
  }
}

function parseGitGrep(dir: string, stdout: string): GitSearchView {
  const hits = stdout
    .split(/\r?\n/)
    .filter(line => line !== '')
    .slice(0, MAX_GIT_HITS)
    .map(line => {
      const match = /^(.*?):(\d+):(.*)$/.exec(line)
      if (match === null) return null
      return {
        path: join(dir, match[1] as string),
        line: Number(match[2]),
        text: (match[3] as string).slice(0, 400),
      }
    })
    .filter((hit): hit is NonNullable<typeof hit> => hit !== null)
  return { dir, hits, truncated: stdout.split(/\r?\n/).length > MAX_GIT_HITS }
}

async function inspectTarget(path: string): Promise<TargetInfo> {
  try {
    const resolved = await withTimeout(realpath(path), STAT_TIMEOUT_MS)
    const info = await withTimeout(stat(resolved), STAT_TIMEOUT_MS)
    return {
      path: resolved,
      exists: true,
      isDirectory: info.isDirectory(),
      sizeBytes: info.size,
      kind: detectTargetKind(resolved),
    }
  } catch (error) {
    const code = (error as { code?: unknown }).code
    if (code === 'ENOENT') return { path, exists: false, kind: detectTargetKind(path) }
    throw new ReaError(ERROR_CODES.INVALID_TARGET, `cannot inspect target: ${String(code ?? 'unknown error')}`, {
      path,
    })
  }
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
  mountMcpClient(ctx, config, mount)
}

/** Shape of the `llm` service this plugin reads; extra members are ignored. */
interface LlmCatalogLike {
  listProviders?: () => Array<{ id: string; name?: string }>
  listModels?: (provider: string) => Promise<Array<{ id: string; name?: string }>>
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
      let models: Array<{ id: string; name: string }> = []
      try {
        models = ((await llm?.listModels?.(provider.id)) ?? []).map(model => ({
          id: model.id,
          name: model.name ?? model.id,
        }))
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

function readCatalog(ctx: HostContext, serverName: string): CatalogView {  const prefix = `mcp__${serverName}__`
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
  }
}

/** Exposed for tests. */
export type { ReaConfig }
