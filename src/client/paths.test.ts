import { describe, expect, it } from 'vitest'

import { parentDir } from './components.js'

describe('parentDir (file picker)', () => {
  it('returns the folder of a file path', () => {
    expect(parentDir('C:\\msys64\\usr\\bin\\ls.exe')).toBe('C:\\msys64\\usr\\bin')
  })

  it('accepts forward slashes and keeps the folder', () => {
    expect(parentDir('D:/samples/app.exe')).toBe('D:\\samples')
  })

  it('keeps a drive root intact', () => {
    expect(parentDir('C:\\')).toBe('C:\\')
    expect(parentDir('c:')).toBe('c:\\')
  })

  it('drops a trailing separator before cutting the last segment', () => {
    expect(parentDir('C:\\msys64\\usr\\bin\\')).toBe('C:\\msys64\\usr')
  })

  it('returns a bare folder name unchanged instead of an empty string', () => {
    expect(parentDir('samples')).toBe('samples')
  })
})
