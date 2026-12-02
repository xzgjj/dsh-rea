import { describe, expect, it } from 'vitest'

import { parseReaError, parseReaOutput } from './result.js'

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

describe('parseReaError', () => {
  it('recovers the provider failure REA writes to stdout', () => {
    const error = {
      error: 'Analysis failed',
      code: 'provider_unavailable',
      message: 'Provider selection failed local readiness checks.',
      remediation: { action: 'Update JAVA_HOME to the root of a full JDK 25.' },
      details: {
        requested_provider_id: 'ghidra',
        rejections: [
          {
            provider_id: 'ghidra',
            code: 'runtime_unavailable',
            reason: 'REA Windows native self-test failed: protected DACL (Win32 5).',
          },
        ],
      },
    }
    const parsed = parseReaError(JSON.stringify(error))
    expect(parsed?.message).toBe('Provider selection failed local readiness checks.')
    expect(parsed?.code).toBe('provider_unavailable')
    expect(parsed?.remediation).toBe('Update JAVA_HOME to the root of a full JDK 25.')
    expect(parsed?.requestedProviderId).toBe('ghidra')
    expect(parsed?.rejections?.[0]).toMatchObject({
      providerId: 'ghidra',
      code: 'runtime_unavailable',
    })
    expect(parsed?.rejections?.[0]?.reason).toContain('native self-test')
  })

  it('accepts the ok:false envelope', () => {
    const parsed = parseReaError(
      JSON.stringify({ ok: false, error: { code: 'invalid_request', message: 'bad selector' } }),
    )
    expect(parsed).toMatchObject({ message: 'bad selector', code: 'invalid_request' })
  })

  it('ignores successful output, non-JSON output and empty input', () => {
    expect(parseReaError(JSON.stringify({ normalized_result: { text: 'ok' } }))).toBeUndefined()
    expect(parseReaError('boom')).toBeUndefined()
    expect(parseReaError('')).toBeUndefined()
  })
})
