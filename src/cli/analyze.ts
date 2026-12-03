/**
 * `dsh-rea analyze`: execute the shared host analysis path and render its
 * result. Target, argument and runtime checks live in `host/analysis.ts`; this
 * module only maps outcomes to the documented CLI exit codes and text.
 */

import { ERROR_CODES, ReaError, type JobRequest, type RuntimeInfo } from '../shared/contract.js'
import type { ReaConfig } from '../host/config.js'
import { runAnalysis, type AnalysisRun } from '../host/analysis.js'
import { providerEnvironment } from '../host/providers.js'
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
 * Run one analysis through the shared host path.
 *
 * @param config - resolved config.
 * @param request - job request (target required).
 * @param json - emit a single JSON object.
 * @param deps - injected runtime probe.
 * @returns exit code and the text to print.
 */
export async function runAnalyze(
  config: ReaConfig,
  request: JobRequest,
  json: boolean,
  deps: AnalyzeDeps = {},
): Promise<CommandResult> {
  try {
    const run: AnalysisRun = await runAnalysis(
      config,
      request,
      {
        timeoutMs: config.jobTimeoutMs,
        signal: new AbortController().signal,
        maxOutputBytes: config.maxOutputChars * 4,
        providerEnv: providerEnvironment(config),
      },
      { runtime: () => (deps.probe ?? probeRuntime)(config) },
    )
    const payload = {
      ok: true as const,
      provider: run.outcome.result.provider ?? null,
      durationMs: run.durationMs,
      truncated: run.outcome.result.truncated,
      text: run.outcome.result.text,
    }
    return {
      code: EXIT.ok,
      output: json ? JSON.stringify(payload) : run.outcome.result.text,
    }
  } catch (error) {
    const rea =
      error instanceof ReaError
        ? error
        : new ReaError(ERROR_CODES.INTERNAL, error instanceof Error ? error.message : String(error))
    return {
      code: exitCodeForAnalysisError(rea),
      output: json
        ? JSON.stringify({ ok: false, error: rea.toPayload() })
        : `dsh-rea: ${describeAnalysisError(rea)}`,
    }
  }
}

/** Map a preparation or execution error to a documented CLI exit code. */
export function exitCodeForAnalysisError(error: ReaError): number {
  switch (error.code) {
    case ERROR_CODES.INVALID_TARGET:
    case ERROR_CODES.TARGET_NOT_FOUND:
    case ERROR_CODES.TARGET_NOT_FILE:
      return EXIT.invalidTarget
    case ERROR_CODES.INVALID_REQUEST:
      return EXIT.usage
    case ERROR_CODES.NODE_INCOMPATIBLE:
    case ERROR_CODES.REA_NOT_INSTALLED:
    case ERROR_CODES.ENGINE_MISSING:
      return EXIT.runtimeNotReady
    case ERROR_CODES.INTERNAL:
      return error.details?.phase === 'runtime-probe' ? EXIT.runtimeNotReady : EXIT.analysisFailed
    default:
      return EXIT.analysisFailed
  }
}

/** Human-readable line for one analysis error. */
function describeAnalysisError(error: ReaError): string {
  const details = error.details ?? {}
  switch (error.code) {
    case ERROR_CODES.TARGET_NOT_FOUND:
    case ERROR_CODES.TARGET_NOT_FILE:
      return `target not found or not a file: ${String(details.path ?? '')}`
    case ERROR_CODES.NODE_INCOMPATIBLE:
      return `unsupported Node runtime ${String(details.nodeVersion ?? '(missing)')} at ${String(details.nodePath ?? '')}`
    case ERROR_CODES.REA_NOT_INSTALLED:
      return `REA script not found: ${String(details.reaScript ?? '')}`
    case ERROR_CODES.ENGINE_MISSING:
      return `ENGINE_MISSING: ${error.message}`
    default:
      return `${error.code}: ${error.message}`
  }
}
