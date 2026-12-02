import { describe, expect, it } from 'vitest'

import { DEFAULT_CONFIG, resolveConfig } from './config.js'
import { ERROR_CODES, ReaError } from '../shared/contract.js'

describe('resolveConfig', () => {
  it('returns defaults when nothing is supplied', () => {
    expect(resolveConfig(undefined)).toEqual(DEFAULT_CONFIG)
    expect(resolveConfig(null)).toEqual(DEFAULT_CONFIG)
  })

  it('overrides individual fields and keeps the rest', () => {
    const config = resolveConfig({ javaHome: 'D:/jdk', maxJobs: 3 })
    expect(config.javaHome).toBe('D:/jdk')
    expect(config.maxJobs).toBe(3)
    expect(config.nodeExecutable).toBe(DEFAULT_CONFIG.nodeExecutable)
  })

  it('rejects non-mapping config', () => {
    expect(() => resolveConfig('x')).toThrow(ReaError)
    expect(() => resolveConfig([])).toThrow(/must be a mapping/)
  })

  it('rejects empty strings and bad integers with codes', () => {
    try {
      resolveConfig({ nodeExecutable: '   ' })
      throw new Error('expected throw')
    } catch (error) {
      expect(error).toBeInstanceOf(ReaError)
      expect((error as ReaError).code).toBe(ERROR_CODES.INVALID_REQUEST)
    }
    expect(() => resolveConfig({ maxJobs: 0 })).toThrow(/between 1 and 8/)
    expect(() => resolveConfig({ jobTimeoutMs: 1.5 })).toThrow(/integer/)
    expect(() => resolveConfig({ maxOutputChars: 10_000_001 })).toThrow(/between/)
  })
})
