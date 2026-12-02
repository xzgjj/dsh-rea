/**
 * Contract tests for the subagent projection: no Harness objects escape, no
 * diagnostics get invented, and interrupt stays a user-scoped child action.
 */

import { describe, expect, it, vi } from 'vitest'

import { ReaError } from '../shared/contract.js'
import {
  asSubagentService,
  interruptSubagent,
  listSubagents,
  type SubagentDescendantLike,
  type SubagentServiceLike,
} from './subagents.js'

function serviceOf(
  rows: SubagentDescendantLike[],
  interrupt: SubagentServiceLike['interrupt'] = vi.fn(),
): SubagentServiceLike {
  return {
    listDescendants: vi.fn(async () => rows),
    interrupt,
  }
}

describe('listSubagents', () => {
  it('maps live and dormant children with their path and depth', async () => {
    const view = await listSubagents(
      serviceOf([
        {
          kind: 'child',
          id: 's-1',
          description: '读 Qt 目录',
          path: 'qt-reader',
          depth: 1,
          activity: 'running',
          hasChildren: false,
        },
        {
          kind: 'child',
          id: 's-2',
          path: 'reviewer/checker',
          depth: 2,
          activity: 'inactive',
          hasChildren: false,
        },
      ]),
      'c-1',
    )

    expect(view.supported).toBe(true)
    expect(view.subagents).toEqual([
      {
        id: 's-1',
        name: 'qt-reader',
        description: '读 Qt 目录',
        status: 'running',
        depth: 1,
        hasChildren: false,
      },
      {
        id: 's-2',
        name: 'reviewer/checker',
        status: 'inactive',
        depth: 2,
        hasChildren: false,
      },
    ])
    expect(view.maxDepth).toBe(1)
    expect(view.maxParallel).toBe(3)
  })

  it('keeps diagnostic rows visible and normalizes unknown reasons', async () => {
    const view = await listSubagents(
      serviceOf([
        { kind: 'diagnostic', id: 's-bad', depth: 1, reason: 'corrupt' },
        { kind: 'diagnostic', id: 's-weird', depth: 2, reason: 'mystery' },
      ]),
      'c-1',
    )

    expect(view.subagents.map(row => [row.name, row.status, row.reason])).toEqual([
      ['s-bad', 'diagnostic', 'corrupt'],
      ['s-weird', 'diagnostic', 'unavailable'],
    ])
  })

  it('reports unsupported without fabricating an empty success', async () => {
    const view = await listSubagents(undefined, 'c-1')
    expect(view.supported).toBe(false)
    expect(view.subagents).toEqual([])
    expect(view.reason).toContain('not mounted')
  })

  it('returns no rows for a blank conversation', async () => {
    const service = serviceOf([])
    const view = await listSubagents(service, '  ')
    expect(view.subagents).toEqual([])
    expect(service.listDescendants).not.toHaveBeenCalled()
  })

  it('maps a service failure to PROVIDER_ERROR', async () => {
    const service: SubagentServiceLike = {
      listDescendants: async () => {
        throw new Error('catalog offline')
      },
      interrupt: vi.fn(),
    }
    await expect(listSubagents(service, 'c-1')).rejects.toMatchObject({
      code: 'PROVIDER_ERROR',
    })
    await expect(listSubagents(service, 'c-1')).rejects.toBeInstanceOf(ReaError)
  })
})

describe('interruptSubagent', () => {
  it('interrupts exactly the requested child as a user', () => {
    const interrupt = vi.fn()
    interruptSubagent(serviceOf([], interrupt), ' s-1 ')
    expect(interrupt).toHaveBeenCalledWith('s-1', { kind: 'user' })
  })

  it('rejects blank ids and a missing service through the unified exit', () => {
    expect(() => interruptSubagent(serviceOf([]), ' ')).toThrowError(/required/)
    expect(() => interruptSubagent(undefined, 's-1')).toThrowError(/not mounted/)
  })

  it('wraps service errors as PROVIDER_ERROR', () => {
    const service = serviceOf([], () => {
      throw new Error('unauthorized')
    })
    expect(() => interruptSubagent(service, 's-1')).toThrowError(/unauthorized/)
    try {
      interruptSubagent(service, 's-1')
    } catch (error) {
      expect((error as ReaError).code).toBe('PROVIDER_ERROR')
    }
  })
})

describe('asSubagentService', () => {
  it('accepts the two methods and rejects partial objects', () => {
    expect(asSubagentService(serviceOf([]))).toBeDefined()
    expect(asSubagentService({ listDescendants: () => [] })).toBeUndefined()
    expect(asSubagentService(null)).toBeUndefined()
  })
})
