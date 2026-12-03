import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { DEFAULT_CONFIG } from './config.js'
import { childEnvironment, runReaJob } from './exec.js'

function fakeRuntime(log: string, exitCode = 1): { dir: string; config: typeof DEFAULT_CONFIG } {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-rea-exec-'))
  const script = join(dir, 'fake-rea.mjs')
  writeFileSync(
    script,
    `console.log(${JSON.stringify(log)});\nprocess.exit(${exitCode});\n`,
  )
  return {
    dir,
    config: { ...DEFAULT_CONFIG, nodeExecutable: process.execPath, reaScript: script },
  }
}

const options = {
  timeoutMs: 10_000,
  signal: new AbortController().signal,
  maxOutputBytes: 1 << 20,
}

describe('childEnvironment', () => {
  it('merges provider variables over the row defaults', () => {
    const env = childEnvironment(DEFAULT_CONFIG, {
      REA_JADX_MCP_JAR: 'D:/engines/jadx.jar',
      JAVA_HOME: 'D:/jdk-from-file',
    })
    expect(env.REA_JADX_MCP_JAR).toBe('D:/engines/jadx.jar')
    expect(env.JAVA_HOME).toBe('D:/jdk-from-file')
    expect(env.GHIDRA_INSTALL_DIR).toBe(DEFAULT_CONFIG.ghidraHome)
    expect(env.ComSpec ?? env.SystemRoot ?? '').toBeTypeOf('string')
  })
})

describe('runReaJob error surfacing', () => {
  it('parses the REA error JSON on stdout instead of reporting only the exit code', async () => {
    const log = JSON.stringify({
      error: 'Analysis failed',
      code: 'provider_unavailable',
      message: 'Provider selection failed local readiness checks.',
      remediation: { action: 'Update JAVA_HOME to a full JDK 25.' },
      details: {
        requested_provider_id: 'ghidra',
        rejections: [
          {
            provider_id: 'hopper',
            code: 'unsupported_host',
            reason: 'Hopper integration is not supported on win32.',
          },
          {
            provider_id: 'ghidra',
            code: 'runtime_unavailable',
            reason: 'REA Windows native self-test failed: protected DACL (Win32 5).',
          },
        ],
      },
    })
    const { dir, config } = fakeRuntime(log)
    try {
      await expect(
        runReaJob(config, { kind: 'analyze', target: 'D:\\a.exe' }, options),
      ).rejects.toMatchObject({
        code: 'PROVIDER_ERROR',
        message: expect.stringContaining('native self-test'),
        details: {
          reaCode: 'provider_unavailable',
          remediation: 'Update JAVA_HOME to a full JDK 25.',
          requestedProviderId: 'ghidra',
          rejections: [
            {
              providerId: 'hopper',
              code: 'unsupported_host',
              reason: 'Hopper integration is not supported on win32.',
            },
            {
              providerId: 'ghidra',
              code: 'runtime_unavailable',
              reason: 'REA Windows native self-test failed: protected DACL (Win32 5).',
            },
          ],
        },
      })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('surfaces a spawn failure as SPAWN_FAILED with the executable', async () => {
    const config = {
      ...DEFAULT_CONFIG,
      nodeExecutable: join(tmpdir(), 'dsh-rea-missing-node', 'node.exe'),
      reaScript: join(tmpdir(), 'dsh-rea-missing-node', 'rea.mjs'),
    }
    await expect(
      runReaJob(config, { kind: 'analyze', target: 'D:\\a.exe' }, options),
    ).rejects.toMatchObject({
      code: 'SPAWN_FAILED',
      details: { nodeExecutable: config.nodeExecutable },
    })
  })

  it('falls back to the exit code when stdout is not a REA error', async () => {
    const { dir, config } = fakeRuntime('plain failure')
    try {
      await expect(
        runReaJob(config, { kind: 'analyze', target: 'D:\\a.exe' }, options),
      ).rejects.toMatchObject({
        code: 'PROVIDER_ERROR',
        message: 'REA exited with code 1',
      })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
