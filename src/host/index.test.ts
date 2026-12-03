import type { IncomingMessage, ServerResponse } from 'node:http'

import { describe, expect, it, vi } from 'vitest'

import { createHandler } from './index.js'
import type { RouteDeps } from './routes.js'

/** Minimal response double that records what the handler wrote. */
function responseDouble(): {
  res: ServerResponse
  status: () => number
  body: () => unknown
} {
  let status = 0
  let body: unknown
  const res = {
    headersSent: false,
    writableEnded: false,
    writeHead: vi.fn((code: number) => {
      status = code
    }),
    end: vi.fn((text: string) => {
      body = JSON.parse(text)
    }),
  } as unknown as ServerResponse
  return { res, status: () => status, body: () => body }
}

describe('createHandler request trust', () => {
  it('rejects an untrusted Host with the FORBIDDEN envelope', async () => {
    const handler = createHandler({} as RouteDeps)
    const req = {
      url: '/rea/api/status',
      method: 'GET',
      headers: { host: 'evil.example:8080' },
      on: vi.fn(),
      off: vi.fn(),
    } as unknown as IncomingMessage
    const { res, status, body } = responseDouble()
    await handler(req, res)
    expect(status()).toBe(403)
    expect(body()).toEqual({
      ok: false,
      error: { code: 'FORBIDDEN', message: 'request is not from a trusted local page' },
    })
  })
})
