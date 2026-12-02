import { describe, expect, it } from 'vitest'

import { buildReaArgs } from './commands.js'
import { ERROR_CODES, ReaError } from './contract.js'

describe('buildReaArgs', () => {
  it('builds the doctor command', () => {
    expect(buildReaArgs({ kind: 'doctor' })).toEqual(['doctor', '--json'])
  })

  it('builds analyze with and without a provider', () => {
    expect(buildReaArgs({ kind: 'analyze', target: 'D:/a.exe' })).toEqual([
      'analyze',
      'D:/a.exe',
      '--json',
    ])
    expect(buildReaArgs({ kind: 'analyze', target: 'D:/a.exe', provider: 'ghidra' })).toEqual([
      'analyze',
      'D:/a.exe',
      '--provider',
      'ghidra',
      '--json',
    ])
  })

  it('places the selector before provider flags', () => {
    expect(
      buildReaArgs({ kind: 'decompile', target: 'D:/a.exe', selector: 'main', provider: 'ghidra' }),
    ).toEqual(['decompile', 'D:/a.exe', 'main', '--provider', 'ghidra', '--json'])
  })

  it('requires a target for non-doctor kinds', () => {
    expect(() => buildReaArgs({ kind: 'analyze' })).toThrow(ReaError)
    try {
      buildReaArgs({ kind: 'analyze' })
    } catch (error) {
      expect((error as ReaError).code).toBe(ERROR_CODES.INVALID_REQUEST)
    }
  })

  it('requires a selector for selector kinds', () => {
    for (const kind of ['function', 'decompile', 'search', 'instructions'] as const) {
      expect(() => buildReaArgs({ kind, target: 'D:/a.exe' })).toThrow(/selector is required/)
    }
  })

  it('rejects provider ids with shell characters', () => {
    expect(() => buildReaArgs({ kind: 'analyze', target: 'D:/a.exe', provider: 'a b' })).toThrow(
      /invalid provider id/,
    )
  })

  it('rejects selectors that could be read as flags', () => {
    for (const selector of ['--format', '-x', 'a b', 'a;b', '']) {
      expect(() =>
        buildReaArgs({ kind: 'decompile', target: 'D:/a.exe', selector }),
      ).toThrow()
    }
    expect(
      buildReaArgs({ kind: 'decompile', target: 'D:/a.exe', selector: 'main' }),
    ).toContain('main')
  })
})
