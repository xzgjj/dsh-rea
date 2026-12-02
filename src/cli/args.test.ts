import { describe, expect, it } from 'vitest'

import { parseArgs, stringFlag } from './args.js'

describe('parseArgs', () => {
  it('reads the command and positionals', () => {
    expect(parseArgs(['analyze', 'D:/a.exe'])).toEqual({
      command: 'analyze',
      positionals: ['D:/a.exe'],
      flags: {},
    })
  })

  it('reads boolean and valued flags', () => {
    const parsed = parseArgs(['analyze', '--json', '--kind', 'decompile', '--provider=ghidra', 'D:/a.exe'])
    expect(parsed.flags).toEqual({ json: true, kind: 'decompile', provider: 'ghidra' })
    expect(parsed.positionals).toEqual(['D:/a.exe'])
  })

  it('keeps a boolean flag from consuming the target', () => {
    const parsed = parseArgs(['analyze', '--json', 'D:/a.exe'])
    expect(parsed.flags).toEqual({ json: true })
    expect(parsed.positionals).toEqual(['D:/a.exe'])
  })

  it('does not swallow a following flag as a value', () => {
    expect(parseArgs(['verify', '--json', '--config']).flags).toEqual({ json: true, config: true })
  })
})

describe('stringFlag', () => {
  it('returns string values and undefined for absent flags', () => {
    expect(stringFlag({ kind: 'decompile' }, 'kind')).toBe('decompile')
    expect(stringFlag({}, 'kind')).toBeUndefined()
  })

  it('rejects a value-less flag', () => {
    expect(() => stringFlag({ kind: true }, 'kind')).toThrow(/requires a value/)
  })
})
