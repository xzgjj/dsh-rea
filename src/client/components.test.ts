import { describe, expect, it } from 'vitest'

import {
  cachePercent,
  formatTokens,
  groupByWorkspace,
  isFinalState,
  mentionToken,
  replyText,
  workspaceFromTarget,
} from './components.js'

describe('isFinalState', () => {
  it('recognizes terminal job states', () => {
    expect(isFinalState('running')).toBe(false)
    expect(isFinalState('succeeded')).toBe(true)
    expect(isFinalState('failed')).toBe(true)
    expect(isFinalState('canceled')).toBe(true)
  })
})

describe('mentionToken', () => {
  it('returns the trailing @ query', () => {
    expect(mentionToken('look at @ls')).toBe('ls')
    expect(mentionToken('@')).toBe('')
  })

  it('ignores @ inside words and earlier lines', () => {
    expect(mentionToken('mail@example.com')).toBeNull()
    expect(mentionToken('@ls.exe and then')).toBeNull()
    expect(mentionToken('plain text')).toBeNull()
  })
})

describe('workspaceFromTarget', () => {
  it('files a target under its folder', () => {
    expect(workspaceFromTarget('D:\\samples\\app.exe')).toBe('D:\\samples')
  })

  it('falls back to the ungrouped bucket', () => {
    expect(workspaceFromTarget('  ')).toBe('未分组')
  })
})

describe('run strip helpers', () => {
  it('formats token counts', () => {
    expect(formatTokens(999)).toBe('999')
    expect(formatTokens(12_300)).toBe('12.3k')
    expect(formatTokens(12_200_000)).toBe('12.2M')
  })

  it('computes cache share of the whole prompt', () => {
    expect(
      cachePercent({
        turns: 1,
        steps: 1,
        toolCalls: 0,
        inputTokens: 100,
        outputTokens: 1,
        cacheReadTokens: 99,
        contextPercent: null,
        durationMs: 1,
        tokensPerSecond: 1,
      }),
    ).toBe(50)
    expect(
      cachePercent({
        turns: 1,
        steps: 1,
        toolCalls: 0,
        inputTokens: 1,
        outputTokens: 1,
        cacheReadTokens: 99,
        contextPercent: null,
        durationMs: 1,
        tokensPerSecond: 1,
      }),
    ).toBe(99)
    expect(
      cachePercent({
        turns: 1,
        steps: 1,
        toolCalls: 0,
        inputTokens: 0,
        outputTokens: 1,
        cacheReadTokens: 0,
        contextPercent: null,
        durationMs: 1,
        tokensPerSecond: 1,
      }),
    ).toBe(0)
  })
})

describe('replyText', () => {
  it('removes literal Markdown markers from the plain transcript', () => {
    expect(replyText('## 结论\n**版本** = `0.2.2`\n- [来源](https://example.com)')).toBe(
      '结论\n版本 = 0.2.2\n- 来源（https://example.com）',
    )
  })
})

describe('groupByWorkspace', () => {
  it('groups conversations and keeps the newest order', () => {
    const groups = groupByWorkspace([
      { id: 'a', title: 'a', workspace: 'D:\\samples', workspaceName: 'samples', updatedAt: 2, turnCount: 2, pinned: false, archived: false },
      { id: 'b', title: 'b', workspace: 'D:\\tools', workspaceName: 'tools', updatedAt: 1, turnCount: 1, pinned: false, archived: false },
      { id: 'c', title: 'c', workspace: 'D:\\samples', workspaceName: 'samples', updatedAt: 3, turnCount: 4, pinned: false, archived: false },
    ])
    expect(groups.map(group => group.workspace)).toEqual(['D:\\samples', 'D:\\tools'])
    expect(groups[0]?.items.map(item => item.id)).toEqual(['a', 'c'])
    expect(groups[0]?.name).toBe('samples')
  })

  it('keeps explicit workspaces that have no conversation yet', () => {
    const groups = groupByWorkspace([
      { id: 'a', title: 'a', workspace: 'D:\\samples', workspaceName: 'samples', updatedAt: 2, turnCount: 2, pinned: false, archived: false },
    ], ['D:\\empty', 'D:\\samples'])
    expect(groups.map(group => group.workspace)).toEqual(['D:\\empty', 'D:\\samples'])
    expect(groups[0]?.items).toEqual([])
  })
})
