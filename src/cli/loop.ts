/**
 * `dsh-rea loop`: drive one agent turn through the workbench HTTP API.
 *
 * The command is a thin SSE client, not a second agent runtime: it posts to
 * `/rea/api/chat/stream`, prints the streamed `run` frames (thinking, tools,
 * turn boundaries) and the final answer, and exits with a code the shell can
 * gate on. It never reads the project, never writes files, and only talks to a
 * loopback workbench.
 */

import { ERROR_CODES, ReaError, type CapabilityProfile, type ChatResponse, type RunEvent } from '../shared/contract.js'
import { isLoopbackHostname } from '../host/request-trust.js'

/** Exit codes owned by `loop` (0, 2 and 3 keep the CLI-wide meanings). */
export const LOOP_EXIT = {
  ok: 0,
  usage: 2,
  hostUnavailable: 3,
  turnFailed: 6,
} as const

/** One parsed Server-Sent Event frame. */
export interface SseFrame {
  event: string
  data: string
}

/** Resolved `loop run` request. */
export interface LoopRequest {
  baseUrl: string
  prompt: string
  conversationId?: string
  profile: CapabilityProfile
  json: boolean
  timeoutMs: number
}

/** Injectable transport so tests never open a real socket. */
export interface LoopDeps {
  fetch?: typeof fetch
  write?: (text: string) => void
  writeError?: (text: string) => void
}

/**
 * Parse as many complete SSE frames as the buffer holds.
 *
 * @param buffer - text received so far.
 * @returns the complete frames and the trailing partial frame.
 */
export function feedSse(buffer: string): { frames: SseFrame[]; rest: string } {
  const frames: SseFrame[] = []
  let rest = buffer
  while (true) {
    const boundary = rest.indexOf('\n\n')
    if (boundary === -1) break
    const block = rest.slice(0, boundary)
    rest = rest.slice(boundary + 2)
    let event = 'message'
    const data: string[] = []
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim()
      else if (line.startsWith('data:')) data.push(line.slice(5).trim())
    }
    if (data.length > 0) frames.push({ event, data: data.join('\n') })
  }
  return { frames, rest }
}

/**
 * Validate the command line and resolve defaults.
 *
 * @param flags - parsed long flags.
 * @param positionals - positional arguments (the prompt).
 * @returns the request to execute.
 * @throws ReaError `INVALID_REQUEST` for missing or malformed values.
 */
export function parseLoopRequest(
  flags: Record<string, string | true>,
  positionals: readonly string[],
): LoopRequest {
  const url = typeof flags.url === 'string' ? flags.url.trim() : ''
  if (url === '') throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'loop requires --url <workbench url>')
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new ReaError(ERROR_CODES.INVALID_REQUEST, '--url must be an absolute http(s) URL')
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ReaError(ERROR_CODES.INVALID_REQUEST, '--url must use http or https')
  }
  if (!isLoopbackHostname(parsed.hostname)) {
    throw new ReaError(ERROR_CODES.INVALID_REQUEST, '--url must point at a loopback workbench')
  }
  const prompt = positionals.join(' ').trim()
  if (prompt === '') throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'the prompt is required')
  const profileFlag = typeof flags.profile === 'string' ? flags.profile.trim() : 'safe-chat'
  if (profileFlag !== 'full' && profileFlag !== 'safe-chat' && profileFlag !== 'rea-readonly') {
    throw new ReaError(ERROR_CODES.INVALID_REQUEST, '--profile must be full, safe-chat or rea-readonly')
  }
  const timeoutFlag = typeof flags.timeout === 'string' ? Number(flags.timeout) : 600_000
  if (!Number.isSafeInteger(timeoutFlag) || timeoutFlag <= 0) {
    throw new ReaError(ERROR_CODES.INVALID_REQUEST, '--timeout must be a positive integer (ms)')
  }
  return {
    baseUrl: parsed.href.replace(/\/+$/, ''),
    prompt: prompt.slice(0, 8000),
    ...(typeof flags.conversation === 'string' && flags.conversation.trim() !== ''
      ? { conversationId: flags.conversation.trim().slice(0, 80) }
      : {}),
    profile: profileFlag,
    json: flags.json === true,
    timeoutMs: timeoutFlag,
  }
}

/**
 * Run one turn and print its stream.
 *
 * Frames:
 * - `delta` — assistant text; text mode writes it straight to stdout.
 * - `run` — one `RunEvent` (thinking/tool/turn/stats); text mode summarises it.
 * - `done` — full `ChatResponse` (JSON mode only).
 * - `error` — terminal failure, mapped to an exit code.
 *
 * @param request - resolved request.
 * @param deps - injected fetch and writers.
 * @returns the process exit code.
 */
export async function runLoop(request: LoopRequest, deps: LoopDeps = {}): Promise<number> {
  const fetchImpl = deps.fetch ?? fetch
  const write = deps.write ?? ((text: string) => process.stdout.write(text))
  const writeError = deps.writeError ?? ((text: string) => process.stderr.write(text))
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), request.timeoutMs)
  try {
    const response = await fetchImpl(`${request.baseUrl}/rea/api/chat/stream`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'text/event-stream' },
      body: JSON.stringify({
        message: request.prompt,
        profile: request.profile,
        ...(request.conversationId === undefined ? {} : { conversationId: request.conversationId }),
      }),
      signal: controller.signal,
    })
    if (!response.ok) {
      const detail = await response.text().catch(() => '')
      throw new ReaError(ERROR_CODES.PROVIDER_ERROR, `workbench returned HTTP ${response.status}${detail === '' ? '' : `: ${detail.slice(0, 200)}`}`)
    }
    if (response.body === null) throw new ReaError(ERROR_CODES.PROVIDER_ERROR, 'the workbench returned no stream')

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let failure: { code: string; message: string } | undefined
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const parsedFrames = feedSse(buffer)
      buffer = parsedFrames.rest
      for (const frame of parsedFrames.frames) {
        if (frame.event === 'delta') {
          const text = readString(frame.data, 'text')
          if (text !== '') emit(write, request.json, { type: 'delta', text }, () => text)
        } else if (frame.event === 'run') {
          const event = JSON.parse(frame.data) as RunEvent
          emit(write, request.json, { type: 'run', event }, () => summarise(event))
        } else if (frame.event === 'done') {
          const result = JSON.parse(frame.data) as ChatResponse
          if (request.json) write(`${JSON.stringify({ type: 'done', response: result })}\n`)
        } else if (frame.event === 'error') {
          const payload = JSON.parse(frame.data) as { code?: string; message?: string }
          failure = { code: payload.code ?? ERROR_CODES.INTERNAL, message: payload.message ?? 'turn failed' }
        }
      }
    }
    if (failure !== undefined) {
      writeError(`dsh-rea loop: ${failure.message} (${failure.code})\n`)
      return LOOP_EXIT.turnFailed
    }
    return LOOP_EXIT.ok
  } catch (error) {
    const aborted = error instanceof Error && error.name === 'AbortError'
    const message = aborted
      ? `the turn did not finish within ${request.timeoutMs}ms`
      : error instanceof Error ? error.message : String(error)
    writeError(`dsh-rea loop: ${message}\n`)
    return aborted ? LOOP_EXIT.turnFailed : LOOP_EXIT.hostUnavailable
  } finally {
    clearTimeout(timer)
  }
}

/** Emit one frame in the format the caller asked for. */
function emit(
  write: (text: string) => void,
  json: boolean,
  frame: unknown,
  text: () => string,
): void {
  if (json) write(`${JSON.stringify(frame)}\n`)
  else write(text())
}

/** Compact human line for one run event. */
function summarise(event: RunEvent): string {
  switch (event.type) {
    case 'thinking':
      return event.text
    case 'tool':
      return event.phase === 'call'
        ? `\n[tool ${event.name}] ${event.arguments ?? ''}\n`
        : `[tool ${event.name}] ${event.ok === false ? 'failed' : 'ok'}\n`
    case 'turn':
      return `\n[turn ${event.turn} ${event.phase}${event.reason === undefined ? '' : ` ${event.reason}`}]\n`
    case 'step':
      return ''
    case 'context':
      return ''
    case 'stats':
      return ''
    default:
      return ''
  }
}

/** Read one string field from a JSON frame payload without throwing. */
function readString(raw: string, key: string): string {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    return typeof parsed[key] === 'string' ? parsed[key] : ''
  } catch {
    return ''
  }
}
