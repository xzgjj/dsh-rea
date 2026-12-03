import { describe, expect, it, vi } from 'vitest'

import { ERROR_CODES, ReaError, type CatalogView, type RuntimeInfo } from '../shared/contract.js'
import { handleApi, type RouteDeps } from './routes.js'
import { TurnFailureError } from './agent.js'
import { questionChannelFor } from './question-channel.js'

const runtime: RuntimeInfo = {
  nodePath: 'D:/n/node.exe',
  nodeVersion: 'v22.23.5',
  nodeCompatible: true,
  reaScript: 'D:/rea/scripts/rea.mjs',
  reaInstalled: true,
  reaVersion: '7.0.0',
  reaSupported: true,
  ghidraPath: 'D:/ghidra',
  ghidraPresent: true,
  ghidraVersion: '12.2',
  javaPath: 'D:/jdk',
  javaPresent: true,
  javaVersion: '25.0.5.1',
}

const catalog: CatalogView = {
  generatedFor: 'test',
  families: [],
  capabilities: { formats: [], providers: [] },
}

function historyView() {
  return {
    conversationId: 'c-1',
    title: '新对话',
    workspace: '未分组',
    workspaceName: '未分组',
    workspaces: [],
    turns: [],
    updatedAt: 0,
    pinned: false,
    archived: false,
    conversations: [],
  }
}


function deps(overrides: Partial<RouteDeps> = {}): RouteDeps {
  return {
    runtime: async () => runtime,
    mcp: async () => ({ serverName: 'rea', connected: true, toolCount: 3 }),
    jobs: {
      start: vi.fn(request => ({
        id: 'job-1',
        kind: request.kind,
        state: 'running' as const,
        createdAt: 1,
      })),
      get: vi.fn(async () => undefined),
      cancel: vi.fn(async () => ({
        id: 'job-1',
        kind: 'doctor' as const,
        state: 'canceled' as const,
        createdAt: 1,
      })),
      list: vi.fn(async () => []),
      runningCount: 1,
    },
    restart: vi.fn(async () => {}),
    catalog: () => catalog,
    models: vi.fn(async () => ({
      current: { provider: 'p', model: 'm' },
      providers: [{ id: 'p', name: 'P', models: [{ id: 'm', name: 'M' }] }],
    })),
    targetInfo: async path => ({ path, exists: true, isDirectory: false, sizeBytes: 10, kind: 'binary' }),
    chat: vi.fn(async () => ({ reply: 'ok', ops: [] })),
    chatStream: vi.fn(async (_request, hooks) => {
      hooks.onDelta('ok')
      return { reply: 'ok', ops: [] }
    }),
    cancelChat: vi.fn(() => true),
    subagents: vi.fn(async () => ({
      supported: true,
      subagents: [],
      maxDepth: 1,
      maxParallel: 3,
    })),
    cancelSubagent: vi.fn(() => true),
    history: {
      read: vi.fn(async () => historyView()),
      create: vi.fn(async () => historyView()),
      addWorkspace: vi.fn(async () => historyView()),
      append: vi.fn(async () => ({
        conversationId: 'c-1',
        turns: [],
        conversation: {
          id: 'c-1',
          title: '新对话',
          workspace: '未分组',
          workspaceName: '未分组',
          updatedAt: 0,
          turnCount: 0,
          pinned: false,
          archived: false,
        },
      })),
      clear: vi.fn(async () => historyView()),
      update: vi.fn(async () => historyView()),
      remove: vi.fn(async () => historyView()),
      renameWorkspace: vi.fn(async () => historyView()),
      removeWorkspace: vi.fn(async () => historyView()),
      search: vi.fn(async () => []),
    },
    listDir: vi.fn(async (dir: string) => ({ dir, parent: null, entries: [], truncated: false })),
    listDrives: vi.fn(async () => ({ drives: [], desktop: null })),
    pickFolder: vi.fn(async () => null),
    importFile: vi.fn(async () => ({ path: 'D:\\imports\\a.exe', name: 'a.exe', bytes: 12 })),
    maxJobs: 2,
    ...overrides,
  }
}

describe('handleApi', () => {
  it('serves the status snapshot', async () => {
    const response = await handleApi({ method: 'GET', url: '/rea/api/status' }, deps())
    expect(response.status).toBe(200)
    const body = response.body as {
      ok: boolean
      data: {
        ok: boolean
        contractVersion: number
        adapters: { reaAdapterVersion: number; supportedReaMajors: number[] }
        jobs: { running: number; limit: number }
      }
    }
    expect(body.ok).toBe(true)
    expect(body.data.ok).toBe(true)
    expect(body.data.contractVersion).toBe(8)
    expect(body.data.adapters).toEqual({ reaAdapterVersion: 1, supportedReaMajors: [7] })
    expect(body.data.jobs).toEqual({ running: 1, limit: 2 })
  })

  it('lists picker roots and returns a native folder selection', async () => {
    const d = deps({
      listDrives: vi.fn(async () => ({
        drives: [{ name: 'C:', path: 'C:\\', kind: 'drive' as const }],
        desktop: { name: '桌面', path: 'C:\\Users\\me\\Desktop', kind: 'desktop' as const },
      })),
      pickFolder: vi.fn(async (defaultPath?: string) => (defaultPath === undefined ? null : `D:\\picked`)),
    })
    const roots = await handleApi({ method: 'GET', url: '/rea/api/drives' }, d)
    expect(roots.status).toBe(200)
    expect((roots.body as { data: { drives: unknown[] } }).data.drives).toHaveLength(1)

    const canceled = await handleApi({ method: 'POST', url: '/rea/api/folder/pick', body: {} }, d)
    expect(canceled.status).toBe(200)
    expect(canceled.body).toEqual({ ok: true, data: { path: null } })

    const picked = await handleApi(
      { method: 'POST', url: '/rea/api/folder/pick', body: { defaultPath: 'D:\\samples' } },
      d,
    )
    expect(picked.body).toEqual({ ok: true, data: { path: 'D:\\picked' } })
    expect(d.pickFolder).toHaveBeenCalledWith('D:\\samples')

    const imported = await handleApi(
      { method: 'POST', url: '/rea/api/files/import', body: { name: 'micro.exe', data: 'AA==' } },
      d,
    )
    expect(imported.body).toEqual({ ok: true, data: { path: 'D:\\imports\\a.exe', name: 'a.exe', bytes: 12 } })
    expect(d.importFile).toHaveBeenCalledWith('micro.exe', 'AA==')

    const wrongMethod = await handleApi({ method: 'GET', url: '/rea/api/files/import' }, d)
    expect((wrongMethod.body as { error?: { code: string } }).error?.code).toBe(ERROR_CODES.METHOD_NOT_ALLOWED)
  })

  it('manages conversation metadata, workspaces and search', async () => {
    const d = deps()
    const patched = await handleApi(
      {
        method: 'PATCH',
        url: '/rea/api/chat/conversation',
        body: { id: 'c-1', title: '固定', pinned: true, archived: false },
      },
      d,
    )
    expect(patched.status).toBe(200)
    expect(d.history.update).toHaveBeenCalledWith('c-1', {
      title: '固定',
      pinned: true,
      archived: false,
    })

    const missingId = await handleApi(
      { method: 'PATCH', url: '/rea/api/chat/conversation', body: { title: 'x' } },
      d,
    )
    expect(missingId.status).toBe(400)

    const mistyped = await handleApi(
      { method: 'PATCH', url: '/rea/api/chat/conversation', body: { id: 'c-1', pinned: 'yes' } },
      d,
    )
    expect(mistyped.status).toBe(400)
    expect((mistyped.body as { error?: { code?: string } }).error?.code).toBe('INVALID_REQUEST')
    expect(d.history.update).toHaveBeenCalledTimes(1)

    const removed = await handleApi({ method: 'DELETE', url: '/rea/api/chat/conversation?id=c-1' }, d)
    expect(removed.status).toBe(200)
    expect(d.history.remove).toHaveBeenCalledWith('c-1')

    const added = await handleApi(
      { method: 'POST', url: '/rea/api/chat/workspace', body: { path: 'D:\\empty' } },
      d,
    )
    expect(added.status).toBe(200)
    expect(d.history.addWorkspace).toHaveBeenCalledWith('D:\\empty')

    const renamed = await handleApi(
      { method: 'PATCH', url: '/rea/api/chat/workspace', body: { path: 'D:\\samples', name: '样本' } },
      d,
    )
    expect(renamed.status).toBe(200)
    expect(d.history.renameWorkspace).toHaveBeenCalledWith('D:\\samples', '样本')

    const dropped = await handleApi(
      { method: 'DELETE', url: '/rea/api/chat/workspace?path=D%3A%5Csamples' },
      d,
    )
    expect(dropped.status).toBe(200)
    expect(d.history.removeWorkspace).toHaveBeenCalledWith('D:\\samples')

    const hits = await handleApi({ method: 'GET', url: '/rea/api/chat/search?q=needle' }, d)
    expect(hits.status).toBe(200)
    expect(d.history.search).toHaveBeenCalledWith('needle')
  })


  it('returns 404 for unknown routes and 405 for a wrong method', async () => {
    const missing = await handleApi({ method: 'GET', url: '/rea/api/nope' }, deps())
    expect(missing.status).toBe(404)
    expect((missing.body as { error: { code: string } }).error.code).toBe(ERROR_CODES.NOT_FOUND)

    const wrong = await handleApi({ method: 'DELETE', url: '/rea/api/status' }, deps())
    expect(wrong.status).toBe(405)
    expect((wrong.body as { error: { code: string } }).error.code).toBe(ERROR_CODES.METHOD_NOT_ALLOWED)
  })

  it('lists jobs', async () => {
    const response = await handleApi({ method: 'GET', url: '/rea/api/jobs' }, deps())
    expect(response.status).toBe(200)
    expect((response.body as { data: unknown[] }).data).toEqual([])
  })

  it('rejects an unknown job kind', async () => {
    const response = await handleApi(
      { method: 'POST', url: '/rea/api/jobs', body: { kind: 'nope' } },
      deps(),
    )
    expect(response.status).toBe(400)
    expect((response.body as { error: { code: string } }).error.code).toBe(ERROR_CODES.INVALID_REQUEST)
  })

  it('rejects a missing target', async () => {
    const response = await handleApi(
      { method: 'POST', url: '/rea/api/jobs', body: { kind: 'analyze' } },
      deps(),
    )
    expect(response.status).toBe(400)
    expect((response.body as { error: { code: string } }).error.code).toBe(ERROR_CODES.INVALID_TARGET)
  })

  it('rejects a target that does not exist', async () => {
    const response = await handleApi(
      { method: 'POST', url: '/rea/api/jobs', body: { kind: 'analyze', target: 'D:/missing.exe' } },
      deps({ targetInfo: async path => ({ path, exists: false, kind: 'unknown' }) }),
    )
    expect(response.status).toBe(404)
    expect((response.body as { error: { code: string } }).error.code).toBe(ERROR_CODES.TARGET_NOT_FOUND)
  })

  it('rejects a directory target', async () => {
    const response = await handleApi(
      { method: 'POST', url: '/rea/api/jobs', body: { kind: 'analyze', target: 'D:/some/dir' } },
      deps({
        targetInfo: async path => ({
          path,
          exists: true,
          isDirectory: true,
          kind: 'unknown',
        }),
      }),
    )
    expect(response.status).toBe(400)
    expect((response.body as { error: { code: string } }).error.code).toBe(ERROR_CODES.TARGET_NOT_FILE)
  })

  it('rejects a selector that could be read as a flag', async () => {
    const response = await handleApi(
      {
        method: 'POST',
        url: '/rea/api/jobs',
        body: { kind: 'decompile', target: 'D:/a.exe', selector: '--format' },
      },
      deps(),
    )
    expect(response.status).toBe(400)
    expect((response.body as { error: { code: string } }).error.code).toBe(ERROR_CODES.INVALID_REQUEST)
  })

  it('rejects an unsupported runtime before accepting a job', async () => {
    const incompatible = await handleApi(
      { method: 'POST', url: '/rea/api/jobs', body: { kind: 'analyze', target: 'D:/a.exe' } },
      deps({ runtime: async () => ({ ...runtime, nodeCompatible: false }) }),
    )
    expect(incompatible.status).toBe(503)
    expect((incompatible.body as { error: { code: string } }).error.code).toBe(
      ERROR_CODES.NODE_INCOMPATIBLE,
    )

    const missingRea = await handleApi(
      { method: 'POST', url: '/rea/api/jobs', body: { kind: 'analyze', target: 'D:/a.exe' } },
      deps({ runtime: async () => ({ ...runtime, reaInstalled: false }) }),
    )
    expect(missingRea.status).toBe(503)
  })

  it('returns ENGINE_MISSING when Ghidra is explicitly requested but absent', async () => {
    const response = await handleApi(
      {
        method: 'POST',
        url: '/rea/api/jobs',
        body: { kind: 'decompile', target: 'D:/a.exe', selector: 'main', provider: 'ghidra' },
      },
      deps({ runtime: async () => ({ ...runtime, ghidraPresent: false }) }),
    )
    expect(response.status).toBe(503)
    expect((response.body as { error: { code: string } }).error.code).toBe(ERROR_CODES.ENGINE_MISSING)
  })

  it('starts a job for a valid request', async () => {
    const routeDeps = deps()
    const response = await handleApi(
      {
        method: 'POST',
        url: '/rea/api/jobs',
        body: { kind: 'decompile', target: 'D:/a.exe', selector: 'main' },
      },
      routeDeps,
    )
    expect(response.status).toBe(202)
    expect(routeDeps.jobs.start).toHaveBeenCalledWith({
      kind: 'decompile',
      target: 'D:/a.exe',
      selector: 'main',
    })
  })

  it('looks up and cancels jobs', async () => {
    const missing = await handleApi({ method: 'GET', url: '/rea/api/jobs/job-1' }, deps())
    expect(missing.status).toBe(404)

    const canceled = await handleApi({ method: 'DELETE', url: '/rea/api/jobs/job-1' }, deps())
    expect(canceled.status).toBe(200)
    expect((canceled.body as { data: { state: string } }).data.state).toBe('canceled')
  })

  it('restarts the MCP connection', async () => {
    const routeDeps = deps()
    const response = await handleApi({ method: 'POST', url: '/rea/api/restart' }, routeDeps)
    expect(routeDeps.restart).toHaveBeenCalledTimes(1)
    expect(response.status).toBe(200)
  })

  it('maps an unexpected error to INTERNAL', async () => {
    const response = await handleApi(
      { method: 'GET', url: '/rea/api/status' },
      deps({
        runtime: async () => {
          throw new Error('boom')
        },
      }),
    )
    expect(response.status).toBe(500)
    expect((response.body as { error: { code: string } }).error.code).toBe(ERROR_CODES.INTERNAL)
  })

  it('maps a typed ReaError status', async () => {
    const response = await handleApi(
      { method: 'POST', url: '/rea/api/restart' },
      deps({
        restart: async () => {
          throw new ReaError(ERROR_CODES.JOB_LIMIT, 'busy')
        },
      }),
    )
    expect(response.status).toBe(429)
  })

  it('persists a chat turn and returns the stored rows', async () => {
    const routeDeps = deps()
    const response = await handleApi(
      { method: 'POST', url: '/rea/api/chat', body: { message: 'hi' } },
      routeDeps,
    )
    expect(response.status).toBe(200)
    expect((response.body as { data: { reply: string } }).data.reply).toBe('ok')
    expect(routeDeps.history.append).toHaveBeenCalledWith(
      [
        { role: 'user', text: 'hi' },
        { role: 'assistant', text: 'ok' },
      ],
      undefined,
    )
    expect((response.body as { data: { turns?: unknown } }).data.turns).toEqual([])
    // ALGO-09: the replay and the workspace/stats lookup share one read.
    expect(routeDeps.history.read).toHaveBeenCalledTimes(1)
  })

  it('does not persist annotate turns', async () => {
    const routeDeps = deps({
      chat: vi.fn(async request => ({ reply: `note:${request.mode}`, ops: [] })),
    })
    const response = await handleApi(
      { method: 'POST', url: '/rea/api/chat', body: { message: 'x', mode: 'annotate' } },
      routeDeps,
    )
    expect((response.body as { data: { reply: string } }).data.reply).toBe('note:annotate')
    expect(routeDeps.history.append).not.toHaveBeenCalled()
  })

  it('streams chat deltas and the final answer as SSE frames', async () => {
    const routeDeps = deps({
      chatStream: vi.fn(async (_request, hooks) => {
        hooks.onDelta('Hi ')
        hooks.onDelta('there')
        hooks.onEvent?.({ type: 'step', turn: 1, step: 1, phase: 'start' })
        return { reply: 'Hi there', ops: [], turns: [] }
      }),
    })
    const response = await handleApi(
      { method: 'POST', url: '/rea/api/chat/stream', body: { message: 'hello' } },
      routeDeps,
    )
    expect(response.status).toBe(200)
    expect(response.sse).toBeDefined()

    const frames: string[] = []
    for await (const frame of response.sse as AsyncIterable<string>) frames.push(frame)
    const joined = frames.join('')
    expect(joined).toContain('event: delta')
    expect(joined).toContain('{"text":"Hi "}')
    expect(joined).toContain('{"text":"there"}')
    expect(joined).toContain('event: done')
    expect(joined).toContain('"reply":"Hi there"')
    expect(joined).toContain('event: run')
    expect(joined).toContain('"step":1')
    expect(joined).toContain('"phase":"start"')
    expect(routeDeps.history.append).toHaveBeenCalledTimes(1)
    expect(routeDeps.history.read).toHaveBeenCalledTimes(1)
  })

  it('persists the partial answer of a failed streamed turn', async () => {
    const routeDeps = deps({
      chatStream: vi.fn(async (_request, hooks) => {
        hooks.onDelta('半截')
        throw new TurnFailureError(
          ERROR_CODES.CANCELED,
          'the turn was canceled',
          {
            reply: '半截',
            trace: [],
            activity: [],
            context: [],
            state: 'interrupted',
            reason: 'aborted',
          },
        )
      }),
    })
    const response = await handleApi(
      { method: 'POST', url: '/rea/api/chat/stream', body: { message: 'hello', conversationId: 'c-9' } },
      routeDeps,
    )
    const frames: string[] = []
    for await (const frame of response.sse as AsyncIterable<string>) frames.push(frame)
    expect(frames.join('')).toContain('event: error')
    expect(routeDeps.history.append).toHaveBeenCalledTimes(1)
    expect(routeDeps.history.append).toHaveBeenCalledWith(
      [
        { role: 'user', text: 'hello' },
        expect.objectContaining({ role: 'assistant', text: '半截', state: 'interrupted', reason: 'aborted' }),
      ],
      'c-9',
    )
  })

  it('keeps the user message even when no answer text arrived', async () => {
    const routeDeps = deps({
      chatStream: vi.fn(async () => {
        throw new TurnFailureError(ERROR_CODES.TIMEOUT, 'no turn boundary', {
          reply: '',
          trace: [],
          activity: [],
          context: [],
          state: 'error',
          reason: 'timeout',
        })
      }),
    })
    const response = await handleApi(
      { method: 'POST', url: '/rea/api/chat/stream', body: { message: 'hello' } },
      routeDeps,
    )
    for await (const _frame of response.sse as AsyncIterable<string>) {
      // drain
    }
    expect(routeDeps.history.append).toHaveBeenCalledWith([{ role: 'user', text: 'hello' }], undefined)
  })

  it('validates and forwards a capability profile', async () => {
    const routeDeps = deps()
    const bad = await handleApi(
      { method: 'POST', url: '/rea/api/chat/stream', body: { message: 'x', profile: 'root' } },
      routeDeps,
    )
    expect(bad.status).toBe(400)
    expect(routeDeps.chatStream).not.toHaveBeenCalled()

    const streamed = await handleApi(
      { method: 'POST', url: '/rea/api/chat/stream', body: { message: 'x', profile: 'safe-chat' } },
      routeDeps,
    )
    for await (const _frame of streamed.sse as AsyncIterable<string>) {
      // drain so the lazy turn actually starts
    }
    expect(routeDeps.chatStream).toHaveBeenCalledWith(
      expect.objectContaining({ profile: 'safe-chat' }),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    )
  })

  it('validates the replay budget and rejects a non-object', async () => {
    const stage = deps()
    const bad = await handleApi(
      { method: 'POST', url: '/rea/api/chat', body: { message: 'x', replay: 'big' } },
      stage,
    )
    expect(bad.status).toBe(400)
    const badTurn = await handleApi(
      { method: 'POST', url: '/rea/api/chat', body: { message: 'x', replay: { turns: 'many' } } },
      stage,
    )
    expect(badTurn.status).toBe(400)

    await handleApi(
      { method: 'POST', url: '/rea/api/chat', body: { message: 'x', replay: { turns: 3, chars: 200 } } },
      stage,
    )
    expect(stage.chatStream).toHaveBeenCalledWith(
      expect.objectContaining({ replay: { turns: 3, chars: 200 } }),
      expect.objectContaining({ priorTurns: expect.any(Array) }),
    )
  })

  it('turns a mid-stream failure into an error frame', async () => {
    const routeDeps = deps({
      chatStream: vi.fn(async () => {
        throw new ReaError(ERROR_CODES.MODEL_ERROR, 'provider down')
      }),
    })
    const response = await handleApi(
      { method: 'POST', url: '/rea/api/chat/stream', body: { message: 'hello' } },
      routeDeps,
    )
    const frames: string[] = []
    for await (const frame of response.sse as AsyncIterable<string>) frames.push(frame)
    const joined = frames.join('')
    expect(joined).toContain('event: error')
    expect(joined).toContain(ERROR_CODES.MODEL_ERROR)
    expect(joined).not.toContain('event: done')
  })

  it('cancels an in-flight chat turn by conversation id', async () => {
    const routeDeps = deps()
    const response = await handleApi(
      { method: 'POST', url: '/rea/api/chat/cancel', body: { conversationId: 'c-1' } },
      routeDeps,
    )
    expect(response.status).toBe(200)
    expect(routeDeps.cancelChat).toHaveBeenCalledWith('c-1')
  })

  it('lists subagents and stops one child turn', async () => {
    const routeDeps = deps()
    const list = await handleApi({ method: 'GET', url: '/rea/api/subagents?conversationId=c-1' }, routeDeps)
    expect(list.status).toBe(200)
    expect(routeDeps.subagents).toHaveBeenCalledWith('c-1')
    const cancel = await handleApi(
      { method: 'POST', url: '/rea/api/subagents/cancel', body: { id: 's-1' } },
      routeDeps,
    )
    expect(cancel.status).toBe(200)
    expect(routeDeps.cancelSubagent).toHaveBeenCalledWith('s-1')
    const invalid = await handleApi(
      { method: 'POST', url: '/rea/api/subagents/cancel', body: {} },
      routeDeps,
    )
    expect(invalid.status).toBe(400)
    expect((invalid.body as { error: { code: string } }).error.code).toBe(ERROR_CODES.INVALID_REQUEST)
  })

  it('serves, creates and clears durable conversations', async () => {
    const routeDeps = deps()
    ;(routeDeps.history.read as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      conversationId: 'c-1',
      title: 'earlier',
      workspace: 'D:\\samples',
      turns: [{ id: 't-1', role: 'user', text: 'earlier', at: 5 }],
      updatedAt: 5,
      conversations: [{ id: 'c-1', title: 'earlier', workspace: 'D:\\samples', updatedAt: 5, turnCount: 1 }],
    })

    const read = await handleApi({ method: 'GET', url: '/rea/api/chat/history' }, routeDeps)
    expect((read.body as { data: { turns: unknown[] } }).data.turns).toHaveLength(1)

    const created = await handleApi(
      { method: 'POST', url: '/rea/api/chat/history', body: { workspace: 'D:\\samples' } },
      routeDeps,
    )
    expect(created.status).toBe(200)
    expect(routeDeps.history.create).toHaveBeenCalledWith('D:\\samples')

    const cleared = await handleApi({ method: 'DELETE', url: '/rea/api/chat/history' }, routeDeps)
    expect(cleared.status).toBe(200)
    expect(routeDeps.history.clear).toHaveBeenCalledTimes(1)

    const bad = await handleApi({ method: 'PUT', url: '/rea/api/chat/history' }, routeDeps)
    expect(bad.status).toBe(405)
  })

  it('lists model routes and passes a per-turn model override', async () => {
    const routeDeps = deps()
    const read = await handleApi({ method: 'GET', url: '/rea/api/models' }, routeDeps)
    expect(read.status).toBe(200)
    const payload = (read.body as { data: { providers: Array<{ id: string }> } }).data
    expect(payload.providers[0]?.id).toBe('p')

    await handleApi(
      {
        method: 'POST',
        url: '/rea/api/chat',
        body: { message: 'hello', model: { provider: 'p', model: 'm' }, conversationId: 'c-9' },
      },
      routeDeps,
    )
    expect(routeDeps.chatStream).toHaveBeenCalledWith(
      expect.objectContaining({
        model: { provider: 'p', model: 'm' },
        conversationId: 'c-9',
      }),
      expect.objectContaining({ priorTurns: expect.any(Array) }),
    )
  })

  it('lists a directory and rejects an empty dir parameter', async () => {
    const routeDeps = deps()
    const listed = await handleApi({ method: 'GET', url: '/rea/api/tree?dir=C:%5CWindows' }, routeDeps)
    expect(routeDeps.listDir).toHaveBeenCalledWith('C:\\Windows')
    expect(listed.status).toBe(200)

    const missing = await handleApi({ method: 'GET', url: '/rea/api/tree' }, deps())
    expect(missing.status).toBe(400)
    expect((missing.body as { error: { code: string } }).error.code).toBe(ERROR_CODES.INVALID_REQUEST)
  })

  it('serves pending questions and accepts one answer over HTTP', async () => {
    const conversationId = 'route-questions-1'
    const channel = questionChannelFor(conversationId)
    const pending = channel.ask({
      questions: [{ id: 'pkg', question: 'Which package manager?', options: [{ label: 'pnpm (Recommended)' }, { label: 'npm' }] }],
    })

    const listed = await handleApi(
      { method: 'GET', url: `/rea/api/questions?conversation=${conversationId}` },
      deps(),
    )
    expect(listed.status).toBe(200)
    const frames = (listed.body as { data: { pending: Array<{ rpcId: string }> } }).data.pending
    expect(frames).toHaveLength(1)

    const answered = await handleApi(
      {
        method: 'POST',
        url: '/rea/api/questions/respond',
        body: {
          conversationId,
          rpcId: frames[0]?.rpcId,
          answer: { answers: [{ id: 'pkg', selected: ['pnpm (Recommended)'] }] },
        },
      },
      deps(),
    )
    expect(answered.status).toBe(200)
    expect((answered.body as { data: { accepted: boolean } }).data.accepted).toBe(true)
    await expect(pending).resolves.toMatchObject({ answers: [{ id: 'pkg' }] })
  })

  it('rejects a malformed question response and an empty conversation id', async () => {
    const conversationId = 'route-questions-2'
    const channel = questionChannelFor(conversationId)
    const pending = channel.ask({ questions: [{ id: 'only', question: 'yes?' }] })
    channel.cancelAll()
    await expect(pending).rejects.toMatchObject({ code: 'ASK_ABORTED' })

    const badBody = await handleApi(
      { method: 'POST', url: '/rea/api/questions/respond', body: { conversationId, rpcId: 'x', answer: {} } },
      deps(),
    )
    expect(badBody.status).toBe(400)
    expect((badBody.body as { error: { code: string } }).error.code).toBe(ERROR_CODES.INVALID_REQUEST)

    const noConversation = await handleApi({ method: 'GET', url: '/rea/api/questions' }, deps())
    expect(noConversation.status).toBe(400)

    const wrongMethod = await handleApi({ method: 'PUT', url: '/rea/api/questions' }, deps())
    expect(wrongMethod.status).toBe(405)
  })
})

