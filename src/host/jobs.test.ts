import { describe, expect, it } from 'vitest'

import { ERROR_CODES, ReaError } from '../shared/contract.js'
import { JobManager, type JobRunner } from './jobs.js'

function deferred<T>(): {
  promise: Promise<T>
  resolve: (value: T) => void
  reject: (reason?: unknown) => void
} {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const tick = (ms = 5) => new Promise(resolve => setTimeout(resolve, ms))

function manager(run: JobRunner, overrides: Partial<ConstructorParameters<typeof JobManager>[0]> = {}) {
  return new JobManager({
    timeoutMs: 1000,
    maxJobs: 2,
    maxOutputChars: 1000,
    run,
    createId: (() => {
      let n = 0
      return () => `job-${(n += 1)}`
    })(),
    ...overrides,
  })
}

describe('JobManager', () => {
  it('runs a job to success and truncates output', async () => {
    const gate = deferred<{ result: { text: string; truncated: boolean }; exitCode: number }>()
    const jobs = manager(() => gate.promise, { maxOutputChars: 10 })
    const started = jobs.start({ kind: 'analyze', target: 'D:/a.exe' })
    expect(started.state).toBe('running')
    expect(jobs.runningCount).toBe(1)

    gate.resolve({ result: { text: 'x'.repeat(50), truncated: false }, exitCode: 0 })
    await tick()

    const view = jobs.get(started.id)
    expect(view?.state).toBe('succeeded')
    expect(view?.result?.text).toHaveLength(10)
    expect(view?.result?.truncated).toBe(true)
    expect(view?.exitCode).toBe(0)
    expect(view?.durationMs).toBeTypeOf('number')
  })

  it('records a typed runner failure', async () => {
    const jobs = manager(async () => {
      throw new ReaError(ERROR_CODES.PROVIDER_ERROR, 'ghidra failed')
    })
    const view = jobs.start({ kind: 'analyze', target: 'D:/a.exe' })
    await tick()
    const done = jobs.get(view.id)
    expect(done?.state).toBe('failed')
    expect(done?.error).toEqual({ code: 'PROVIDER_ERROR', message: 'ghidra failed' })
  })

  it('times out and reports TIMEOUT', async () => {
    const jobs = manager(
      (_request, context) =>
        new Promise((_resolve, reject) => {
          context.signal.addEventListener('abort', () =>
            reject(new ReaError(ERROR_CODES.CANCELED, 'aborted')),
          )
        }),
      { timeoutMs: 10 },
    )
    const view = jobs.start({ kind: 'doctor' })
    await tick(40)
    const done = jobs.get(view.id)
    expect(done?.state).toBe('failed')
    expect(done?.error?.code).toBe(ERROR_CODES.TIMEOUT)
  })

  it('cancels immediately and ignores a late rejection', async () => {
    let rejectLate!: (reason?: unknown) => void
    const jobs = manager(
      () =>
        new Promise((_resolve, reject) => {
          rejectLate = reject
        }),
    )
    const view = jobs.start({ kind: 'doctor' })
    const canceled = jobs.cancel(view.id)
    expect(canceled.state).toBe('canceled')
    rejectLate(new ReaError(ERROR_CODES.CANCELED, 'late'))
    await tick()
    expect(jobs.get(view.id)?.state).toBe('canceled')
  })

  it('enforces maxJobs', async () => {
    const jobs = manager(() => new Promise(() => {}), { maxJobs: 1 })
    jobs.start({ kind: 'doctor' })
    expect(() => jobs.start({ kind: 'doctor' })).toThrow(ReaError)
    try {
      jobs.start({ kind: 'doctor' })
    } catch (error) {
      expect((error as ReaError).code).toBe(ERROR_CODES.JOB_LIMIT)
    }
  })

  it('prunes completed jobs even when a long job sits at the head', async () => {
    const resolvers: Array<() => void> = []
    const jobs = manager(
      () =>
        new Promise(resolve => {
          resolvers.push(() => resolve({ result: { text: 'x', truncated: false }, exitCode: 0 }))
        }),
      { maxJobs: 10, historyLimit: 5 },
    )
    for (let index = 0; index < 10; index += 1) jobs.start({ kind: 'doctor' })
    for (const resolve of resolvers) resolve()
    await tick(20)
    expect(jobs.list().length).toBeLessThanOrEqual(5)
  })

  it('raises JOB_NOT_FOUND for unknown ids', () => {
    const jobs = manager(async () => ({ result: { text: '', truncated: false }, exitCode: 0 }))
    expect(jobs.get('nope')).toBeUndefined()
    expect(() => jobs.cancel('nope')).toThrow(/unknown job/)
  })
})
