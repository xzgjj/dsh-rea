import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { ConversationStore, MAX_TURNS } from './history.js'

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
  it('starts empty when no state file exists', async () => {
    const store = new ConversationStore(makeDir())
    await expect(store.read()).resolves.toEqual({ turns: [], updatedAt: 0 })
  })

  it('round-trips turns through a fresh instance', async () => {
    const dir = makeDir()
    const first = new ConversationStore(dir)
    const stored = await first.append([
      { role: 'user', text: 'hello' },
      { role: 'assistant', text: 'hi', model: 'm1' },
    ])

    expect(stored).toHaveLength(2)
    expect(stored[0]?.id).toMatch(/^t-/)
    expect(stored[1]).toMatchObject({ role: 'assistant', text: 'hi', model: 'm1' })

    const second = new ConversationStore(dir)
    const view = await second.read()
    expect(view.turns.map(turn => turn.text)).toEqual(['hello', 'hi'])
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

  it('clears the transcript and persists the empty state', async () => {
    const dir = makeDir()
    const store = new ConversationStore(dir)
    await store.append([{ role: 'user', text: 'gone' }])
    await store.clear()

    expect((await store.read()).turns).toEqual([])
    const reloaded = new ConversationStore(dir)
    expect((await reloaded.read()).turns).toEqual([])
  })

  it('ignores a corrupt state file and recovers on the next write', async () => {
    const dir = makeDir()
    writeFileSync(join(dir, 'state.json'), '{not json', 'utf8')
    const store = new ConversationStore(dir)

    expect((await store.read()).turns).toEqual([])
    await store.append([{ role: 'user', text: 'fresh' }])

    const parsed = JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8')) as {
      turns: Array<{ text: string }>
    }
    expect(parsed.turns.map(turn => turn.text)).toEqual(['fresh'])
  })

  it('drops rows that do not look like turns', async () => {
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
