/**
 * `dsh-rea analyze`: run one REA command through the isolated runtime and
 * print a normalized result.
 */

import { stat } from 'node:fs/promises'

import { ERROR_CODES, ReaError, type JobRequest, type RuntimeInfo } from '../shared/contract.js'
import { validateTargetInput } from '../shared/target.js'
import type { ReaConfig } from '../host/config.js'
import { runReaJob } from '../host/exec.js'
import { probeRuntime } from '../host/runtime.js'

/** Injectable probe so tests do not depend on the machine's Node version. */
export interface AnalyzeDeps {
  probe?: (config: ReaConfig) => Promise<RuntimeInfo>
}

/** Process exit codes documented in docs/CLI.md. */
export const EXIT = {
  ok: 0,
  checkFailed: 1,
  usage: 2,
  runtimeNotReady: 3,
  invalidTarget: 4,
  analysisFailed: 5,
} as const

/** One command outcome. */
export interface CommandResult {
  code: number
  output: string
}

/**
 * Validate the target and run the analysis.
 *
 * @param config - resolved config.
 * @param request - job request (target required).
 * @param json - emit a single JSON object.
 * @returns exit code and the text to print.
 */
export async function runAnalyze(
  config: ReaConfig,
  request: JobRequest,
  json: boolean,
  deps: AnalyzeDeps = {},
): Promise<CommandResult> {
  const target = validateTargetInput(request.target)
  if (!target.ok) return { code: EXIT.invalidTarget, output: `dsh-rea: ${target.reason}` }

  let info: Awaited<ReturnType<typeof stat>>
  try {
    info = await stat(target.path)
  } catch (error) {
    if ((error as { code?: unknown }).code === 'ENOENT') {
      return {
        code: EXIT.invalidTarget,
        output: `dsh-rea: target not found or not a file: ${target.path}`,
      }
    }
    throw new ReaError(
      ERROR_CODES.INTERNAL,
      `cannot inspect target ${target.path}: ${error instanceof Error ? error.message : String(error)}`,
    )
  }
  if (!info.isFile()) {
    return { code: EXIT.invalidTarget, output: `dsh-rea: target not found or not a file: ${target.path}` }
  }

  let runtime: RuntimeInfo
  try {
    runtime = await (deps.probe ?? probeRuntime)(config)
  } catch (error) {
    return {
      code: EXIT.runtimeNotReady,
      output: `dsh-rea: runtime probe failed: ${error instanceof Error ? error.message : String(error)}`,
    }
  }
  if (!runtime.nodeCompatible) {
    return {
      code: EXIT.runtimeNotReady,
      output: `dsh-rea: unsupported Node runtime ${runtime.nodeVersion ?? '(missing)'} at ${runtime.nodePath}`,
    }
  }
  if (!runtime.reaInstalled) {
    return { code: EXIT.runtimeNotReady, output: `dsh-rea: REA script not found: ${runtime.reaScript}` }
  }
  if (request.provider === 'ghidra' && !runtime.ghidraPresent) {
    return {
      code: EXIT.runtimeNotReady,
      output: 'dsh-rea: ENGINE_MISSING: the requested Ghidra engine is not configured',
    }
  }

  const started = Date.now()
  try {
    const outcome = await runReaJob(
      config,
      { ...request, target: target.path },
      { timeoutMs: config.jobTimeoutMs, signal: new AbortController().signal, maxOutputBytes: config.maxOutputChars * 4 },
    )
    const payload = {
      ok: true as const,
      provider: outcome.result.provider ?? null,
      durationMs: Date.now() - started,
      truncated: outcome.result.truncated,
      text: outcome.result.text,
    }
    return {
      code: EXIT.ok,
      output: json ? JSON.stringify(payload) : outcome.result.text,
    }
  } catch (error) {
    const rea =
      error instanceof ReaError
        ? error
        : new ReaError(ERROR_CODES.INTERNAL, error instanceof Error ? error.message : String(error))
    return {
      code: EXIT.analysisFailed,
      output: json
        ? JSON.stringify({ ok: false, error: rea.toPayload() })
        : `dsh-rea: ${rea.code}: ${rea.message}`,
    }
  }
}
