/**
 * Mounts the DSH MCP client for the REA server from inside this bundle.
 *
 * The desktop profile keeps every `@deepseek-ai/dsh-mcp-client` Loader row
 * disabled, so the bundle does not rely on a row: it imports the profile's
 * client package and mounts it under this plugin's context. The client keeps
 * owning the protocol; this module only chooses the entry and reports state.
 */

import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

import type { ReaConfig } from './config.js'

/** Connection lifecycle this module can observe. */
export interface MountState {
  status: 'idle' | 'mounting' | 'mounted' | 'failed'
  error?: string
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

/**
 * Resolve the client entry from the active profile.
 *
 * The desktop host does not set `DSH_PROFILE_DIR`, so candidates are tried in
 * order: explicit config, `DSH_PROFILE_DIR`, `DSH_HOME` + `DSH_PROFILE`, then
 * process arguments that name a directory holding `cordis.patch.yml`.
 *
 * @param config - resolved config.
 * @returns the absolute client path, or undefined when no profile is found.
 */
export function resolveClientPath(config: ReaConfig & { mcpClientPath?: string }): string | undefined {
  if (config.mcpClientPath !== undefined) return config.mcpClientPath
  for (const clientPath of clientPathCandidates()) {
    if (existsSync(clientPath)) return clientPath
  }
  return undefined
}

function clientPathCandidates(): string[] {
  const candidates: string[] = []
  for (const profileDir of profileDirCandidates()) {
    candidates.push(join(profileDir, 'node_modules', '@deepseek-ai', 'dsh-mcp-client', 'lib', 'index.js'))
  }
  // Fall back to the installation that launched this process: the dsh package
  // itself, or the desktop's bundled app.asar tree.
  for (const argument of process.argv) {
    if (!/[\\/]/.test(argument)) continue
    let dir = dirname(argument)
    for (let depth = 0; depth < 7; depth += 1) {
      candidates.push(join(dir, 'node_modules', '@deepseek-ai', 'dsh-mcp-client', 'lib', 'index.js'))
      candidates.push(
        join(dir, 'node_modules', '@deepseek-ai', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-mcp-client', 'lib', 'index.js'),
      )
      const parent = dirname(dir)
      if (parent === dir) break
      dir = parent
    }
  }
  return candidates
}

function profileDirCandidates(): string[] {
  const candidates: string[] = []
  const env = process.env
  if (env.DSH_PROFILE_DIR !== undefined && env.DSH_PROFILE_DIR !== '') {
    candidates.push(env.DSH_PROFILE_DIR)
  }
  if (env.DSH_HOME !== undefined && env.DSH_HOME !== '' && env.DSH_PROFILE !== undefined && env.DSH_PROFILE !== '') {
    candidates.push(join(env.DSH_HOME, 'profiles', env.DSH_PROFILE))
  }
  for (const argument of process.argv) {
    if (!/[\\/]profiles[\\/][^\\/]+$/.test(argument)) continue
    if (existsSync(join(argument, 'cordis.patch.yml'))) candidates.push(argument)
  }
  return candidates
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
  const schemas = ctx.get('tools')?.schemas() ?? []
  return schemas.filter(tool => tool.name.startsWith(prefix)).length
}

/**
 * Whether an external Loader row already owns this server name.
 *
 * @param ctx - host context.
 * @param serverName - MCP server name.
 */
function hasExternalRow(ctx: MountContext, serverName: string): boolean {
  const views = ctx.get('mcpManager')?.list() ?? []
  return views.some(view => (view as ServerView).name === serverName)
}

/**
 * Mount the MCP client for one server.
 *
 * @param ctx - host context.
 * @param config - resolved config.
 * @param state - mutable state this call fills in.
 */
export function mountMcpClient(
  ctx: MountContext,
  config: ReaConfig & { mcpClientPath?: string },
  state: MountState,
): void {
  if (hasExternalRow(ctx, config.mcpServerName)) {
    state.status = 'mounted'
    return
  }
  if (typeof ctx.plugin !== 'function') {
    state.status = 'failed'
    state.error = 'this Host does not expose ctx.plugin'
    return
  }
  const clientPath = resolveClientPath(config)
  if (clientPath === undefined || !existsSync(clientPath)) {
    state.status = 'failed'
    state.error = `MCP client not found (no profile directory)${clientPath === undefined ? '' : `: ${clientPath}`}`
    return
  }
  state.status = 'mounting'
  void import(pathToFileURL(clientPath).href)
    .then(module => {
      ctx.plugin?.(module, {
        serverName: config.mcpServerName,
        transport: 'stdio',
        command: config.nodeExecutable,
        args: [config.reaScript, 'mcp'],
        failOnStartupError: false,
        env: {
          GHIDRA_INSTALL_DIR: config.ghidraHome,
          JAVA_HOME: config.javaHome,
          REA_MCP_TOOL_CATALOG_PROFILE: 'hot-cold',
        },
      })
      state.status = 'mounted'
    })
    .catch((error: unknown) => {
      state.status = 'failed'
      state.error = error instanceof Error ? error.message : String(error)
    })
}
