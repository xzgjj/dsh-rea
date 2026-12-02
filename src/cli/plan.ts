/**
 * Render the bundle's Loader rows from the resolved config, so users can paste
 * them into a profile patch without hand-editing paths.
 */

import type { ReaConfig } from '../host/config.js'

/**
 * Produce the two-row YAML snippet for `dsh-rea plan`.
 *
 * @param config - resolved config.
 * @returns YAML text.
 */
export function planYaml(config: ReaConfig): string {
  const q = (value: string): string => `'${value.replaceAll("'", "''")}'`
  return [
    '# Paste into a profile patch, or use the bundle install path.',
    '- insert:',
    '    - id: rea-mcp',
    "      name: '@deepseek-ai/dsh-mcp-client'",
    '      config:',
    '        serverName: rea',
    '        transport: stdio',
    `        command: ${q(config.nodeExecutable)}`,
    '        args:',
    `          - ${q(config.reaScript)}`,
    "          - 'mcp'",
    '        lazy: true',
    '        failOnStartupError: false',
    '        toolCallTimeoutMs: 600000',
    '        env:',
    `          GHIDRA_INSTALL_DIR: ${q(config.ghidraHome)}`,
    `          JAVA_HOME: ${q(config.javaHome)}`,
    "          REA_MCP_TOOL_CATALOG_PROFILE: 'hot-cold'",
    '    - id: dsh-rea',
    "      name: 'dsh-rea'",
    '      config:',
    `        engineRoot: ${q(config.engineRoot)}`,
    `        nodeExecutable: ${q(config.nodeExecutable)}`,
    `        reaScript: ${q(config.reaScript)}`,
    `        ghidraHome: ${q(config.ghidraHome)}`,
    `        javaHome: ${q(config.javaHome)}`,
    '        mcpServerName: rea',
    `        jobTimeoutMs: ${config.jobTimeoutMs}`,
    `        maxJobs: ${config.maxJobs}`,
    `        maxOutputChars: ${config.maxOutputChars}`,
    '',
  ].join('\n')
}
