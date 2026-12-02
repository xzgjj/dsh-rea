import { describe, expect, it } from 'vitest'

import { detectTargetKind, providerArgs, validateTargetInput } from './target.js'

describe('validateTargetInput', () => {
  it('accepts drive-letter absolute paths', () => {
    expect(validateTargetInput('D:\\rea-engines\\ghidra.exe')).toEqual({
      ok: true,
      path: 'D:\\rea-engines\\ghidra.exe',
    })
  })

  it('rejects UNC and device paths', () => {
    expect(validateTargetInput('\\\\server\\share\\x.dll')).toMatchObject({ ok: false })
    expect(validateTargetInput('\\\\?\\D:\\x.exe')).toMatchObject({ ok: false })
  })

  it('trims surrounding whitespace', () => {
    expect(validateTargetInput('  D:/a/b.exe  ')).toEqual({ ok: true, path: 'D:/a/b.exe' })
  })

  it('rejects relative, empty, NUL and non-string inputs', () => {
    expect(validateTargetInput('relative\\x.exe')).toMatchObject({ ok: false })
    expect(validateTargetInput('   ')).toMatchObject({ ok: false })
    expect(validateTargetInput('D:\\a\u0000b')).toMatchObject({ ok: false })
    expect(validateTargetInput(7)).toMatchObject({ ok: false })
  })
})

describe('detectTargetKind', () => {
  it('classifies common extensions case-insensitively', () => {
    expect(detectTargetKind('C:\\Apps\\Notepad.EXE')).toBe('binary')
    expect(detectTargetKind('C:\\a\\b.so')).toBe('binary')
    expect(detectTargetKind('C:\\a\\app.apk')).toBe('apk')
    expect(detectTargetKind('C:\\a\\app.asar')).toBe('javascript-bundle')
    expect(detectTargetKind('C:\\a\\trace.pcapng')).toBe('pcap')
    expect(detectTargetKind('C:\\a\\notes.txt')).toBe('unknown')
    expect(detectTargetKind('C:\\a\\no-extension')).toBe('unknown')
  })
})

describe('providerArgs', () => {
  it('returns an empty list when no provider is requested', () => {
    expect(providerArgs(undefined)).toEqual([])
    expect(providerArgs('  ')).toEqual([])
  })

  it('returns the CLI flags for a valid provider', () => {
    expect(providerArgs('ghidra')).toEqual(['--provider', 'ghidra'])
  })

  it('rejects provider ids with shell-ish characters', () => {
    expect(() => providerArgs('ghidra; rm -rf')).toThrow(/invalid provider id/)
  })
})
