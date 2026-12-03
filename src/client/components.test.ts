import { describe, expect, it, vi } from 'vitest'

import type { ModelCatalogView } from '../shared/contract.js'
import {
  bytesToBase64,
  cachePercent,
  composeAnalysisMessage,
  conversationRecords,
  formatBytes,
  formatTokens,
  groupByWorkspace,
  hasFileDrag,
  collapseEmptyConversations,
  isFinalState,
  mentionToken,
  mentionTokenForPath,
  newConversationWorkspace,
  readStoredModel,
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

describe('composeAnalysisMessage', () => {
  it('fills every slot from the analysis controls', () => {
    const message = composeAnalysisMessage(
      { kind: 'function', target: 'D:\\samples\\app.exe', selector: 'main' },
      {
        template: 'Analyze {target} / {kind} / {selector} / {provider}',
        kind: 'Function dossier',
        provider: 'default',
        noSelector: 'none',
      },
    )
    expect(message).toBe('Analyze D:\\samples\\app.exe / Function dossier / main / default')
  })

  it('falls back when the operation has no selector or provider', () => {
    const message = composeAnalysisMessage(
      { kind: 'analyze', target: 'D:\\samples\\app.exe' },
      {
        template: 'Analyze {target} / {kind} / {selector} / {provider}',
        kind: 'Overview',
        provider: 'default',
        noSelector: 'none',
      },
    )
    expect(message).toBe('Analyze D:\\samples\\app.exe / Overview / none / default')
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

describe('newConversationWorkspace', () => {
  it('uses the clicked workspace group, including ungrouped', () => {
    expect(newConversationWorkspace('D:\\tools', 'D:\\current', 'D:\\a\\b.exe')).toBe('D:\\tools')
    expect(newConversationWorkspace('未分组', 'D:\\current', 'D:\\a\\b.exe')).toBe('未分组')
  })

  it('keeps the current folder, then follows the target', () => {
    expect(newConversationWorkspace(undefined, 'D:\\current', 'D:\\a\\b.exe')).toBe('D:\\current')
    expect(newConversationWorkspace(undefined, '未分组', 'D:\\a\\b.exe')).toBe('D:\\a')
    expect(newConversationWorkspace(undefined, '', '')).toBe('未分组')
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

describe('drop helpers', () => {
  it('quotes paths with spaces and leaves simple paths bare', () => {
    expect(mentionTokenForPath('D:\\samples\\micro.exe')).toBe('@D:\\samples\\micro.exe')
    expect(mentionTokenForPath('C:\\Program Files\\a.exe')).toBe('@"C:\\Program Files\\a.exe"')
  })

  it('encodes binary bytes as base64 and formats sizes', () => {
    expect(bytesToBase64(Uint8Array.of(77, 90))).toBe('TVo=')
    expect(formatBytes(12)).toBe('12 B')
    expect(formatBytes(1024 * 1024)).toBe('1 MB')
  })

  it('accepts only file drags', () => {
    expect(hasFileDrag({ dataTransfer: { types: ['Files'] } })).toBe(true)
    expect(hasFileDrag({ dataTransfer: { types: ['text/plain'] } })).toBe(false)
    expect(hasFileDrag({ dataTransfer: null })).toBe(false)
  })
})

describe('conversationRecords', () => {
  it('keeps messages and tool calls in chronological order', () => {
    const records = conversationRecords([
      { id: 'u1', role: 'user', text: 'read the binary', at: 1 },
      {
        id: 'a1',
        role: 'assistant',
        text: 'done',
        at: 2,
        trace: [
          { callId: 'c1', name: 'read_file', arguments: '{"path":"a.exe"}', result: 'MZ', ok: true },
        ],
      },
    ])

    expect(records.map(record => record.kind)).toEqual(['user', 'assistant', 'tool'])
    expect(records[2]?.input).toContain('a.exe')
    expect(records[2]?.output).toBe('MZ')
  })

  it('flattens whitespace and bounds the list summary', () => {
    const records = conversationRecords([
      { id: 'u1', role: 'user', text: `first\n\nsecond ${'x'.repeat(140)}`, at: 1 },
    ])

    expect(records[0]?.summary.startsWith('first second xxx')).toBe(true)
    expect(records[0]?.summary.length).toBeLessThanOrEqual(93)
  })
})

describe('collapseEmptyConversations', () => {
  it('keeps only the active untouched draft', () => {
    const items = [
      { id: 'a', title: '新对话', workspace: 'D:\\samples', workspaceName: 'samples', updatedAt: 3, turnCount: 0, pinned: false, archived: false },
      { id: 'b', title: '新对话', workspace: '未分组', workspaceName: '未分组', updatedAt: 2, turnCount: 0, pinned: false, archived: false },
      { id: 'c', title: 'real chat', workspace: 'D:\\samples', workspaceName: 'samples', updatedAt: 1, turnCount: 2, pinned: false, archived: false },
    ]
    expect(collapseEmptyConversations(items, 'b').map(item => item.id)).toEqual(['b', 'c'])
  })

  it('keeps the newest draft when another conversation is active', () => {
    const items = [
      { id: 'a', title: '新对话', workspace: 'D:\\samples', workspaceName: 'samples', updatedAt: 1, turnCount: 0, pinned: false, archived: false },
      { id: 'b', title: '新对话', workspace: '未分组', workspaceName: '未分组', updatedAt: 5, turnCount: 0, pinned: false, archived: false },
      { id: 'c', title: 'real chat', workspace: 'D:\\samples', workspaceName: 'samples', updatedAt: 2, turnCount: 2, pinned: false, archived: false },
    ]
    expect(collapseEmptyConversations(items, 'c').map(item => item.id)).toEqual(['b', 'c'])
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

describe('readStoredModel', () => {
  const catalog: ModelCatalogView = {
    current: null,
    providers: [{
      id: 'deepseek-official',
      name: 'DeepSeek',
      models: [{
        id: 'deepseek-v4-pro',
        name: 'DeepSeek-V4-Pro',
        reasoning: {
          efforts: [{ id: 'off', name: 'off' }, { id: 'high', name: 'high' }],
          defaultEffort: 'off',
        },
      }],
    }],
  }

  it('promotes a saved route without an effort to a visible thinking level', () => {
    const storage = { getItem: vi.fn(() => JSON.stringify({ provider: 'deepseek-official', model: 'deepseek-v4-pro' })) }
    vi.stubGlobal('localStorage', storage)
    expect(readStoredModel(catalog)).toEqual({
      provider: 'deepseek-official',
      model: 'deepseek-v4-pro',
      reasoningEffort: 'high',
    })
    vi.unstubAllGlobals()
  })

  it('drops an effort the selected model does not advertise', () => {
    const storage = {
      getItem: vi.fn(() => JSON.stringify({
        provider: 'deepseek-official',
        model: 'deepseek-v4-pro',
        reasoningEffort: 'max',
      })),
    }
    vi.stubGlobal('localStorage', storage)
    expect(readStoredModel(catalog)).toMatchObject({ reasoningEffort: 'high' })
    vi.unstubAllGlobals()
  })
})
