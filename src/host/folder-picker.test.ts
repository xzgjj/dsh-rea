/**
 * Folder-picker fallback order and cancellation contract.
 *
 * The desktop Host must use the Harness directory seam; Electron is only the
 * compatibility path, and a plain Windows Node Host uses PowerShell last.
 */

import { describe, expect, it, vi } from 'vitest'

import { ERROR_CODES, ReaError } from '../shared/contract.js'
import { pickFolder, type ElectronDialogHost } from './folder-picker.js'

function electron(result: { canceled: boolean; filePaths: string[] }): ElectronDialogHost {
  return {
    dialog: {
      showOpenDialog: vi.fn(async () => result),
    },
    parentWindow: () => null,
  }
}

describe('pickFolder', () => {
  it('prefers the Harness native capability and passes an abort signal', async () => {
    const pick = vi.fn((signal: AbortSignal) => {
      void signal
      return Promise.resolve('D:\\workspace')
    })
    const loadElectron = vi.fn(() => electron({ canceled: false, filePaths: ['C:\\fallback'] }))
    const picked = await pickFolder('D:\\start', {
      directoryPicker: { capability: () => ({ kind: 'native', pick }) },
      loadElectron,
    })

    expect(picked).toBe('D:\\workspace')
    expect(loadElectron).not.toHaveBeenCalled()
    expect(pick).toHaveBeenCalledTimes(1)
    expect(pick.mock.calls[0]?.[0]).toBeInstanceOf(AbortSignal)
  })

  it('treats a canceled Harness dialog as a no-op', async () => {
    const picked = await pickFolder(undefined, {
      directoryPicker: { capability: () => ({ kind: 'native', pick: async () => null }) },
      loadElectron: () => electron({ canceled: false, filePaths: ['C:\\fallback'] }),
    })

    expect(picked).toBeNull()
  })

  it('falls back to Electron when the native picker throws', async () => {
    const picked = await pickFolder(undefined, {
      directoryPicker: {
        capability: () => ({ kind: 'native', pick: async () => { throw new Error('COM failure') } }),
      },
      loadElectron: () => electron({ canceled: false, filePaths: ['C:\\fallback'] }),
    })

    expect(picked).toBe('C:\\fallback')
  })

  it('falls back to Electron when the native capability itself throws', async () => {
    const picked = await pickFolder(undefined, {
      directoryPicker: {
        capability: () => { throw new Error('service not ready') },
      },
      loadElectron: () => electron({ canceled: false, filePaths: ['C:\\fallback'] }),
    })

    expect(picked).toBe('C:\\fallback')
  })

  it('uses the Electron dialog and honors cancellation', async () => {
    const picked = await pickFolder(undefined, {
      directoryPicker: { capability: () => ({ kind: 'browse' }) },
      loadElectron: () => electron({ canceled: true, filePaths: [] }),
    })

    expect(picked).toBeNull()
  })

  it('uses Windows PowerShell when neither Harness nor Electron can open a dialog', async () => {
    const runWindowsDialog = vi.fn(async () => 'D:\\chosen')
    const picked = await pickFolder(undefined, {
      loadElectron: () => null,
      platform: 'win32',
      runWindowsDialog,
    })

    expect(picked).toBe('D:\\chosen')
    expect(runWindowsDialog).toHaveBeenCalledWith(undefined)
  })

  it('reports PROVIDER_ERROR when no chooser exists on a non-Windows Host', async () => {
    await expect(
      pickFolder(undefined, { loadElectron: () => null, platform: 'linux' }),
    ).rejects.toMatchObject({ code: ERROR_CODES.PROVIDER_ERROR } satisfies Partial<ReaError>)
  })

  it('reports PROVIDER_ERROR when the Windows dialog command cannot start', async () => {
    await expect(
      pickFolder(undefined, {
        loadElectron: () => null,
        platform: 'win32',
        runWindowsDialog: async () => { throw new ReaError(ERROR_CODES.PROVIDER_ERROR, 'no powershell') },
      }),
    ).rejects.toMatchObject({ code: ERROR_CODES.PROVIDER_ERROR })
  })
})
