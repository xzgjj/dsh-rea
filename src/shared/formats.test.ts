import { describe, expect, it } from 'vitest'

import { FORMAT_ROWS, PICKER_EXTENSIONS, isAnalyzableExtension } from './formats.js'
import { PROVIDER_IDS } from './providers.js'

describe('FORMAT_ROWS', () => {
  it('uses unique row ids', () => {
    const ids = FORMAT_ROWS.map(row => row.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('names a known provider exactly when a row needs one', () => {
    for (const row of FORMAT_ROWS) {
      if (row.support === 'provider') {
        expect(row.provider, row.id).toBeDefined()
        expect(PROVIDER_IDS).toContain(row.provider)
      } else {
        expect(row.provider, row.id).toBeUndefined()
      }
    }
  })

  it('lists at least one decoded format per row', () => {
    for (const row of FORMAT_ROWS) expect(row.formats.length, row.id).toBeGreaterThan(0)
  })

  it('keeps core native lanes ahead of provider lanes', () => {
    expect(FORMAT_ROWS[0]?.id).toBe('native')
    expect(FORMAT_ROWS[0]?.support).toBe('core')
  })

  it('only offers picker extensions the table documents', () => {
    const documented = new Set(
      FORMAT_ROWS.flatMap(row => row.formats.flatMap(token => token.split(' ')))
        .filter(token => token.startsWith('.'))
        .map(token => token.toLowerCase()),
    )
    for (const extension of PICKER_EXTENSIONS) expect(documented, extension).toContain(extension)
  })
})

describe('isAnalyzableExtension', () => {
  it('accepts formats a core lane or an archive opens', () => {
    for (const extension of ['.exe', '.dll', '.so', '.apk', '.wasm', '.zip', '.dex']) {
      expect(isAnalyzableExtension(extension), extension).toBe(true)
    }
  })

  it('rejects formats the picker must not advertise', () => {
    for (const extension of ['.txt', '.py', '.cpp', '.jpg', '']) {
      expect(isAnalyzableExtension(extension), extension).toBe(false)
    }
  })
})
