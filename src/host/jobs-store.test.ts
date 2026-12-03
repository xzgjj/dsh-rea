import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import type { JobView } from '../shared/contract.js'
import { JOB_HISTORY_TEXT_CHARS, JOB_HISTORY_VERSION, JobFileHistory } from './jobs-store.js'

function workdir(): string {
  return mkdtempSync(join(tmpdir(), 'dsh-rea-jobs-'))
}

const sample: JobView = {
  id: 'job-1',
  kind: 'analyze',
  target: 'D:/a.exe',
  state: 'succeeded',
  createdAt: 10,
  startedAt: 11,
  finishedAt: 20,
  durationMs: 9,
  exitCode: 0,
  result: { text: 'done', truncated: false },
}

describe('JobFileHistory', () => {
  it('round-trips terminal views in the order it was given', async () => {
    const dir = workdir()
    try {
      const store = new JobFileHistory(join(dir, 'jobs.json'), () => 1)
      await store.save([sample, { ...sample, id: 'job-2', state: 'canceled' }])
      const loaded = await store.load()
      expect(loaded.map(view => view.id)).toEqual(['job-1', 'job-2'])
      expect(loaded[0]).toEqual(sample)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('treats a missing file as an empty history', async () => {
    const dir = workdir()
    try {
      const store = new JobFileHistory(join(dir, 'jobs.json'))
      await expect(store.load()).resolves.toEqual([])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('ignores a file with a different version', async () => {
    const dir = workdir()
    try {
      const file = join(dir, 'jobs.json')
      writeFileSync(file, JSON.stringify({ version: 99, jobs: [sample] }))
      const store = new JobFileHistory(file)
      await expect(store.load()).resolves.toEqual([])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('quarantines corrupt JSON instead of overwriting it in place', async () => {
    const dir = workdir()
    try {
      const file = join(dir, 'jobs.json')
      writeFileSync(file, '{not json')
      const store = new JobFileHistory(file, () => 1234)
      await expect(store.load()).resolves.toEqual([])
      expect(existsSync(file)).toBe(false)
      expect(readdirSync(dir).some(name => name.startsWith('jobs.json.corrupt-'))).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('drops rows it cannot trust', async () => {
    const dir = workdir()
    try {
      const file = join(dir, 'jobs.json')
      writeFileSync(
        file,
        JSON.stringify({
          version: JOB_HISTORY_VERSION,
          jobs: [
            sample,
            { id: 'x', kind: 'unknown', state: 'failed', createdAt: 1 },
            { id: 'y', kind: 'doctor', state: 'failed', createdAt: 'yesterday' },
            { id: 'z', kind: 'doctor', state: 'weird', createdAt: 1 },
            null,
            'row',
          ],
        }),
      )
      const store = new JobFileHistory(file)
      const loaded = await store.load()
      expect(loaded.map(view => view.id)).toEqual(['job-1'])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('caps stored result text and keeps the meta block', async () => {
    const dir = workdir()
    try {
      const file = join(dir, 'jobs.json')
      const long = {
        ...sample,
        result: { text: 'x'.repeat(JOB_HISTORY_TEXT_CHARS + 100), truncated: false, meta: { bytes: 7 } },
      }
      const store = new JobFileHistory(file)
      await store.save([long])
      const loaded = await store.load()
      expect(loaded[0]?.result?.text).toHaveLength(JOB_HISTORY_TEXT_CHARS)
      expect(loaded[0]?.result?.truncated).toBe(true)
      expect(loaded[0]?.result?.meta).toEqual({ bytes: 7 })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('serializes concurrent saves so the last one wins', async () => {
    const dir = workdir()
    try {
      const file = join(dir, 'jobs.json')
      const store = new JobFileHistory(file)
      await Promise.all([
        store.save([sample]),
        store.save([{ ...sample, id: 'job-9' }]),
        store.save([]),
      ])
      const parsed = JSON.parse(readFileSync(file, 'utf8')) as { jobs: unknown[] }
      expect(parsed.jobs).toEqual([])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
