import { describe, expect, it } from 'vitest'

import {
  ERROR_CODES,
  ReaError,
  formatDuration,
  isJobKind,
  isTerminal,
  truncateText,
} from './contract.js'

describe('truncateText', () => {
  it('keeps short text untouched', () => {
    expect(truncateText('hello', 10)).toEqual({ text: 'hello', truncated: false })
  })

  it('cuts at the budget and flags truncation', () => {
    expect(truncateText('abcdef', 3)).toEqual({ text: 'abc', truncated: true })
  })

  it('never splits a surrogate pair', () => {
    // U+1F600 is a surrogate pair; budget 1 would split it.
    const result = truncateText('😀', 1)
    expect(result.text).toBe('')
    expect(result.truncated).toBe(true)
  })
})

describe('formatDuration', () => {
  it('formats milliseconds, seconds and minutes', () => {
    expect(formatDuration(820)).toBe('820 ms')
    expect(formatDuration(1400)).toBe('1.4 s')
    expect(formatDuration(125_000)).toBe('2 min 5 s')
  })

  it('renders non-finite and negative values as a dash', () => {
    expect(formatDuration(Number.NaN)).toBe('—')
    expect(formatDuration(-1)).toBe('—')
  })
})

describe('job helpers', () => {
  it('recognizes known kinds only', () => {
    expect(isJobKind('decompile')).toBe(true)
    expect(isJobKind('nope')).toBe(false)
    expect(isJobKind(42)).toBe(false)
  })

  it('treats only final states as terminal', () => {
    expect(isTerminal('succeeded')).toBe(true)
    expect(isTerminal('failed')).toBe(true)
    expect(isTerminal('canceled')).toBe(true)
    expect(isTerminal('running')).toBe(false)
  })
})

describe('ReaError', () => {
  it('serializes code, message and details', () => {
    const error = new ReaError(ERROR_CODES.TARGET_NOT_FOUND, 'missing', { path: 'C:\\x' })
    expect(error).toBeInstanceOf(Error)
    expect(error.name).toBe('ReaError')
    expect(error.toPayload()).toEqual({
      code: 'TARGET_NOT_FOUND',
      message: 'missing',
      details: { path: 'C:\\x' },
    })
  })

  it('omits details when absent', () => {
    expect(new ReaError(ERROR_CODES.INTERNAL, 'boom').toPayload()).toEqual({
      code: 'INTERNAL',
      message: 'boom',
    })
  })
})
