/**
 * Command dispatch for the dsh-rea CLI. `index.ts` is the process entry; this
 * module stays importable so tests can call `main` without side effects.
 */

import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { ERROR_CODES, ReaError, isJobKind, type JobRequest } from '../shared/contract.js'
import { probeRuntime } from '../host/runtime.js'
import { parseArgs, stringFlag } from './args.js'
import { runAnalyze, EXIT, type CommandResult } from './analyze.js'
import { listMcpTools } from './catalog.js'
import { resolveCliConfig } from './config-load.js'
import { planYaml } from './plan.js'
import { allPassed, verifyBundle } from './verify.js'
import { parseLoopRequest, runLoop } from './loop.js'

/** CLI version; a test keeps it equal to package.json. */
export const VERSION = '0.2.2'

const USAGE = `dsh-rea <command> [options]

Commands:
  doctor    check Node, REA, Ghidra and JDK readiness
  verify    validate the bundle manifest and packaged files
  plan      print the dsh-rea plugin config as YAML
  analyze   run one REA analysis through the isolated runtime
  catalog   list tools the REA MCP server advertises
  loop      drive one agent turn through a running workbench (SSE/NDJSON)

Options:
  doctor    [--json] [--config <file>]
  verify    [--json]
  plan      [--json] [--config <file>]
  analyze   <target> [--kind analyze|function|decompile|search|instructions]
            [--selector <name|0xADDR>] [--provider <id>] [--timeout <ms>]
            [--config <file>] [--json]
  catalog   [--timeout <ms>] [--config <file>] [--json]
  loop      <prompt> --url <http://127.0.0.1:port>
            [--profile full|safe-chat|rea-readonly] [--conversation <id>]
            [--timeout <ms>] [--json]

Exit codes: 0 ok, 1 check failed, 2 usage, 3 runtime not ready / host
            unreachable, 4 invalid target, 5 analysis failed, 6 turn failed.
`

const ALLOWED: Record<string, readonly string[]> = {
  doctor: ['json', 'config'],
  verify: ['json'],
  plan: ['json', 'config'],
  analyze: ['json', 'kind', 'selector', 'provider', 'timeout', 'config'],
  catalog: ['json', 'timeout', 'config'],
  loop: ['json', 'url', 'profile', 'conversation', 'timeout'],
}

/**
 * Run one CLI invocation.
 *
 * @param argv - arguments after the node executable and script.
 * @returns the process exit code.
 */
export async function main(argv: readonly string[]): Promise<number> {
  const parsed = parseArgs(argv)

  if (parsed.flags.version === true) {
    console.log(VERSION)
    return EXIT.ok
  }
  if (parsed.flags.help === true) {
    console.log(USAGE)
    return EXIT.ok
  }
  if (parsed.command === undefined || parsed.command === 'help') {
    console.error(USAGE)
    return EXIT.usage
  }

  const command = parsed.command
  const allowed = ALLOWED[command]
  if (allowed === undefined) {
    console.error(`dsh-rea: unknown command "${command}"\n`)
    console.error(USAGE)
    return EXIT.usage
  }
  const unknown = Object.keys(parsed.flags).filter(flag => !allowed.includes(flag))
  if (unknown.length > 0) {
    console.error(`dsh-rea: unknown option(s) for ${command}: ${unknown.map(f => `--${f}`).join(', ')}`)
    return EXIT.usage
  }

  try {
    switch (command) {
      case 'doctor':
        return await doctor(parsed.flags)
      case 'verify':
        return await verify(parsed.flags)
      case 'plan':
        return plan(parsed.flags)
      case 'analyze':
        return await analyze(parsed.flags, parsed.positionals)
      case 'catalog':
        return await catalog(parsed.flags)
      case 'loop':
        return await runLoop(parseLoopRequest(parsed.flags, parsed.positionals))
      default:
        return EXIT.usage
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error(`dsh-rea: ${message}`)
    return exitCodeForError(error)
  }
}

/** Map a ReaError code to the documented CLI exit code. */
export function exitCodeForError(error: unknown): number {
  if (!(error instanceof ReaError)) return EXIT.analysisFailed
  switch (error.code) {
    case ERROR_CODES.INVALID_REQUEST:
    case ERROR_CODES.NOT_FOUND:
    case ERROR_CODES.METHOD_NOT_ALLOWED:
    case ERROR_CODES.FORBIDDEN:
      return EXIT.usage
    case ERROR_CODES.INVALID_TARGET:
    case ERROR_CODES.TARGET_NOT_FOUND:
    case ERROR_CODES.TARGET_NOT_FILE:
      return EXIT.invalidTarget
    case ERROR_CODES.REA_NOT_INSTALLED:
    case ERROR_CODES.NODE_INCOMPATIBLE:
    case ERROR_CODES.ENGINE_MISSING:
      return EXIT.runtimeNotReady
    default:
      return EXIT.analysisFailed
  }
}

/** Package root, anchored to this module instead of the caller's cwd. */
export function packageRoot(): string {
  let dir = dirname(fileURLToPath(import.meta.url))
  for (let depth = 0; depth < 8; depth += 1) {
    if (existsSync(join(dir, 'package.json'))) return dir
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  return process.cwd()
}

function configFile(flags: Record<string, string | true>): string | undefined {
  return stringFlag(flags, 'config')
}

async function doctor(flags: Record<string, string | true>): Promise<number> {
  const config = resolveCliConfig({ file: configFile(flags) })
  const runtime = await probeRuntime(config)
  const ready =
    runtime.nodeCompatible && runtime.reaInstalled && runtime.ghidraPresent && runtime.javaPresent
  if (flags.json === true) {
    console.log(JSON.stringify({ ok: ready, runtime }))
  } else {
    const row = (label: string, ok: boolean, detail: string): string =>
      `${ok ? 'ok  ' : 'FAIL'}  ${label.padEnd(10)} ${detail}`
    console.log(row('node', runtime.nodeCompatible, `${runtime.nodeVersion ?? '(missing)'}  ${runtime.nodePath}`))
    console.log(row('rea', runtime.reaInstalled, `${runtime.reaVersion ?? '(missing)'}  ${runtime.reaScript}`))
    console.log(row('ghidra', runtime.ghidraPresent, `${runtime.ghidraVersion ?? ''}  ${runtime.ghidraPath}`))
    console.log(row('java', runtime.javaPresent, `${runtime.javaVersion ?? ''}  ${runtime.javaPath}`))
    console.log(ready ? '\nready' : '\nnot ready')
  }
  return ready ? EXIT.ok : EXIT.checkFailed
}

async function verify(flags: Record<string, string | true>): Promise<number> {
  // Anchor to the installed package, not the directory the user happens to be in.
  const root = packageRoot()
  const checks = await verifyBundle(root, true)
  const ok = allPassed(checks)
  if (flags.json === true) {
    console.log(JSON.stringify({ ok, checks }))
  } else {
    for (const check of checks) {
      console.log(`${check.ok ? 'ok  ' : 'FAIL'}  ${check.name}${check.detail === undefined ? '' : ` — ${check.detail}`}`)
    }
    console.log(ok ? '\nverify: all checks passed' : '\nverify: failures above')
  }
  return ok ? EXIT.ok : EXIT.checkFailed
}

function plan(flags: Record<string, string | true>): number {
  const config = resolveCliConfig({ file: configFile(flags) })
  const yaml = planYaml(config)
  console.log(flags.json === true ? JSON.stringify({ yaml }) : yaml)
  return EXIT.ok
}

async function analyze(
  flags: Record<string, string | true>,
  positionals: readonly string[],
): Promise<number> {
  const target = positionals[0]
  if (target === undefined) {
    console.error('dsh-rea: analyze needs <target>')
    return EXIT.usage
  }
  if (positionals.length > 1) {
    console.error(`dsh-rea: unexpected argument(s): ${positionals.slice(1).join(' ')}`)
    return EXIT.usage
  }
  const kind = stringFlag(flags, 'kind') ?? 'analyze'
  if (!isJobKind(kind)) {
    console.error(`dsh-rea: unknown --kind "${kind}"`)
    return EXIT.usage
  }
  if (kind === 'doctor') {
    console.error('dsh-rea: --kind doctor is not accepted; use "dsh-rea doctor"')
    return EXIT.usage
  }
  const request: JobRequest = { kind, target }
  const selector = stringFlag(flags, 'selector')
  const provider = stringFlag(flags, 'provider')
  if (selector !== undefined) request.selector = selector
  if (provider !== undefined) request.provider = provider

  const timeout = stringFlag(flags, 'timeout')
  const overrides: Record<string, string | number> = {}
  if (timeout !== undefined) {
    const value = Number(timeout)
    if (!Number.isInteger(value) || value <= 0) {
      console.error(`dsh-rea: --timeout must be a positive integer`)
      return EXIT.usage
    }
    overrides.jobTimeoutMs = value
  }

  const config = resolveCliConfig({ file: configFile(flags), overrides })
  const result: CommandResult = await runAnalyze(config, request, flags.json === true)
  console.log(result.output)
  return result.code
}

async function catalog(flags: Record<string, string | true>): Promise<number> {
  const config = resolveCliConfig({ file: configFile(flags) })
  const timeoutText = stringFlag(flags, 'timeout')
  const timeout = timeoutText === undefined ? 60_000 : Number(timeoutText)
  if (!Number.isInteger(timeout) || timeout <= 0) {
    console.error('dsh-rea: --timeout must be a positive integer')
    return EXIT.usage
  }
  try {
    const tools = await listMcpTools(config, timeout)
    if (flags.json === true) {
      console.log(JSON.stringify(tools))
    } else {
      for (const tool of tools) console.log(`${tool.name}\t${tool.description}`)
    }
    return EXIT.ok
  } catch (error) {
    const rea =
      error instanceof ReaError
        ? error
        : new ReaError(ERROR_CODES.INTERNAL, error instanceof Error ? error.message : String(error))
    console.error(`dsh-rea: ${rea.code}: ${rea.message}`)
    return EXIT.analysisFailed
  }
}
