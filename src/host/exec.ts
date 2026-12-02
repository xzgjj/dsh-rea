/**
 * Spawn the isolated Node runtime and run one REA CLI command.
 *
 * The child gets a minimal environment plus the configured Ghidra and JDK
 * locations; nothing is written to the user or machine environment. On
 * timeout or cancellation the whole process tree is terminated with
 * `taskkill /T`.
 */

import { spawn } from 'node:child_process'

import { ERROR_CODES, ReaError, type JobResult } from '../shared/contract.js'
import { parseReaOutput } from '../shared/result.js'
import type { AnalysisRequest } from '../shared/commands.js'
import type { ReaConfig } from './config.js'
import type { JobOutcome } from './jobs.js'
import { buildReaCommandArgs } from './rea-adapter.js'

/** Bounds and cancellation for one child run. */
export interface ExecOptions {
  timeoutMs: number
  signal: AbortSignal
  maxOutputBytes: number
}

/** Outcome of a finished child process. */
interface ProcessOutcome {
  code: number | null
  stdout: string
  stderr: string
  timedOut: boolean
  canceled: boolean
}

const ENV_KEYS = [
  'PATH',
  'PATHEXT',
  'SystemRoot',
  'SYSTEMROOT',
  'TEMP',
  'TMP',
  'USERPROFILE',
  'APPDATA',
  'LOCALAPPDATA',
  'ComSpec',
] as const

/**
 * Build the child environment.
 *
 * @param config - resolved row config.
 * @returns a minimal environment with the isolated engine locations.
 */
export function childEnvironment(config: ReaConfig): Record<string, string> {
  const env: Record<string, string> = {}
  for (const key of ENV_KEYS) {
    const value = process.env[key]
    if (value !== undefined) env[key] = value
  }
  env.GHIDRA_INSTALL_DIR = config.ghidraHome
  env.JAVA_HOME = config.javaHome
  return env
}

/**
 * Run one analysis job through the isolated runtime.
 *
 * @param config - resolved row config.
 * @param request - the job request.
 * @param options - timeout, cancellation and byte cap.
 * @returns the normalized result and exit code.
 * @throws ReaError `TIMEOUT`, `CANCELED`, `SPAWN_FAILED` or `PROVIDER_ERROR`.
 */
export async function runReaJob(
  config: ReaConfig,
  request: AnalysisRequest,
  options: ExecOptions,
): Promise<JobOutcome> {
  const args = buildReaCommandArgs(request)
  const outcome = await runProcess(
    config.nodeExecutable,
    [config.reaScript, ...args],
    childEnvironment(config),
    options,
  )

  if (outcome.timedOut) {
    throw new ReaError(ERROR_CODES.TIMEOUT, `analysis exceeded ${options.timeoutMs} ms`)
  }
  if (outcome.canceled) {
    throw new ReaError(ERROR_CODES.CANCELED, 'analysis canceled')
  }
  // `rea doctor` exits 1 when the environment is not fully healthy; that JSON
  // report is the answer, not a command failure.
  const acceptedExit = outcome.code === 0 || (request.kind === 'doctor' && outcome.code === 1)
  if (!acceptedExit) {
    throw new ReaError(
      ERROR_CODES.PROVIDER_ERROR,
      outcome.stderr.trim() || `REA exited with code ${outcome.code ?? 'unknown'}`,
      { exitCode: outcome.code },
    )
  }

  const parsed = parseReaOutput(outcome.stdout)
  const result: JobResult = {
    text: parsed.text,
    truncated: false,
    ...(parsed.provider === undefined ? {} : { provider: parsed.provider }),
  }
  return { result, exitCode: outcome.code }
}

function runProcess(
  executable: string,
  args: string[],
  env: Record<string, string>,
  options: ExecOptions,
): Promise<ProcessOutcome> {
  return new Promise(resolve => {
    let settled = false
    let stdout = ''
    let stderr = ''
    let timedOut = false
    let canceled = false

    const child = spawn(executable, args, { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })

    const settle = (code: number | null): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ code, stdout, stderr, timedOut, canceled })
    }

    const killTree = (): void => {
      if (child.pid === undefined) return
      const killer = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
        windowsHide: true,
        stdio: 'ignore',
      })
      killer.unref()
    }

    const timer = setTimeout(() => {
      timedOut = true
      killTree()
      settle(null)
    }, options.timeoutMs)
    timer.unref?.()

    const onAbort = (): void => {
      canceled = true
      killTree()
      settle(null)
    }
    options.signal.addEventListener('abort', onAbort, { once: true })

    child.stdout?.on('data', (chunk: Buffer) => {
      if (stdout.length < options.maxOutputBytes) stdout += chunk.toString('utf8')
    })
    child.stderr?.on('data', (chunk: Buffer) => {
      if (stderr.length < options.maxOutputBytes) stderr += chunk.toString('utf8')
    })
    child.on('error', (error: Error) => {
      timedOut = false
      stderr += error.message
      settle(null)
    })
    child.on('close', (code: number | null) => {
      options.signal.removeEventListener('abort', onAbort)
      settle(code)
    })
  })
}
