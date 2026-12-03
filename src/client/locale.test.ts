import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { EN, ZH, EN_FLAT, ZH_FLAT } from './locale.js'
import { FORMAT_ROWS } from '../shared/formats.js'
import { PROVIDER_IDS } from '../shared/providers.js'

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

  it('cover every key the client uses', () => {
    const source = readFileSync(
      fileURLToPath(new URL('./components.ts', import.meta.url)),
      'utf8',
    )
    const keys = new Set<string>()
    for (const match of source.matchAll(/\btr\(\s*'([^']+)'/g)) keys.add(match[1] as string)
    for (const match of source.matchAll(/tr\(`([^`]+)`/g)) {
      const key = match[1] as string
      if (!key.includes('${')) keys.add(key)
    }
    // Keys built from template literals with a closed domain.
    for (const kind of ['doctor', 'analyze', 'function', 'decompile', 'search', 'instructions']) {
      keys.add(`analyze.kinds.${kind}`)
    }
    for (const state of ['running', 'succeeded', 'failed', 'canceled']) {
      keys.add(`analyze.states.${state}`)
    }
    const missing = [...keys].filter(key => EN_FLAT[key] === undefined || ZH_FLAT[key] === undefined)
    expect(missing).toEqual([])
  })

  it('localizes every capability row and provider', () => {
    const missing: string[] = []
    for (const row of FORMAT_ROWS) {
      for (const suffix of ['title', 'detail']) {
        const key = `catalog.caps.rows.${row.id}.${suffix}`
        if (EN_FLAT[key] === undefined || ZH_FLAT[key] === undefined) missing.push(key)
      }
    }
    for (const id of PROVIDER_IDS) {
      const key = `catalog.caps.providers.${id}`
      if (EN_FLAT[key] === undefined || ZH_FLAT[key] === undefined) missing.push(key)
    }
    for (const state of ['core', 'provider', 'unsupported']) {
      const key = `catalog.caps.state.${state}`
      if (EN_FLAT[key] === undefined || ZH_FLAT[key] === undefined) missing.push(key)
    }
    expect(missing).toEqual([])
  })

  it('keeps the English capability copy free of untranslated Chinese', () => {
    const cjk = /[\u4e00-\u9fff]/u
    const leaked = Object.entries(EN_FLAT)
      .filter(([key]) => key.startsWith('catalog.caps.'))
      .filter(([, value]) => cjk.test(value))
      .map(([key]) => key)
    expect(leaked).toEqual([])
  })
})
