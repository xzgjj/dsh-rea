/**
 * Render the bundle's Loader rows from the resolved config, so users can paste
 * them into a profile patch without hand-editing paths.
 *
 * Only the workbench row is emitted: the Host half mounts the MCP client for
 * the REA server itself (see src/host/mcp-mount.ts), so no `mcp-client` row is
 * required and none should be added to avoid a duplicate server.
 */

import type { ReaConfig } from '../host/config.js'

/**
 * Produce the snippet for `dsh-rea plan`.
 *
 * @param config - resolved config.
 * @returns YAML text.
 */
export function planYaml(config: ReaConfig): string {
  const q = (value: string): string => `'${value.replaceAll("'", "''")}'`
  return [
    '# dsh-rea mounts the MCP client itself; do not add a mcp-client row for "rea".',
    '- insert:',
    '    - id: dsh-rea',
    "      name: 'dsh-rea-studio'",
    '      config:',
    `        engineRoot: ${q(config.engineRoot)}`,
    `        nodeExecutable: ${q(config.nodeExecutable)}`,
    `        reaScript: ${q(config.reaScript)}`,
    `        ghidraHome: ${q(config.ghidraHome)}`,
    `        javaHome: ${q(config.javaHome)}`,
    `        mcpServerName: ${q(config.mcpServerName)}`,
    `        jobTimeoutMs: ${config.jobTimeoutMs}`,
    `        maxJobs: ${config.maxJobs}`,
    `        maxOutputChars: ${config.maxOutputChars}`,
    '',
  ].join('\n')
}
