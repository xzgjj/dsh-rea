/**
 * View-rule tests for the v8.1 conversation rail and subagent manager. These
 * functions are the only place where "which page owns a control" is decided.
 */

import { describe, expect, it } from 'vitest'

import type { SubagentView } from '../shared/contract.js'
import { showsComposer, sortSubagents } from './subagents.js'

const base: Omit<SubagentView, 'id' | 'name' | 'status' | 'depth'> = {
  hasChildren: false,
}

describe('showsComposer', () => {
  it('keeps the composer on the conversation page only', () => {
    expect(showsComposer('chat')).toBe(true)
    expect(showsComposer('trajectory')).toBe(false)
    expect(showsComposer('stats')).toBe(false)
  })
})

describe('sortSubagents', () => {
  it('puts running children first, then diagnostics, then finished', () => {
    const rows = sortSubagents([
      { ...base, id: 'done', name: 'done', status: 'inactive', depth: 1 },
      { ...base, id: 'diag', name: 'diag', status: 'diagnostic', depth: 1 },
      { ...base, id: 'live', name: 'live', status: 'running', depth: 2 },
    ])
    expect(rows.map(row => row.id)).toEqual(['live', 'diag', 'done'])
  })

  it('orders one status by depth and then name without mutating input', () => {
    const input: SubagentView[] = [
      { ...base, id: 'b', name: 'beta', status: 'running', depth: 2 },
      { ...base, id: 'a', name: 'alpha', status: 'running', depth: 2 },
      { ...base, id: 'root', name: 'root', status: 'running', depth: 1 },
    ]
    const rows = sortSubagents(input)
    expect(rows.map(row => row.id)).toEqual(['root', 'a', 'b'])
    expect(input.map(row => row.id)).toEqual(['b', 'a', 'root'])
  })
})
