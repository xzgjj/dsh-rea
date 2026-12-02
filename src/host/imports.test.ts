import { mkdtemp, readFile, rm } from 'node:fs/promises'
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
})
