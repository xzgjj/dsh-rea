/**
 * Mounts the DSH MCP client for the REA server from inside this bundle.
 *
 * Desktop profiles keep every `@deepseek-ai/dsh-mcp-client` Loader row
 * disabled, so the bundle does not rely on a row: it resolves the client from
 * the active profile's `node_modules` (Node package resolution, never an
 * argv-derived path), verifies the package name, and mounts it with
 * `ctx.plugin`. The returned handle is kept so a restart disposes the previous
 * client before mounting a new one.
 */

import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

import type { ReaConfig } from './config.js'
import { REA_MCP_SUBCOMMAND } from './rea-adapter.js'

/** Connection lifecycle this module can observe. */
export interface MountState {
  status: 'idle' | 'mounting' | 'mounted' | 'failed'
  error?: string
  /** Disposer of the mounted client plugin, when the host returned one. */
  dispose?: () => void
}

/** Minimal host-context slice used for mounting. */
export interface MountContext {
  plugin?(plugin: unknown, config?: unknown): unknown
  get(name: 'mcpManager'): { list(): readonly unknown[] } | undefined
  get(name: 'tools'): { schemas(): ReadonlyArray<{ name: string }> } | undefined
}

/** External MCP server view, as far as this module reads it. */
interface ServerView {
  name?: unknown
}

const CLIENT_PACKAGE = '@deepseek-ai/dsh-mcp-client'

function profileDirCandidates(env: NodeJS.ProcessEnv): string[] {
  const candidates: string[] = []
  if (env.DSH_PROFILE_DIR !== undefined && env.DSH_PROFILE_DIR !== '') {
    candidates.push(env.DSH_PROFILE_DIR)
  }
  if (env.DSH_HOME !== undefined && env.DSH_HOME !== '' && env.DSH_PROFILE !== undefined && env.DSH_PROFILE !== '') {
    candidates.push(join(env.DSH_HOME, 'profiles', env.DSH_PROFILE))
  }
  return candidates
}

/**
 * Verify a resolved package root really is the MCP client, then return its
 * entry. The check keeps a stray `node_modules` on the search path from
 * becoming an arbitrary module load.
 */
function verifyClientEntry(entry: string): string | undefined {
  try {
    const manifestPath = join(dirname(entry), '..', 'package.json')
    if (!existsSync(manifestPath)) return undefined
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { name?: unknown }
    return manifest.name === CLIENT_PACKAGE ? entry : undefined
  } catch {
    return undefined
  }
}

/** The script Node was launched with; not user data like other argv entries. */
function scriptAnchor(argv: readonly string[]): string | undefined {
  const script = argv[1]
  if (script === undefined || !/[\\/]/.test(script)) return undefined
  let dir = dirname(script)
  for (let depth = 0; depth < 9; depth += 1) {
    for (const candidate of [
      join(dir, 'node_modules', '@deepseek-ai', 'dsh-mcp-client', 'lib', 'index.js'),
      join(dir, 'node_modules', '@deepseek-ai', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-mcp-client', 'lib', 'index.js'),
    ]) {
      const verified = verifyClientEntry(candidate)
      if (verified !== undefined) return verified
    }
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  return undefined
}

/**
 * Resolve the client entry.
 *
 * Order: the active profile's own `node_modules` (Node package resolution),
 * then the installation that launched this process (the script Node was
 * started with). Every candidate is verified by package name.
 *
 * @param options - environment and argv (injectable for tests).
 * @returns the entry path, or undefined when nothing provides the client.
 */
export function resolveClientPath(
  options: { env?: NodeJS.ProcessEnv; argv?: readonly string[] } = {},
): string | undefined {
  const env = options.env ?? process.env
  for (const profileDir of profileDirCandidates(env)) {
    try {
      const requireFromProfile = createRequire(join(profileDir, 'package.json'))
      const verified = verifyClientEntry(requireFromProfile.resolve(CLIENT_PACKAGE))
      if (verified !== undefined) return verified
    } catch {
      // try the next candidate
    }
  }
  return scriptAnchor(options.argv ?? process.argv)
}

/**
 * Count tools the server registered in this Agent's tool registry.
 *
 * @param ctx - host context.
 * @param serverName - MCP server name.
 * @returns the number of `mcp__<serverName>__*` tools.
 */
export function countServerTools(ctx: MountContext, serverName: string): number {
  const prefix = `mcp__${serverName}__`
  try {
    const schemas = ctx.get('tools')?.schemas() ?? []
    return schemas.filter(tool => tool.name.startsWith(prefix)).length
  } catch {
    return 0
  }
}

/**
 * Whether an external Loader row already owns this server name.
 *
 * @param ctx - host context.
 * @param serverName - MCP server name.
 */
function hasExternalRow(ctx: MountContext, serverName: string): boolean {
  try {
    const views = ctx.get('mcpManager')?.list() ?? []
    return views.some(view => (view as ServerView).name === serverName)
  } catch {
    return false
  }
}

/** Resolver seam so tests do not depend on the machine's installation. */
export type ClientResolver = () => string | undefined

/**
 * Mount the MCP client for one server.
 *
 * @param ctx - host context.
 * @param config - resolved config.
 * @param state - mutable state this call fills in.
 * @param resolve - client entry resolver (defaults to {@link resolveClientPath}).
 */
export function mountMcpClient(
  ctx: MountContext,
  config: ReaConfig,
  state: MountState,
  resolve: ClientResolver = () => resolveClientPath(),
): void {
  if (state.status === 'mounting' || state.status === 'mounted') return
  if (hasExternalRow(ctx, config.mcpServerName)) {
    state.status = 'mounted'
    return
  }
  if (typeof ctx.plugin !== 'function') {
    state.status = 'failed'
    state.error = 'this Host does not expose ctx.plugin'
    return
  }
  const clientPath = resolve()
  if (clientPath === undefined) {
    state.status = 'failed'
    state.error = 'MCP client not found (profile or installation)'
    return
  }
  state.status = 'mounting'
  void import(pathToFileURL(clientPath).href)
    .then(module => {
      const handle = ctx.plugin?.(module, {
        serverName: config.mcpServerName,
        transport: 'stdio',
        command: config.nodeExecutable,
        args: [config.reaScript, REA_MCP_SUBCOMMAND],
        failOnStartupError: false,
        env: {
          GHIDRA_INSTALL_DIR: config.ghidraHome,
          JAVA_HOME: config.javaHome,
          REA_MCP_TOOL_CATALOG_PROFILE: 'hot-cold',
        },
      })
      if (typeof (handle as { dispose?: unknown })?.dispose === 'function') {
        state.dispose = (handle as { dispose: () => void }).dispose
      }
      state.status = 'mounted'
    })
    .catch((error: unknown) => {
      state.status = 'failed'
      state.error = error instanceof Error ? error.message : String(error)
    })
}

/**
 * Dispose the mounted client, if any, and return to idle.
 *
 * @param state - mount state.
 */
export function unmountMcpClient(state: MountState): void {
  try {
    state.dispose?.()
  } catch {
    // a failed dispose must not block a replacement
  }
  state.dispose = undefined
  state.status = 'idle'
  state.error = undefined
}
