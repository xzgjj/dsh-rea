/**
 * CLI configuration resolution.
 *
 * Precedence (high to low): explicit overrides, `DSH_REA_*` environment,
 * `--config` JSON file, built-in defaults. The CLI does not parse the profile
 * patch; it shares defaults with the Host half and accepts the same keys.
 */

import { readFileSync } from 'node:fs'

import { ERROR_CODES, ReaError } from '../shared/contract.js'
import { resolveConfig, type ReaConfig } from '../host/config.js'

/** Environment variable names the CLI understands. */
export const CLI_ENV = {
  engineRoot: 'DSH_REA_ENGINE_ROOT',
  nodeExecutable: 'DSH_REA_NODE',
  reaScript: 'DSH_REA_SCRIPT',
  ghidraHome: 'DSH_REA_GHIDRA_HOME',
  javaHome: 'DSH_REA_JAVA_HOME',
  jobTimeoutMs: 'DSH_REA_TIMEOUT_MS',
  maxOutputChars: 'DSH_REA_MAX_OUTPUT_CHARS',
} as const

/**
 * Resolve CLI config from a JSON file, environment and flag overrides.
 *
 * @param options - optional config path and highest-priority overrides.
 * @returns the validated config.
 * @throws ReaError `INVALID_REQUEST` when the file is unreadable or invalid.
 */
export function resolveCliConfig(options: {
  file?: string
  overrides?: Record<string, string | number>
  env?: NodeJS.ProcessEnv
} = {}): ReaConfig {
  const env = options.env ?? process.env
  const raw: Record<string, unknown> = {}

  if (options.file !== undefined) {
    let text: string
    try {
      text = readFileSync(options.file, 'utf8')
    } catch (error) {
      throw new ReaError(
        ERROR_CODES.INVALID_REQUEST,
        `cannot read config file: ${error instanceof Error ? error.message : String(error)}`,
      )
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(text)
    } catch {
      throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'config file is not valid JSON')
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'config file must contain a JSON object')
    }
    Object.assign(raw, parsed)
  }

  for (const [key, variable] of Object.entries(CLI_ENV)) {
    const value = env[variable]
    if (value === undefined || value === '') continue
    raw[key] = key === 'jobTimeoutMs' || key === 'maxOutputChars' ? Number(value) : value
  }

  if (options.overrides !== undefined) Object.assign(raw, options.overrides)

  return resolveConfig(raw)
}
