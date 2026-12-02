import { describe, expect, it } from 'vitest'

import { hasChineseSummary, toolSummary } from './tool-locale.js'

describe('toolSummary', () => {
  it('returns a Chinese summary for known tools', () => {
    expect(toolSummary('open_binary', 'English text')).toContain('打开目标')
    expect(hasChineseSummary('open_binary')).toBe(true)
  })

  it('falls back to the server text for unknown tools', () => {
    expect(toolSummary('unknown_tool', 'server text')).toBe('server text')
    expect(hasChineseSummary('unknown_tool')).toBe(false)
  })
})
