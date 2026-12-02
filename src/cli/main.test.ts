import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { ERROR_CODES, ReaError } from '../shared/contract.js'
import { exitCodeForError, packageRoot } from './main.js'

describe('CLI failure mapping', () => {
  it('maps target errors to exit 4', () => {
    expect(exitCodeForError(new ReaError(ERROR_CODES.INVALID_TARGET, 'bad target'))).toBe(4)
  })

  it('maps runtime errors to exit 3', () => {
    expect(exitCodeForError(new ReaError(ERROR_CODES.REA_NOT_INSTALLED, 'missing'))).toBe(3)
    expect(exitCodeForError(new ReaError(ERROR_CODES.ENGINE_MISSING, 'missing'))).toBe(3)
  })

  it('maps usage errors to exit 2 and runtime failures to exit 5', () => {
    expect(exitCodeForError(new ReaError(ERROR_CODES.INVALID_REQUEST, 'bad flag'))).toBe(2)
    expect(exitCodeForError(new ReaError(ERROR_CODES.PROVIDER_ERROR, 'tool failed'))).toBe(5)
    expect(exitCodeForError(new Error('escaped'))).toBe(5)
  })
})

describe('packageRoot', () => {
  it('anchors to the package manifest instead of cwd', () => {
    const sourceDir = dirname(fileURLToPath(import.meta.url))
    expect(packageRoot()).toBe(dirname(dirname(sourceDir)))
  })
})
