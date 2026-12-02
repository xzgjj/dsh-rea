import { createServer, request, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { DEFAULT_CONFIG } from '../src/host/config.js'
import { apply } from '../src/host/index.js'

interface Reply {
  status: number
  body: string
}

let server: Server
let port: number

function startServer(): Promise<Server> {
  return new Promise(resolve => {
    const server = createServer()
    resolve(server)
  })
}

function send(
  options: {
    method: string
    path: string
    headers?: Record<string, string>
    body?: string
  },
): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port,
        method: options.method,
        path: options.path,
        headers: { host: `127.0.0.1:${port}`, ...options.headers },
      },
      res => {
        const chunks: Buffer[] = []
        res.on('data', chunk => chunks.push(chunk))
        res.on('end', () =>
          resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }),
        )
      },
    )
    req.on('error', reject)
    req.setTimeout(15_000, () => req.destroy(new Error('request timed out')))
    if (options.body !== undefined) req.write(options.body)
    req.end()
  })
}

beforeAll(async () => {
  const routes: Array<{ handler: (req: unknown, res: unknown) => Promise<void> }> = []
  const ctx = {
    webServer: {
      register(route: { handler: (req: unknown, res: unknown) => Promise<void> }) {
        routes.push(route)
        return () => {}
      },
    },
    get: (name: string) =>
      name === 'directoryPicker'
        ? { capability: () => ({ kind: 'native', pick: async () => 'D:\\samples' }) }
        : undefined,
    effect: (callback: () => () => void) => {
      callback()
      return () => {}
    },
  }
  const saved = {
    dir: process.env.DSH_PROFILE_DIR,
    home: process.env.DSH_HOME,
    profile: process.env.DSH_PROFILE,
  }
  delete process.env.DSH_PROFILE_DIR
  delete process.env.DSH_HOME
  delete process.env.DSH_PROFILE
  try {
    apply(ctx as never, { ...DEFAULT_CONFIG })
  } finally {
    if (saved.dir !== undefined) process.env.DSH_PROFILE_DIR = saved.dir
    if (saved.home !== undefined) process.env.DSH_HOME = saved.home
    if (saved.profile !== undefined) process.env.DSH_PROFILE = saved.profile
  }
  server = await startServer()
  server.on('request', (req, res) => {
    void routes[0]?.handler(req, res)
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()))
  port = (server.address() as AddressInfo).port
})

afterAll(async () => {
  await new Promise<void>(resolve => server.close(() => resolve()))
})

const json = () => ({ 'content-type': 'application/json' })

describe('HTTP carrier', () => {
  it('rejects a non-loopback Host with 403', async () => {
    const reply = await send({
      method: 'GET',
      path: '/rea/api/status',
      headers: { host: 'evil.example' },
    })
    expect(reply.status).toBe(403)
  })

  it('serves status and jobs on loopback', async () => {
    const status = await send({ method: 'GET', path: '/rea/api/status' })
    expect(status.status).toBe(200)
    const payload = JSON.parse(status.body) as { data: { contractVersion: number } }
    expect(payload.data.contractVersion).toBe(6)

    const jobs = await send({ method: 'GET', path: '/rea/api/jobs' })
    expect(jobs.status).toBe(200)
  })

  it('lists roots and delegates folder picking to the Harness native seam', async () => {
    const roots = await send({ method: 'GET', path: '/rea/api/drives' })
    expect(roots.status).toBe(200)
    const payload = JSON.parse(roots.body) as {
      data: { drives: Array<{ name: string; path: string; kind: string }>; desktop: unknown }
    }
    expect(Array.isArray(payload.data.drives)).toBe(true)
    expect(payload.data.drives.every(drive => drive.kind === 'drive')).toBe(true)

    const pick = await send({
      method: 'POST',
      path: '/rea/api/folder/pick',
      headers: json(),
      body: '{}',
    })
    expect(pick.status).toBe(200)
    expect(JSON.parse(pick.body) as { data: { path: string } }).toMatchObject({
      data: { path: 'D:\\samples' },
    })
  })

  it('returns 405 for a wrong method and 404 for an unknown route', async () => {
    expect((await send({ method: 'DELETE', path: '/rea/api/status' })).status).toBe(405)
    expect((await send({ method: 'GET', path: '/rea/api/nope' })).status).toBe(404)
  })

  it('rejects a non-JSON content type', async () => {
    const reply = await send({
      method: 'POST',
      path: '/rea/api/jobs',
      headers: { 'content-type': 'text/plain' },
      body: '{}',
    })
    expect(reply.status).toBe(400)
  })

  it('delivers a 413 for an oversized body instead of resetting the socket', async () => {
    const body = JSON.stringify({ kind: 'doctor', pad: 'x'.repeat(1_100_000) })
    const reply = await send({
      method: 'POST',
      path: '/rea/api/jobs',
      headers: { ...json(), 'content-length': String(Buffer.byteLength(body)) },
      body,
    })
    expect(reply.status).toBe(413)
    expect(JSON.parse(reply.body) as { error: { code: string } }).toMatchObject({
      error: { code: 'PAYLOAD_TOO_LARGE' },
    })
  })
})
