import { describe, expect, it, vi } from 'vitest'

import { ERROR_CODES, ReaError } from '../shared/contract.js'
import { LOOP_EXIT, feedSse, parseLoopRequest, runLoop, type LoopRequest } from './loop.js'

function sseResponse(frames: readonly string[]): Response {
  const encoder = new TextEncoder()
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const frame of frames) controller.enqueue(encoder.encode(frame))
      controller.close()
    },
  })
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } })
}

function request(overrides: Partial<LoopRequest> = {}): LoopRequest {
  return {
    baseUrl: 'http://127.0.0.1:9123',
    prompt: 'hello',
    profile: 'safe-chat',
    json: false,
    timeoutMs: 60_000,
    ...overrides,
  }
}

describe('feedSse', () => {
  it('splits complete frames and keeps the trailing partial one', () => {
    const { frames, rest } = feedSse('event: delta\ndata: {"text":"Hi"}\n\nevent: done\ndata: {}\n\nevent: run\ndata: {"ty')
    expect(frames).toEqual([
      { event: 'delta', data: '{"text":"Hi"}' },
      { event: 'done', data: '{}' },
    ])
    expect(rest).toBe('event: run\ndata: {"ty')
  })

  it('joins multi-line data and defaults the event name', () => {
    const { frames } = feedSse('data: a\ndata: b\n\n')
    expect(frames).toEqual([{ event: 'message', data: 'a\nb' }])
  })
})

describe('parseLoopRequest', () => {
  it('requires a loopback url and a prompt', () => {
    expect(() => parseLoopRequest({}, [])).toThrow(ReaError)
    expect(() => parseLoopRequest({ url: 'http://example.com:9123' }, ['x'])).toThrow(
      'loopback workbench',
    )
    expect(() => parseLoopRequest({ url: 'ftp://127.0.0.1' }, ['x'])).toThrow(ReaError)
    expect(() => parseLoopRequest({ url: 'http://127.0.0.1:9123' }, [])).toThrow('the prompt is required')
  })

  it('defaults to safe-chat and accepts documented flags', () => {
    const parsed = parseLoopRequest(
      { url: 'http://127.0.0.1:9123/', profile: 'rea-readonly', conversation: 'c-1', timeout: '5000', json: true },
      ['check', 'strings'],
    )
    expect(parsed).toMatchObject({
      baseUrl: 'http://127.0.0.1:9123',
      prompt: 'check strings',
      profile: 'rea-readonly',
      conversationId: 'c-1',
      json: true,
      timeoutMs: 5000,
    })
    expect(parseLoopRequest({ url: 'http://localhost:9123' }, ['x']).profile).toBe('safe-chat')
  })

  it('rejects an unknown profile or a non-positive timeout', () => {
    expect(() => parseLoopRequest({ url: 'http://127.0.0.1:9123', profile: 'root' }, ['x'])).toThrow(
      '--profile must be full',
    )
    expect(() => parseLoopRequest({ url: 'http://127.0.0.1:9123', timeout: '0' }, ['x'])).toThrow(
      '--timeout must be a positive integer',
    )
  })
})

describe('runLoop', () => {
  it('prints deltas and run events in text mode', async () => {
    const stdout: string[] = []
    const stderr: string[] = []
    const fetchImpl = vi.fn(async () =>
      sseResponse([
        'event: delta\ndata: {"text":"你好"}\n\n',
        'event: run\ndata: {"type":"thinking","turn":1,"step":1,"text":"先想","at":1}\n\n',
        'event: run\ndata: {"type":"turn","turn":1,"phase":"end","reason":"completed","at":2}\n\n',
        'event: done\ndata: {"reply":"你好","ops":[]}\n\n',
      ]),
    ) as unknown as typeof fetch

    const code = await runLoop(request(), {
      fetch: fetchImpl,
      write: text => stdout.push(text),
      writeError: text => stderr.push(text),
    })

    expect(code).toBe(LOOP_EXIT.ok)
    expect(stdout.join('')).toContain('你好')
    expect(stdout.join('')).toContain('[turn 1 end completed]')
    expect(stderr.join('')).toBe('')
    expect(fetchImpl).toHaveBeenCalledWith(
      'http://127.0.0.1:9123/rea/api/chat/stream',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ message: 'hello', profile: 'safe-chat' }),
      }),
    )
  })

  it('writes one NDJSON object per frame in json mode', async () => {
    const lines: string[] = []
    const fetchImpl = vi.fn(async () =>
      sseResponse([
        'event: delta\ndata: {"text":"ok"}\n\n',
        'event: done\ndata: {"reply":"ok","ops":[]}\n\n',
      ]),
    ) as unknown as typeof fetch

    const code = await runLoop(request({ json: true }), {
      fetch: fetchImpl,
      write: text => lines.push(text),
    })

    expect(code).toBe(LOOP_EXIT.ok)
    expect(lines.map(line => JSON.parse(line))).toEqual([
      { type: 'delta', text: 'ok' },
      { type: 'done', response: { reply: 'ok', ops: [] } },
    ])
  })

  it('maps an error frame to the turn-failed exit code', async () => {
    const stderr: string[] = []
    const fetchImpl = vi.fn(async () =>
      sseResponse(['event: delta\ndata: {"text":"半截"}\n\n', `event: error\ndata: ${JSON.stringify({ code: ERROR_CODES.CANCELED, message: 'stopped' })}\n\n`]),
    ) as unknown as typeof fetch

    const code = await runLoop(request(), {
      fetch: fetchImpl,
      write: () => {},
      writeError: text => stderr.push(text),
    })

    expect(code).toBe(LOOP_EXIT.turnFailed)
    expect(stderr.join('')).toContain('stopped')
    expect(stderr.join('')).toContain(ERROR_CODES.CANCELED)
  })

  it('maps an unreachable workbench to the host exit code', async () => {
    const stderr: string[] = []
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('fetch failed')
    }) as unknown as typeof fetch

    const code = await runLoop(request(), {
      fetch: fetchImpl,
      write: () => {},
      writeError: text => stderr.push(text),
    })

    expect(code).toBe(LOOP_EXIT.hostUnavailable)
    expect(stderr.join('')).toContain('fetch failed')
  })

  it('rejects a non-2xx response', async () => {
    const stderr: string[] = []
    const fetchImpl = vi.fn(async () => new Response('bad', { status: 500 })) as unknown as typeof fetch

    const code = await runLoop(request(), {
      fetch: fetchImpl,
      write: () => {},
      writeError: text => stderr.push(text),
    })

    expect(code).toBe(LOOP_EXIT.hostUnavailable)
    expect(stderr.join('')).toContain('HTTP 500')
  })
})
