import { describe, expect, it } from 'vitest'

import { isFinalState } from './components.js'

describe('isFinalState', () => {
  it('recognizes terminal job states', () => {
    expect(isFinalState('running')).toBe(false)
    expect(isFinalState('succeeded')).toBe(true)
    expect(isFinalState('failed')).toBe(true)
    expect(isFinalState('canceled')).toBe(true)
  })
})
