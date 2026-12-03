import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { ERROR_CODES } from '../shared/contract.js'
import { saveDroppedFile } from './imports.js'

const dirs: string[] = []

async function makeDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-rea-imports-'))
  dirs.push(dir)
  return dir
}

afterEach(async () => {
  await Promise.all(dirs.splice(0).map(dir => rm(dir, { recursive: true, force: true })))
})

describe('dropped file import', () => {
  it('writes an exe byte-for-byte and returns an absolute path', async () => {
    const dir = await makeDir()
    const payload = Buffer.from('MZ fake executable payload', 'utf8')
    const result = await saveDroppedFile(dir, 'micro.exe', payload.toString('base64'))
    expect(result.name).toBe('micro.exe')
    expect(result.bytes).toBe(payload.length)
    expect(result.path.startsWith(dir)).toBe(true)
    expect(await readFile(result.path)).toEqual(payload)
  })

  it('strips traversal and control characters from the name', async () => {
    const dir = await makeDir()
    const result = await saveDroppedFile(dir, '..\\..\\evil\u0000.exe', 'AA==')
    expect(result.name.endsWith('.exe')).toBe(true)
    expect(result.path.includes('..')).toBe(false)
  })

  it('rejects empty and malformed payloads', async () => {
    const dir = await makeDir()
    await expect(saveDroppedFile(dir, 'a.exe', '')).rejects.toMatchObject({ code: ERROR_CODES.INVALID_REQUEST })
    await expect(saveDroppedFile(dir, 'a.exe', 'not base64!')).rejects.toMatchObject({
      code: ERROR_CODES.INVALID_REQUEST,
    })
  })

  it('rejects an oversized import before writing', async () => {
    const dir = await makeDir()
    await expect(saveDroppedFile(dir, 'a.exe', 'A'.repeat(32), 3)).rejects.toMatchObject({
      code: ERROR_CODES.PAYLOAD_TOO_LARGE,
    })
    expect(await readdir(join(dir, 'imports')).catch(() => [])).toEqual([])
  })

  it('rejects a second concurrent import before it decodes', async () => {
    const dir = await makeDir()
    const payload = Buffer.from('first payload').toString('base64')
    const first = saveDroppedFile(dir, 'first.exe', payload)
    await expect(saveDroppedFile(dir, 'second.exe', payload)).rejects.toMatchObject({
      code: ERROR_CODES.JOB_LIMIT,
    })
    await expect(first).resolves.toMatchObject({ name: 'first.exe' })
    // The slot is released after the first import settles.
    await expect(saveDroppedFile(dir, 'third.exe', payload)).resolves.toMatchObject({
      name: 'third.exe',
    })
  })

  it('normalizes Windows trailing dots and reserved device names', async () => {
    const dir = await makeDir()
    const dotted = await saveDroppedFile(dir, 'report.exe.', 'AA==')
    expect(dotted.name).toBe('report.exe')
    expect(await readFile(dotted.path)).toBeInstanceOf(Buffer)
    const device = await saveDroppedFile(dir, 'CON.txt', 'AA==')
    expect(device.name).toBe('_CON.txt')
  })
})
