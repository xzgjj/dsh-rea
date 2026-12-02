import { describe, expect, it } from 'vitest'

import { parseReaOutput } from './result.js'

describe('parseReaOutput', () => {
  it('returns raw text for non-JSON output', () => {
    expect(parseReaOutput('boom\n')).toEqual({ text: 'boom\n' })
  })

  it('returns empty text for empty output', () => {
    expect(parseReaOutput('   ')).toEqual({ text: '' })
  })

  it('extracts pseudocode from a decompile-shaped document', () => {
    const document = {
      provider: { id: 'rea-workflow', name: 'Ghidra' },
      normalized_result: { pseudocode: 'void main(void) { return; }', assembly: 'ret' },
    }
    const parsed = parseReaOutput(JSON.stringify(document))
    expect(parsed.text).toBe('void main(void) { return; }')
    expect(parsed.provider).toBe('Ghidra')
  })

  it('prefers normalized_result text over the whole document', () => {
    const document = {
      normalized_result: { text: 'psuedo text' },
      raw_result: { text: 'raw text' },
    }
    expect(parseReaOutput(JSON.stringify(document)).text).toBe('psuedo text')
  })

  it('falls back to pretty JSON for fact-only documents', () => {
    const document = { normalized_result: { document: 'a.exe', segments: 2 }, value: 1 }
    const text = parseReaOutput(JSON.stringify(document)).text
    expect(text).toContain('"segments": 2')
  })

  it('never throws on circular-unsafe input', () => {
    const text = parseReaOutput('{"normalized_result": {"pseudocode": 7}}').text
    expect(text).toContain('"pseudocode": 7')
  })
})
