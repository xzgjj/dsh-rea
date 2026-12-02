import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { ReaError } from '../src/shared/contract.js'
import { DEFAULT_CONFIG } from '../src/host/config.js'
import { runReaJob } from '../src/host/exec.js'

const fixture = fileURLToPath(new URL('./fixtures/fake-rea.mjs', import.meta.url))
const doctorFixture = fileURLToPath(new URL('./fixtures/fake-rea-doctor.mjs', import.meta.url))

function config() {
  return {
    ...DEFAULT_CONFIG,
    nodeExecutable: process.execPath,
    reaScript: fixture,
  }
}

function options(timeoutMs = 5000, signal = new AbortController().signal) {
  return { timeoutMs, signal, maxOutputBytes: 1 << 20 }
}

describe('runReaJob (process integration)', () => {
  it('parses a successful decompile-shaped response', async () => {
    const outcome = await runReaJob(
      config(),
      { kind: 'analyze', target: 'ok' },
      options(),
    )
    expect(outcome.exitCode).toBe(0)
    expect(outcome.result.provider).toBe('Fake provider')
    expect(outcome.result.text).toBe('void main(void) { return; }')
  })

  it('maps a non-zero exit to PROVIDER_ERROR with stderr', async () => {
    await expect(
      runReaJob(config(), { kind: 'analyze', target: 'fail' }, options()),
    ).rejects.toMatchObject({ code: 'PROVIDER_ERROR', message: 'boom from fake rea' })
  })

  it('accepts exit 1 from doctor as a report', async () => {
    const outcome = await runReaJob(
      { ...config(), reaScript: doctorFixture },
      { kind: 'doctor' },
      options(),
    )
    expect(outcome.exitCode).toBe(1)
    expect(outcome.result.text).toContain('"healthy"')
  })

  it('enforces the timeout and kills the child', async () => {
    try {
      await runReaJob(config(), { kind: 'analyze', target: 'sleep' }, options(300))
      throw new Error('expected timeout')
    } catch (error) {
      expect(error).toBeInstanceOf(ReaError)
      expect((error as ReaError).code).toBe('TIMEOUT')
    }
  })

  it('honours abort as cancellation', async () => {
    const controller = new AbortController()
    const pending = runReaJob(
      config(),
      { kind: 'analyze', target: 'sleep' },
      options(5000, controller.signal),
    )
    setTimeout(() => controller.abort(), 150)
    try {
      await pending
      throw new Error('expected cancellation')
    } catch (error) {
      expect((error as ReaError).code).toBe('CANCELED')
    }
  })
})
