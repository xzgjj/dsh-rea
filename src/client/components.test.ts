import { describe, expect, it } from 'vitest'

import {
  groupByWorkspace,
  isFinalState,
  mentionToken,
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
