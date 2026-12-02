import { describe, expect, it } from 'vitest'

import { buildPrompt } from './prompt.js'

describe('buildPrompt', () => {
  it('includes the absolute path for every kind', () => {
    const path = 'D:/samples/app.exe'
    for (const kind of ['binary', 'apk', 'dotnet', 'javascript-bundle', 'pcap', 'unknown'] as const) {
      const prompt = buildPrompt(kind, path)
      expect(prompt).toContain(path)
      expect(prompt.length).toBeGreaterThan(40)
    }
  })

  it('uses kind-specific wording', () => {
    expect(buildPrompt('binary', 'D:/a.exe')).toContain('binary_session')
    expect(buildPrompt('apk', 'D:/a.apk')).toContain('manifest')
    expect(buildPrompt('pcap', 'D:/a.pcap')).toContain('抓包')
  })
})
