import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { ConversationStore, MAX_TURNS, UNGROUPED } from './history.js'

const dirs: string[] = []

function makeDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-rea-history-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  while (dirs.length > 0) {
    const dir = dirs.pop() as string
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('ConversationStore', () => {
  it('starts with one empty conversation', async () => {
    const view = await new ConversationStore(makeDir()).read()
    expect(view.turns).toEqual([])
    expect(view.title).toBe('新对话')
    expect(view.workspace).toBe(UNGROUPED)
    expect(view.conversations).toHaveLength(1)
    expect(view.conversations[0]?.id).toBe(view.conversationId)
  })

  it('round-trips turns through a fresh instance', async () => {
    const dir = makeDir()
    const first = new ConversationStore(dir)
    const result = await first.append([
      { role: 'user', text: 'hello' },
      { role: 'assistant', text: 'hi', model: 'm1' },
    ])

    expect(result.turns).toHaveLength(2)
    expect(result.turns[0]?.id).toMatch(/^t-/)
    expect(result.turns[1]).toMatchObject({ role: 'assistant', text: 'hi', model: 'm1' })

    const second = new ConversationStore(dir)
    const view = await second.read(result.conversationId)
    expect(view.turns.map(turn => turn.text)).toEqual(['hello', 'hi'])
    expect(view.title).toBe('hello')
    expect(view.updatedAt).toBeGreaterThan(0)
  })

  it('keeps only the newest MAX_TURNS turns', async () => {
    const store = new ConversationStore(makeDir())
    const inputs = Array.from({ length: MAX_TURNS + 5 }, (_, index) => ({
      role: 'user' as const,
      text: `t${index}`,
    }))
    await store.append(inputs)
    const view = await store.read()
    expect(view.turns).toHaveLength(MAX_TURNS)
    expect(view.turns[0]?.text).toBe('t5')
    expect(view.turns.at(-1)?.text).toBe(`t${MAX_TURNS + 4}`)
  })

  it('clears the current transcript and persists the empty state', async () => {
    const dir = makeDir()
    const store = new ConversationStore(dir)
    const result = await store.append([{ role: 'user', text: 'gone' }])
    await store.clear(result.conversationId)

    expect((await store.read(result.conversationId)).turns).toEqual([])
    const reloaded = new ConversationStore(dir)
    expect((await reloaded.read(result.conversationId)).turns).toEqual([])
  })

  it('reuses one untouched draft instead of stacking empty new chats', async () => {
    const store = new ConversationStore(makeDir())
    const initial = await store.read()
    const first = await store.create('D:\\samples')
    expect(first.conversationId).toBe(initial.conversationId)
    const again = await store.create('D:\\tools')
    expect(again.conversationId).toBe(initial.conversationId)
    expect(again.conversations).toHaveLength(1)
    expect(again.workspace).toBe('D:\\tools')

    await store.append([{ role: 'user', text: 'used' }], again.conversationId)
    const fresh = await store.create('D:\\tools')
    expect(fresh.conversationId).not.toBe(initial.conversationId)
    expect(fresh.conversations).toHaveLength(2)
  })

  it('groups conversations by workspace and switches between them', async () => {
    const store = new ConversationStore(makeDir())
    const first = await store.create('D:\\samples')
    await store.append([{ role: 'user', text: 'first' }], first.conversationId)
    const second = await store.create('D:\\tools')
    await store.append([{ role: 'user', text: 'second' }], second.conversationId)

    const view = await store.read(first.conversationId)
    expect(view.conversationId).toBe(first.conversationId)
    expect(view.turns.map(turn => turn.text)).toEqual(['first'])
    expect(view.conversations.map(item => item.workspace).sort()).toEqual([
      'D:\\samples',
      'D:\\tools',
    ])
    expect(view.conversations.find(item => item.id === second.conversationId)?.title).toBe('second')
  })

  it('shows a workspace by its folder name and renames it', async () => {
    const store = new ConversationStore(makeDir())
    const first = await store.create('D:\\samples')
    await store.append([{ role: 'user', text: 'first' }], first.conversationId)
    const view = await store.renameWorkspace('D:\\samples', '样本目录')
    const sample = view.conversations.find(item => item.workspace === 'D:\\samples')
    expect(sample?.workspaceName).toBe('样本目录')
  })

  it('pins a conversation to the front and archives it on request', async () => {
    const store = new ConversationStore(makeDir())
    const first = await store.create('D:\\samples')
    await store.append([{ role: 'user', text: 'first' }], first.conversationId)
    const second = await store.create('D:\\tools')
    await store.append([{ role: 'user', text: 'second' }], second.conversationId)

    const pinned = await store.update(first.conversationId, { pinned: true, title: '固定' })
    expect(pinned.title).toBe('固定')
    expect(pinned.conversations[0]?.id).toBe(first.conversationId)

    const archived = await store.update(second.conversationId, { archived: true })
    expect(archived.conversations.find(item => item.id === second.conversationId)?.archived).toBe(true)
  })

  it('removes a conversation and falls back to a neighbour', async () => {
    const store = new ConversationStore(makeDir())
    const first = await store.create('D:\\samples')
    await store.append([{ role: 'user', text: 'first' }], first.conversationId)
    const second = await store.create('D:\\tools')
    await store.append([{ role: 'user', text: 'second' }], second.conversationId)

    const view = await store.remove(second.conversationId)
    expect(view.conversations.map(item => item.id)).not.toContain(second.conversationId)
    expect(view.conversationId).toBe(view.conversations[0]?.id)
  })

  it('removes a workspace and its conversations without touching the folder', async () => {
    const store = new ConversationStore(makeDir())
    const first = await store.create('D:\\samples')
    await store.append([{ role: 'user', text: 'first' }], first.conversationId)
    const view = await store.removeWorkspace('D:\\samples')
    expect(view.conversations.some(item => item.workspace === 'D:\\samples')).toBe(false)
  })

  it('adds a workspace without creating a conversation and survives reload', async () => {
    const dir = makeDir()
    const store = new ConversationStore(dir)
    const view = await store.addWorkspace('D:\\empty\\')
    expect(view.workspaces).toContain('D:\\empty')
    expect(view.conversations).toHaveLength(1)

    const reloaded = new ConversationStore(dir)
    expect((await reloaded.read()).workspaces).toContain('D:\\empty')
    expect((await reloaded.read()).conversations).toHaveLength(1)
  })

  it('keeps agent stats and tool trace on the assistant turn', async () => {
    const dir = makeDir()
    const store = new ConversationStore(dir)
    const result = await store.append([
      { role: 'user', text: 'trace it' },
      {
        role: 'assistant',
        text: 'done',
        stats: {
          turns: 1,
          steps: 2,
          toolCalls: 1,
          inputTokens: 10,
          outputTokens: 5,
          cacheReadTokens: 8,
          contextPercent: 12,
          durationMs: 100,
          tokensPerSecond: 50,
        },
        trace: [{ callId: 'c1', name: 'strings', arguments: '{}', result: 'ok', ok: true }],
        activity: [
          { id: 'context', kind: 'context', label: '上下文注入', text: 'system', at: 1, state: 'done' },
          { id: 'tool-c1', kind: 'tool', label: 'strings', text: 'ok', at: 2, state: 'done' },
        ],
      },
    ])
    expect(result.turns[1]?.stats?.steps).toBe(2)
    const reloaded = new ConversationStore(dir)
    expect((await reloaded.read(result.conversationId)).turns[1]?.trace?.[0]?.name).toBe('strings')
    expect((await reloaded.read(result.conversationId)).turns[1]?.activity?.[1]?.kind).toBe('tool')
  })

  it('keeps a drive root intact when adding a workspace', async () => {
    const store = new ConversationStore(makeDir())
    const view = await store.addWorkspace('D:\\')
    expect(view.workspaces).toContain('D:\\')
  })

  it('searches titles and turn text across conversations', async () => {
    const store = new ConversationStore(makeDir())
    const first = await store.create('D:\\samples')
    await store.append([{ role: 'user', text: 'needle here' }], first.conversationId)
    const hits = await store.search('needle')
    expect(hits.length).toBeGreaterThan(0)
    expect(hits[0]?.conversationId).toBe(first.conversationId)
    expect(await store.search('   ')).toEqual([])
  })


  it('files an ungrouped conversation under the first planned target folder', async () => {
    const store = new ConversationStore(makeDir())
    const result = await store.append([
      { role: 'user', text: 'look at it' },
      { role: 'assistant', text: 'ok', ops: [{ kind: 'analyze', target: 'D:\\samples\\app.exe' }] },
    ])
    expect(result.conversation.workspace).toBe('D:\\samples')
  })

  it('ignores a corrupt state file and recovers on the next write', async () => {
    const dir = makeDir()
    writeFileSync(join(dir, 'state.json'), '{not json', 'utf8')
    const store = new ConversationStore(dir)

    expect((await store.read()).turns).toEqual([])
    const backup = readdirSync(dir).find(name => name.startsWith('state.json.corrupt-'))
    expect(backup).toBeDefined()
    expect(readFileSync(join(dir, backup as string), 'utf8')).toBe('{not json')

    await store.append([{ role: 'user', text: 'fresh' }])

    const parsed = JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8')) as {
      conversations: Array<{ turns: Array<{ text: string }> }>
    }
    expect(parsed.conversations[0]?.turns.map(turn => turn.text)).toEqual(['fresh'])
  })

  it('migrates a v1 transcript into one conversation', async () => {
    const dir = makeDir()
    writeFileSync(
      join(dir, 'state.json'),
      JSON.stringify({
        version: 1,
        updatedAt: 1,
        turns: [
          { id: 't-1', role: 'user', text: 'keep', at: 1 },
          { id: 't-2', role: 'system', text: 'drop', at: 1 },
          { text: 'drop too' },
        ],
      }),
      'utf8',
    )

    const view = await new ConversationStore(dir).read()
    expect(view.turns.map(turn => turn.text)).toEqual(['keep'])
    expect(view.title).toBe('历史对话')
  })

  it('drops malformed turns and clamps workspaces in a v2 file', async () => {
    const dir = makeDir()
    writeFileSync(
      join(dir, 'state.json'),
      JSON.stringify({
        version: 2,
        activeId: 'c-1',
        conversations: [
          {
            id: 'c-1',
            title: 't',
            workspace: `D:\\${'x'.repeat(400)}`,
            createdAt: 1,
            updatedAt: 1,
            turns: [
              { id: 't-1', role: 'user', text: 'keep', at: 1 },
              { id: 't-2', role: 'system', text: 'drop', at: 1 },
            ],
          },
        ],
      }),
      'utf8',
    )

    const view = await new ConversationStore(dir).read()
    expect(view.turns.map(turn => turn.text)).toEqual(['keep'])
    expect(view.workspace.length).toBe(260)
  })

  it('serialises concurrent appends without losing rows', async () => {
    const store = new ConversationStore(makeDir())
    await Promise.all([
      store.append([{ role: 'user', text: 'a' }]),
      store.append([{ role: 'user', text: 'b' }]),
      store.append([{ role: 'user', text: 'c' }]),
    ])

    const view = await store.read()
    expect(view.turns.map(turn => turn.text).sort()).toEqual(['a', 'b', 'c'])
  })
})
