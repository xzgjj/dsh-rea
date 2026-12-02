import { describe, expect, it } from 'vitest'

import { isNodeSupported, parseNodeVersion } from './node-version.js'

describe('parseNodeVersion', () => {
  it('parses v-prefixed and bare versions', () => {
    expect(parseNodeVersion('v22.23.5')).toEqual([22, 23, 5])
    expect(parseNodeVersion('24.22.1')).toEqual([24, 22, 1])
  })

  it('returns undefined for garbage', () => {
    expect(parseNodeVersion('node')).toBeUndefined()
    expect(parseNodeVersion('')).toBeUndefined()
  })
})

describe('isNodeSupported', () => {
  it('accepts the lower bounds REA declares', () => {
    expect(isNodeSupported('v22.23.4')).toBe(true)
    expect(isNodeSupported('v24.22.1')).toBe(true)
    expect(isNodeSupported('v26.12.1')).toBe(true)
  })

  it('rejects versions below the bounds', () => {
    expect(isNodeSupported('v22.23.3')).toBe(false)
    expect(isNodeSupported('v24.22.0')).toBe(false)
    expect(isNodeSupported('v26.8.1')).toBe(false)
    expect(isNodeSupported('v25.9.0')).toBe(false)
    expect(isNodeSupported('v20.11.0')).toBe(false)
  })

  it('accepts newer major versions', () => {
    expect(isNodeSupported('v27.0.0')).toBe(true)
    expect(isNodeSupported('v26.13.0')).toBe(true)
  })
})
