import { describe, expect, it } from 'vitest'

import type { StoredTurn } from '../shared/contract.js'
import { buildTrajectory, roundPreview, withLiveRound } from './trajectory.js'

/** Build one durable turn with only the fields a test cares about. */
function turn(role: 'user' | 'assistant', text: string, at: number, extra: Partial<StoredTurn> = {}): StoredTurn {
  return { id: `${role}-${String(at)}`, role, text, at, ...extra }
}

describe('trajectory model', () => {
  it('groups a user message and its answer into one round', () => {
    const view = buildTrajectory([
      turn('user', '看授权校验', 100),
      turn('assistant', '在 sub_401000', 200, {
        stats: { turns: 1, steps: 2, inputTokens: 10, outputTokens: 5, cacheReadTokens: 0, durationMs: 5000, tokensPerSecond: 2, contextPercent: 4, toolCalls: 1 },
        trace: [{ callId: 'c1', name: 'analyze', arguments: '{}', result: 'ok', ok: true }],
        context: [{ id: 'system', label: '系统提示' }],
      }),
      turn('user', '从哪里被调用', 300),
      turn('assistant', '三个调用点', 400),
    ])
    expect(view.turns).toBe(2)
    expect(view.rounds[0]?.durationMs).toBe(5000)
    expect(view.rounds[0]?.tools).toHaveLength(1)
    expect(view.rounds[0]?.context).toHaveLength(1)
    expect(view.rounds[1]?.assistant).toBe('三个调用点')
    expect(view.calls).toBe(1)
    expect(view.steps).toBe(2)
  })

  it('starts a round for an answer without a stored question', () => {
    const view = buildTrajectory([turn('assistant', '独立回答', 10)])
    expect(view.turns).toBe(1)
    expect(view.rounds[0]?.user).toBe('')
    expect(view.rounds[0]?.assistant).toBe('独立回答')
  })

  it('sums known durations and gives untimed rounds a visible width', () => {
    const view = buildTrajectory([
      turn('user', 'a', 1),
      turn('assistant', 'a', 2, {
        stats: { turns: 1, steps: 1, inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, durationMs: 4000, tokensPerSecond: 1, contextPercent: null, toolCalls: 0 },
      }),
      turn('user', 'b', 3),
      turn('assistant', 'b', 4),
    ])
    expect(view.durationMs).toBe(4000)
    expect(view.rounds[0]?.widthPct).toBeCloseTo((4000 / 8000) * 100)
    expect(view.rounds[1]?.widthPct).toBeGreaterThanOrEqual(2)
  })

  it('keeps a round visible when no timing was recorded at all', () => {
    const view = buildTrajectory([turn('user', 'a', 1), turn('assistant', 'b', 2)])
    expect(view.rounds[0]?.widthPct).toBe(100)
    expect(view.durationMs).toBe(0)
  })

  it('measures a single round and previews long answers', () => {
    const view = buildTrajectory([turn('user', 'q', 1), turn('assistant', '答'.repeat(120), 2)])
    const round = view.rounds[0]
    expect(round).toBeDefined()
    if (round === undefined) return
    expect(round.widthPct).toBe(100)
    expect(roundPreview(round, { running: '运行中…', empty: '（没有回复）' }, 20).length).toBe(21)
    expect(roundPreview({ ...round, assistant: null, live: true }, { running: '运行中…', empty: '（没有回复）' }, 20)).toBe('运行中…')
  })

  it('appends the in-flight round and ignores an empty one', () => {
    const base = buildTrajectory([turn('user', 'a', 1), turn('assistant', 'done', 2)])
    const live = withLiveRound(base, {
      user: '追问',
      at: 10,
      text: '正在回答',
      durationMs: 3000,
      tools: [{ callId: 'c9', name: 'analyze', arguments: '{}' }],
      context: [{ id: 'system', label: '系统提示' }],
      steps: 3,
    })
    expect(live.turns).toBe(2)
    expect(live.rounds[1]).toMatchObject({ live: true, user: '追问', assistant: '正在回答' })
    expect(live.calls).toBe(1)
    expect(live.steps).toBe(3)
    expect(live.durationMs).toBe(3000)
    expect(live.rounds[0]?.widthPct).toBeGreaterThan(0)
    expect(base.rounds[0]?.widthPct).not.toBe(live.rounds[0]?.widthPct)
    expect(base.rounds[0]?.widthPct).toBe(100)

    const pending = withLiveRound(base, {
      user: '追问',
      at: 10,
      text: '',
      durationMs: null,
      tools: [],
      context: [],
      steps: 0,
    })
    expect(pending.turns).toBe(2)
    expect(pending.rounds[1]).toMatchObject({ live: true, user: '追问', assistant: null })

    const unchanged = withLiveRound(base, {
      user: '',
      at: 10,
      text: '',
      durationMs: null,
      tools: [],
      context: [],
      steps: 0,
    })
    expect(unchanged).toBe(base)

    const carried = withLiveRound(base, {
      user: '追问',
      at: 10,
      text: '正在回答',
      durationMs: null,
      tools: [],
      context: [],
      activity: [{ id: 'thinking-1-1', kind: 'thinking', label: '思考', text: '先看导入表', at: 10, state: 'running' }],
      steps: 0,
    })
    expect(carried.rounds[1]?.activity).toEqual([
      expect.objectContaining({ kind: 'thinking', text: '先看导入表' }),
    ])

    const stored = buildTrajectory([
      turn('user', 'q', 1),
      turn('assistant', 'a', 2, {
        activity: [{ id: 'tool-c1', kind: 'tool', label: '运行命令', text: 'npm test', at: 2, state: 'done' }],
      }),
    ])
    expect(stored.rounds[0]?.activity[0]).toMatchObject({ label: '运行命令', text: 'npm test' })
  })
})
