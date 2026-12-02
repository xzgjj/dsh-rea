import { fileURLToPath } from 'node:url'

import { describe, expect, it, vi } from 'vitest'

import { ERROR_CODES, ReaError, type JobRequest, type RuntimeInfo, type TargetInfo } from '../shared/contract.js'
import { DEFAULT_CONFIG } from './config.js'
import { prepareJob, runAnalysis, type RunDeps } from './analysis.js'

const fixture = fileURLToPath(new URL('../../test/fixtures/fake-rea.mjs', import.meta.url))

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

function deps(overrides: Partial<RunDeps> = {}): RunDeps {
  return {
    runtime: async () => readyRuntime,
    inspectTarget: async (path): Promise<TargetInfo> => ({
      path,
      exists: true,
      isDirectory: false,
      sizeBytes: 12,
      kind: 'binary',
    }),
    ...overrides,
  }
}

describe('prepareJob', () => {
  it('normalizes the target returned by the inspector', async () => {
    const prepared = await prepareJob({ kind: 'analyze', target: 'D:/link.exe' }, deps({
      inspectTarget: async () => ({ path: 'D:/real.exe', exists: true, isDirectory: false, kind: 'binary' }),
    }))
    expect(prepared.request.target).toBe('D:/real.exe')
  })

  it('rejects an invalid target before the runtime probe', async () => {
    const runtime = vi.fn(async () => readyRuntime)
    await expect(prepareJob({ kind: 'analyze', target: 'relative.exe' }, deps({ runtime }))).rejects.toMatchObject({
      code: ERROR_CODES.INVALID_TARGET,
    })
    expect(runtime).not.toHaveBeenCalled()
  })

  it('rejects a missing target', async () => {
    await expect(
      prepareJob({ kind: 'analyze', target: 'D:/missing.exe' }, deps({
        inspectTarget: async path => ({ path, exists: false, kind: 'unknown' }),
      })),
    ).rejects.toMatchObject({ code: ERROR_CODES.TARGET_NOT_FOUND })
  })

  it('rejects a directory target', async () => {
    await expect(
      prepareJob({ kind: 'analyze', target: 'D:/dir' }, deps({
        inspectTarget: async path => ({ path, exists: true, isDirectory: true, kind: 'unknown' }),
      })),
    ).rejects.toMatchObject({ code: ERROR_CODES.TARGET_NOT_FILE })
  })

  it('rejects a selector that could be read as a flag', async () => {
    await expect(
      prepareJob({ kind: 'decompile', target: 'D:/a.exe', selector: '--format' }, deps()),
    ).rejects.toMatchObject({ code: ERROR_CODES.INVALID_REQUEST })
  })

  it('reports a runtime probe failure with a phase marker', async () => {
    await expect(
      prepareJob({ kind: 'analyze', target: 'D:/a.exe' }, deps({
        runtime: async () => Promise.reject(new Error('probe exploded')),
      })),
    ).rejects.toMatchObject({ code: ERROR_CODES.INTERNAL, details: { phase: 'runtime-probe' } })
  })

  it('maps an incompatible Node runtime', async () => {
    await expect(
      prepareJob({ kind: 'analyze', target: 'D:/a.exe' }, deps({
        runtime: async () => ({ ...readyRuntime, nodeCompatible: false }),
      })),
    ).rejects.toMatchObject({ code: ERROR_CODES.NODE_INCOMPATIBLE })
  })

  it('blocks Ghidra only when it is explicitly requested', async () => {
    await expect(
      prepareJob({ kind: 'decompile', target: 'D:/a.exe', selector: 'main', provider: 'ghidra' }, deps({
        runtime: async () => ({ ...readyRuntime, ghidraPresent: false }),
      })),
    ).rejects.toMatchObject({ code: ERROR_CODES.ENGINE_MISSING })

    const automatic = await prepareJob({ kind: 'decompile', target: 'D:/a.exe', selector: 'main' }, deps({
      runtime: async () => ({ ...readyRuntime, ghidraPresent: false }),
    }))
    expect(automatic.request.provider).toBeUndefined()
  })
})

describe('runAnalysis', () => {
  it('runs the prepared request and measures elapsed time', async () => {
    const request: JobRequest = { kind: 'analyze', target: 'D:/a.exe' }
    const run = vi.fn(async () => ({
      result: { text: 'void main', truncated: false, provider: 'Fake' },
      exitCode: 0,
    }))
    const result = await runAnalysis(
      DEFAULT_CONFIG,
      request,
      { timeoutMs: 10, signal: new AbortController().signal, maxOutputBytes: 1024 },
      deps({ run }),
    )
    expect(result.outcome.result.text).toBe('void main')
    expect(result.prepared.request.target).toBe('D:/a.exe')
    expect(result.durationMs).toBeGreaterThanOrEqual(0)
    expect(run).toHaveBeenCalledWith(
      DEFAULT_CONFIG,
      { kind: 'analyze', target: 'D:/a.exe' },
      expect.objectContaining({ timeoutMs: 10, maxOutputBytes: 1024 }),
    )
  })

  it('does not run when preparation fails', async () => {
    const run = vi.fn()
    await expect(
      runAnalysis(
        DEFAULT_CONFIG,
        { kind: 'analyze', target: 'D:/missing.exe' },
        { timeoutMs: 10, signal: new AbortController().signal, maxOutputBytes: 1024 },
        deps({ run, inspectTarget: async path => ({ path, exists: false, kind: 'unknown' }) }),
      ),
    ).rejects.toMatchObject({ code: ERROR_CODES.TARGET_NOT_FOUND })
    expect(run).not.toHaveBeenCalled()
  })
})
