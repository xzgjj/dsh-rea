import { describe, expect, it } from 'vitest'

import type { JobView, StatusSnapshot } from '../shared/contract.js'
import {
  addWorkspace,
  ApiError,
  cancelChatTurn,
  cancelJob,
  getStatus,
  isFinished,
  listDrives,
  pickFolder,
  readJob,
  restartServer,
  startJob,
  waitForJob,
  type FetchLike,
} from './api.js'

const status: StatusSnapshot = {
  ok: true,
  contractVersion: 1,
  adapters: { reaAdapterVersion: 1, supportedReaMajors: [7] },
  runtime: {
    nodePath: 'D:/n/node.exe',
    nodeVersion: 'v22.23.5',
    nodeCompatible: true,
    reaScript: 'D:/rea/rea.mjs',
    reaInstalled: true,
    reaSupported: true,
    ghidraPath: 'D:/ghidra',
    ghidraPresent: true,
    javaPath: 'D:/jdk',
    javaPresent: true,
  },
  mcp: { serverName: 'rea', connected: true, toolCount: 5 },
  jobs: { running: 0, limit: 2 },
}

function fakeFetch(handler: (path: string, init?: { method?: string; body?: string }) => unknown): FetchLike {
  return async (path, init) => {
    const result = handler(path, init)
    return {
      ok: true,
      status: 200,
      json: async () => result,
    }
  }
}

describe('client api', () => {
  it('unwraps ok envelopes', async () => {
    const fetchImpl = fakeFetch(() => ({ ok: true, data: status }))
    await expect(getStatus(fetchImpl)).resolves.toEqual(status)
  })

  it('throws ApiError with the host code', async () => {
    const fetchImpl = fakeFetch(() => ({ ok: false, error: { code: 'TARGET_NOT_FOUND', message: 'missing' } }))
    await expect(getStatus(fetchImpl)).rejects.toMatchObject({ code: 'TARGET_NOT_FOUND', message: 'missing' })
  })

  it('posts job requests and reads/cancels jobs', async () => {
    const job: JobView = { id: 'j1', kind: 'analyze', state: 'running', createdAt: 1 }
    const paths: string[] = []
    const methods: string[] = []
    const fetchImpl = fakeFetch((path, init) => {
      paths.push(path)
      methods.push(init?.method ?? 'GET')
      return { ok: true, data: job }
    })
    await expect(startJob(fetchImpl, { kind: 'analyze', target: 'D:/a.exe' })).resolves.toEqual(job)
    await expect(readJob(fetchImpl, 'j1')).resolves.toEqual(job)
    await expect(cancelJob(fetchImpl, 'j1')).resolves.toEqual(job)
    expect(paths).toEqual(['/rea/api/jobs', '/rea/api/jobs/j1', '/rea/api/jobs/j1'])
    expect(methods).toEqual(['POST', 'GET', 'DELETE'])
  })

  it('reports restart envelopes', async () => {
    const fetchImpl = fakeFetch(() => ({ ok: true, data: { restarted: true } }))
    await expect(restartServer(fetchImpl)).resolves.toEqual({ restarted: true })
  })

  it('calls workspace, folder and drive endpoints', async () => {
    const paths: string[] = []
    const bodies: Array<string | undefined> = []
    const fetchImpl = fakeFetch((path, init) => {
      paths.push(path)
      bodies.push(init?.body)
      if (path === '/rea/api/drives') {
        return { ok: true, data: { drives: [{ name: 'C:', path: 'C:\\', kind: 'drive' }], desktop: null } }
      }
      if (path === '/rea/api/folder/pick') return { ok: true, data: { path: 'D:\\picked' } }
      return { ok: true, data: { conversationId: 'c-1', workspaces: [], turns: [], conversations: [] } }
    })

    await expect(listDrives(fetchImpl)).resolves.toMatchObject({ drives: [{ name: 'C:' }] })
    await expect(pickFolder(fetchImpl, 'D:\\samples')).resolves.toEqual({ path: 'D:\\picked' })
    await expect(addWorkspace(fetchImpl, 'D:\\empty')).resolves.toMatchObject({ conversationId: 'c-1' })
    expect(paths).toEqual(['/rea/api/drives', '/rea/api/folder/pick', '/rea/api/chat/workspace'])
    expect(bodies[1]).toBe(JSON.stringify({ defaultPath: 'D:\\samples' }))
    expect(bodies[2]).toBe(JSON.stringify({ path: 'D:\\empty' }))
  })

  it('detects finished job states', () => {
    expect(isFinished({ id: 'a', kind: 'doctor', state: 'running', createdAt: 1 })).toBe(false)
    expect(isFinished({ id: 'a', kind: 'doctor', state: 'canceled', createdAt: 1 })).toBe(true)
  })

  it('asks the Host to cancel an agent turn without closing the stream', async () => {
    const paths: string[] = []
    const bodies: string[] = []
    const fetchImpl = fakeFetch((path, init) => {
      paths.push(path)
      bodies.push(init?.body ?? '')
      return { ok: true, data: { canceled: true } }
    })
    await expect(cancelChatTurn(fetchImpl, 'c-1')).resolves.toEqual({ canceled: true })
    expect(paths).toEqual(['/rea/api/chat/cancel'])
    expect(JSON.parse(bodies[0] ?? '{}')).toEqual({ conversationId: 'c-1' })
  })

  it('polls until a job finishes', async () => {
    let calls = 0
    const fetchImpl = fakeFetch(() => {
      calls += 1
      const state = calls >= 2 ? 'succeeded' : 'running'
      return { ok: true, data: { id: 'j1', kind: 'doctor', state, createdAt: 1 } }
    })
    const job = await waitForJob(fetchImpl, 'j1', { intervalMs: 1 })
    expect(job.state).toBe('succeeded')
    expect(calls).toBe(2)
  })

  it('rejects when the poll signal aborts', async () => {
    const controller = new AbortController()
    controller.abort()
    const fetchImpl = fakeFetch(() => ({ ok: true, data: { id: 'j1', kind: 'doctor', state: 'running', createdAt: 1 } }))
    await expect(
      waitForJob(fetchImpl, 'j1', { intervalMs: 1, signal: controller.signal }),
    ).rejects.toBeInstanceOf(ApiError)
  })
})
