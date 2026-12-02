import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { EN, ZH, EN_FLAT, ZH_FLAT } from './locale.js'

function readLocale(name: 'en' | 'zh'): unknown {
  return JSON.parse(readFileSync(fileURLToPath(new URL(`../../locale/${name}.json`, import.meta.url)), 'utf8'))
}

describe('client dictionaries', () => {
  it('match the packaged locale JSON', () => {
    expect(readLocale('en')).toEqual(EN)
    expect(readLocale('zh')).toEqual(ZH)
  })

  it('translate every key used by the workbench', () => {
    for (const dict of [EN, ZH]) {
      expect(dict.tab.label.length).toBeGreaterThan(0)
      expect(dict.status.refresh.length).toBeGreaterThan(0)
      expect(dict.catalog.empty.length).toBeGreaterThan(0)
      expect(dict.analyze.canceled.length).toBeGreaterThan(0)
    }
  })

  it('expose flat dotted keys for the locale service', () => {
    expect(EN_FLAT['tab.label']).toBe('REA workbench')
    expect(EN_FLAT['analyze.kinds.decompile']).toBe('Decompile')
    expect(ZH_FLAT['tab.label']).toBe('REA 工作台')
    expect(ZH_FLAT['analyze.kinds.decompile']).toBe('反编译')
    expect(Object.keys(EN_FLAT).every(key => !key.includes('..'))).toBe(true)
  })
})
