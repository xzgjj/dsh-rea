import { describe, expect, it } from 'vitest'

import {
  ACTIVITY_LIMIT,
  THINKING_LIMIT,
  activityFromTrace,
  activityFromTurn,
  applyActivity,
  settleActivity,
  upgradeActivity,
  type ActivityItem,
} from './activity.js'

describe('inline activity projection', () => {
  it('lists one context row per injected item', () => {
    const first = applyActivity([], {
      type: 'context',
      items: [
        { id: 'system', label: '系统提示' },
        { id: 'workspace', label: '工作目录', detail: 'D:\\dsh' },
      ],
      at: 1,
    })
    expect(first.map(item => item.id)).toEqual(['context-system', 'context-workspace'])
    expect(first[1]?.text).toBe('工作目录 · D:\\dsh')
  })

  it('merges reasoning deltas into one bounded thinking row', () => {
    const a = applyActivity([], { type: 'thinking', turn: 1, step: 1, text: '先看', at: 1 })
    const b = applyActivity(a, { type: 'thinking', turn: 1, step: 1, text: '调用链', at: 2 })
    expect(b).toHaveLength(1)
    expect(b[0]?.text).toBe('先看调用链')
    expect(b[0]?.state).toBe('running')

    const long = applyActivity([], { type: 'thinking', turn: 1, step: 1, text: 'x'.repeat(THINKING_LIMIT + 10), at: 1 })
    expect(long[0]?.text.length).toBe(THINKING_LIMIT + 1)
    expect(long[0]?.text.endsWith('…')).toBe(true)
  })

  it('merges a resumed thinking step without duplicating its row', () => {
    let items = applyActivity([], { type: 'thinking', turn: 1, step: 1, text: '先看', at: 1 })
    items = applyActivity(items, { type: 'tool', callId: 'c1', name: 'doctor', arguments: '{}', phase: 'call', at: 2 })
    items = applyActivity(items, { type: 'thinking', turn: 1, step: 1, text: '再看', at: 3 })
    expect(items.map(item => item.id)).toEqual(['thinking-1-1-0', 'tool-c1'])
    expect(items[0]?.text).toBe('先看再看')
  })

  it('updates the tool row created by its call', () => {
    const args = '{"selector":"main"}'
    const picked = applyActivity([], {
      type: 'tool',
      callId: 'c1',
      name: 'mcp__rea__decompile',
      phase: 'call',
      arguments: args,
      at: 1,
    })
    expect(picked[0]).toMatchObject({
      id: 'tool-c1',
      kind: 'tool',
      label: '反编译',
      text: 'main',
      detail: '{\n  "selector": "main"\n}',
      state: 'running',
    })

    const done = applyActivity(picked, {
      type: 'tool',
      callId: 'c1',
      name: 'mcp__rea__decompile',
      phase: 'result',
      result: 'ok',
      ok: true,
      at: 2,
    })
    expect(done).toHaveLength(1)
    expect(done[0]).toMatchObject({ state: 'done', text: 'main', output: 'ok' })
  })

  it('keeps the argument summary when a terminal call returns its startup banner', () => {
    const command = 'python -X utf8 -c "import pandas; print(pandas.__version__)"'
    const called = applyActivity([], {
      type: 'tool',
      callId: 'pty-1',
      name: 'terminal',
      phase: 'call',
      arguments: JSON.stringify({ command, description: 'Probe pandas' }),
      at: 1,
    })
    expect(called[0]).toMatchObject({ label: '运行命令', text: 'Probe pandas' })

    const done = applyActivity(called, {
      type: 'tool',
      callId: 'pty-1',
      name: 'terminal',
      phase: 'result',
      result: 'started terminal session pty-1 (main) [type: shell] (no startup output)',
      ok: true,
      at: 2,
    })
    const row = done[0]
    expect(row?.text).toBe('Probe pandas')
    expect(row?.detail).toContain('import pandas')
    expect(row?.text).not.toContain('started terminal session')
    expect(row?.output).toContain('started terminal session')
  })

  it('renders a web search as action plus query, never as the raw JSON payload', () => {
    const called = applyActivity([], {
      type: 'tool',
      callId: 'search-1',
      name: 'rea_web_search',
      phase: 'call',
      arguments: '{"query":"网络通信 加密"}',
      at: 1,
    })
    expect(called[0]).toMatchObject({ label: '联网搜索', text: '网络通信 加密' })
    const done = applyActivity(called, {
      type: 'tool',
      callId: 'search-1',
      name: 'rea_web_search',
      phase: 'result',
      result: '{"results":[{"title":"TLS"}]}',
      ok: true,
      at: 2,
    })
    expect(done[0]?.text).toBe('网络通信 加密')
  })

  it('marks a failed tool result and ignores progress frames', () => {
    const items: ActivityItem[] = []
    const called = applyActivity(items, {
      type: 'tool',
      callId: 'c1',
      name: 'strings',
      phase: 'call',
      arguments: 'x',
      at: 1,
    })
    const failed = applyActivity(called, {
      type: 'tool',
      callId: 'c1',
      name: 'strings',
      phase: 'result',
      result: 'boom',
      ok: false,
      at: 2,
    })
    expect(failed[0]?.state).toBe('failed')
    expect(applyActivity(failed, { type: 'step', turn: 1, step: 2, phase: 'start', at: 3 })).toBe(failed)
  })

  it('settles running rows when a turn closes, with or without a reason', () => {
    const items = applyActivity([], { type: 'thinking', turn: 1, step: 1, text: '想', at: 1 })
    const called = applyActivity(items, {
      type: 'tool',
      callId: 'c1',
      name: 'strings',
      phase: 'call',
      arguments: '{}',
      at: 2,
    })
    expect(called.map(item => item.state)).toEqual(['running', 'running'])

    const ended = applyActivity(called, { type: 'turn', turn: 1, phase: 'end', reason: 'interrupted', at: 3 })
    expect(ended.map(item => item.state)).toEqual(['done', 'done'])

    const started = applyActivity(ended, { type: 'turn', turn: 2, phase: 'start', at: 4 })
    expect(started).toBe(ended)
  })

  it('settles running rows and restores a persisted trace', () => {
    const items = applyActivity([], { type: 'thinking', turn: 1, step: 1, text: '想', at: 1 })
    expect(settleActivity(items)[0]?.state).toBe('done')

    const restored = activityFromTrace([
      { callId: 'a', name: 'analyze', arguments: '{}', result: 'ok', ok: true },
      { callId: 'b', name: 'decompile', arguments: '{}', ok: false },
    ])
    expect(restored.map(item => item.state)).toEqual(['done', 'failed'])

    const withContext = activityFromTurn(
      [
        { id: 'system', label: '系统提示' },
        { id: 'workspace', label: '工作目录', detail: 'D:\\dsh' },
      ],
      [{ callId: 'a', name: 'analyze', arguments: '{}', ok: true }],
    )
    expect(withContext.map(item => item.kind)).toEqual(['context', 'context', 'tool'])
    expect(withContext.map(item => item.text)).toEqual(['系统提示', '工作目录 · D:\\dsh', ''])
  })

  it('keeps a reasoning block per chunk index and stream order', () => {
    let items = applyActivity([], { type: 'thinking', turn: 1, step: 1, text: '先看导入', index: 0, at: 1 })
    items = applyActivity(items, { type: 'tool', callId: 'c1', name: 'terminal', arguments: '{"command":"dir"}', phase: 'call', at: 2 })
    items = applyActivity(items, { type: 'thinking', turn: 1, step: 1, text: '结果不完整', index: 1, at: 3 })
    expect(items.map(item => item.id)).toEqual(['thinking-1-1-0', 'tool-c1', 'thinking-1-1-1'])
    items = applyActivity(items, { type: 'thinking', turn: 1, step: 1, text: '，再查一次', index: 1, at: 4 })
    expect(items[2]?.text).toBe('结果不完整，再查一次')
  })

  it('re-presents legacy tool rows from the trace instead of raw JSON', () => {
    const legacy: ActivityItem[] = [
      { id: 'tool-c1', kind: 'tool', label: '工具', text: '{"query":"成都天气","results":[{"title":"预报"}]}', at: 1, state: 'done' },
      { id: 'tool-c2', kind: 'tool', label: '工具', text: 'started terminal session pty-3', at: 2, state: 'done' },
    ]
    const upgraded = upgradeActivity(legacy, [
      { callId: 'c1', name: 'rea_web_search', arguments: '{"query":"成都天气"}', result: '{"results":[]}', ok: true },
    ])
    expect(upgraded[0]).toMatchObject({ label: '联网搜索', text: '成都天气', name: 'rea_web_search' })
    expect(upgraded[0]?.text).not.toContain('results')
    expect(upgraded[1]).toMatchObject({ label: '工具调用', text: '终端会话已启动' })
  })

  it('never paints a legacy result payload as the summary', () => {
    const upgraded = upgradeActivity(
      [{ id: 'tool-x', kind: 'tool', label: '工具', text: '{"query":"成都天气","results":[{"title":"a"},{"title":"b"}]}', at: 1, state: 'done' }],
      [],
    )
    expect(upgraded[0]?.text).toBe('已返回 2 条结果')
  })


  it('bounds the row list to the newest entries', () => {
    let items: ActivityItem[] = []
    for (let index = 0; index < ACTIVITY_LIMIT + 5; index += 1) {
      items = applyActivity(items, {
        type: 'tool',
        callId: `c${String(index)}`,
        name: 'tool',
        phase: 'call',
        arguments: String(index),
        at: index,
      })
    }
    expect(items).toHaveLength(ACTIVITY_LIMIT)
    expect(items.at(-1)?.id).toBe(`tool-c${String(ACTIVITY_LIMIT + 4)}`)
  })
})
