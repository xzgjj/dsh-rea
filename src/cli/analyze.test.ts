import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { DEFAULT_CONFIG } from '../host/config.js'
import type { RuntimeInfo } from '../shared/contract.js'
import { runAnalyze } from './analyze.js'

const fixture = fileURLToPath(new URL('../../test/fixtures/fake-rea.mjs', import.meta.url))
const failingFixture = fileURLToPath(new URL('../../test/fixtures/fake-rea-fail.mjs', import.meta.url))

const readyRuntime: RuntimeInfo = {
  nodePath: 'D:/n/node.exe',
  nodeVersion: 'v22.23.5',
  nodeCompatible: true,
  reaScript: 'D:/rea/rea.mjs',
  reaInstalled: true,
  reaSupported: true,
  ghidraPath: 'D:/ghidra',
  ghidraPresent: true,
  javaPath: 'D:/jdk',
  javaPresent: true,
}

function config() {
  return { ...DEFAULT_CONFIG, nodeExecutable: process.execPath, reaScript: fixture }
}

const probe = async () => readyRuntime

describe('runAnalyze', () => {
  it('returns ok JSON for a successful run', async () => {
    const result = await runAnalyze(config(), { kind: 'analyze', target: fixture }, true, { probe })
    expect(result.code).toBe(0)
    const payload = JSON.parse(result.output) as { ok: boolean; provider: string; text: string }
    expect(payload.ok).toBe(true)
    expect(payload.provider).toBe('Fake provider')
    expect(payload.text).toContain('void main')
  })

  it('returns plain text without --json', async () => {
    const result = await runAnalyze(config(), { kind: 'analyze', target: fixture }, false, { probe })
    expect(result.code).toBe(0)
    expect(result.output).toContain('void main')
  })

  it('rejects a missing target with exit 4', async () => {
    const result = await runAnalyze(
      config(),
      { kind: 'analyze', target: 'D:/definitely/missing.exe' },
      true,
      { probe },
    )
    expect(result.code).toBe(4)
    expect(result.output).toContain('target not found')
  })

  it('reports a not-ready runtime with exit 3', async () => {
    const result = await runAnalyze(
      config(),
      { kind: 'analyze', target: fixture },
      true,
      { probe: async () => ({ ...readyRuntime, nodeCompatible: false, nodeVersion: 'v26.8.1' }) },
    )
    expect(result.code).toBe(3)
    expect(result.output).toContain('unsupported Node runtime')
  })

  it('reports a missing REA script with exit 3', async () => {
    const result = await runAnalyze(
      config(),
      { kind: 'analyze', target: fixture },
      true,
      { probe: async () => ({ ...readyRuntime, reaInstalled: false, reaScript: 'D:/missing/rea.mjs' }) },
    )
    expect(result.code).toBe(3)
    expect(result.output).toContain('REA script not found')
  })

  it('maps provider failure to exit 5', async () => {
    const result = await runAnalyze(
      { ...config(), reaScript: failingFixture },
      { kind: 'analyze', target: fixture },
      true,
      { probe },
    )
    expect(result.code).toBe(5)
    expect(result.output).toContain('PROVIDER_ERROR')
  })

  it('maps a runtime probe failure to exit 3', async () => {
    const result = await runAnalyze(
      config(),
      { kind: 'analyze', target: fixture },
      false,
      { probe: async () => Promise.reject(new Error('probe exploded')) },
    )
    expect(result.code).toBe(3)
    expect(result.output).toContain('runtime probe failed')
  })

  it('reports ENGINE_MISSING when Ghidra is explicitly requested but absent', async () => {
    const result = await runAnalyze(
      config(),
      { kind: 'decompile', target: fixture, selector: 'main', provider: 'ghidra' },
      false,
      { probe: async () => ({ ...readyRuntime, ghidraPresent: false }) },
    )
    expect(result.code).toBe(3)
    expect(result.output).toContain('ENGINE_MISSING')
  })
})
