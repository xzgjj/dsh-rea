import { describe, expect, it } from 'vitest'

import { providerStatuses, providersFilePath, resolveProviders, isAbsolutePath } from './providers.js'

const dataDir = 'C:/tmp/dsh-rea'

function readFile(text: string | undefined): () => string | undefined {
  return () => text
}

describe('resolveProviders', () => {
  it('prefers the process environment over providers.json', () => {
    const result = resolveProviders({
      env: { REA_JADX_MCP_JAR: 'D:/env/jadx.jar' },
      dataDir,
      readText: readFile(JSON.stringify({ REA_JADX_MCP_JAR: 'D:/file/jadx.jar' })),
    })
    expect(result.settings).toContainEqual({
      id: 'jadx',
      envVariable: 'REA_JADX_MCP_JAR',
      value: 'D:/env/jadx.jar',
      source: 'environment',
    })
  })

  it('fills gaps from providers.json and keeps the row config last', () => {
    const { settings, env } = resolveProviders({
      env: {},
      dataDir,
      defaults: { GHIDRA_INSTALL_DIR: 'D:/ghidra', JAVA_HOME: 'D:/jdk' },
      readText: readFile(
        JSON.stringify({
          REA_ADB_PATH: 'D:/platform-tools/adb.exe',
          JAVA_HOME: 'D:/jdk-file',
        }),
      ),
    })
    expect(env.REA_ADB_PATH).toBe('D:/platform-tools/adb.exe')
    expect(env.JAVA_HOME).toBe('D:/jdk-file')
    expect(env.GHIDRA_INSTALL_DIR).toBe('D:/ghidra')
    expect(settings.find(item => item.id === 'ghidra')?.source).toBe('config')
    expect(settings.find(item => item.id === 'adb')?.source).toBe('file')
  })

  it('forwards REA_* knobs this module does not own', () => {
    const { env } = resolveProviders({
      env: { REA_JADX_HEAP_MIB: '4096', REA_MCP_TOOL_CATALOG_PROFILE: 'hot-cold' },
      dataDir,
      readText: readFile(undefined),
    })
    expect(env.REA_JADX_HEAP_MIB).toBe('4096')
    expect(env.REA_MCP_TOOL_CATALOG_PROFILE).toBe('hot-cold')
  })

  it('drops relative provider paths instead of passing them to REA', () => {
    const { env, rejected, settings } = resolveProviders({
      env: { REA_APKTOOL_COMMAND: 'tools/apktool.cmd', REA_JADX_MCP_JAR: 'D:/env/jadx.jar' },
      dataDir,
      defaults: { GHIDRA_INSTALL_DIR: 'D:/ghidra' },
      readText: readFile(JSON.stringify({ REA_ADB_PATH: 'platform-tools/adb.exe' })),
    })
    expect(env.REA_APKTOOL_COMMAND).toBeUndefined()
    expect(env.REA_ADB_PATH).toBeUndefined()
    expect(settings.map(item => item.id)).toEqual(['ghidra', 'jadx'])
    expect(rejected).toContainEqual({
      key: 'REA_ADB_PATH',
      reason: 'must be an absolute path',
    })
  })

  it('rejects unknown keys and non-string values', () => {
    const { rejected } = resolveProviders({
      env: {},
      dataDir,
      readText: readFile(JSON.stringify({ REA_NOT_A_PROVIDER: 'D:/x', REA_KUNA_COMMAND: 3 })),
    })
    expect(rejected.map(item => item.key)).toEqual(['REA_NOT_A_PROVIDER', 'REA_KUNA_COMMAND'])
  })

  it('survives a missing or corrupt providers.json', () => {
    expect(
      resolveProviders({ env: {}, dataDir, readText: readFile(undefined) }).settings,
    ).toEqual([])
    const corrupt = resolveProviders({ env: {}, dataDir, readText: readFile('{oops') })
    expect(corrupt.rejected).toEqual([{ key: 'providers.json', reason: 'must be valid JSON' }])
  })

  it('names the settings file inside the data directory', () => {
    expect(providersFilePath('C:/data')).toMatch(/providers\.json$/)
  })

  it('recognises absolute Windows and POSIX paths', () => {
    expect(isAbsolutePath('D:\\engines\\adb.exe')).toBe(true)
    expect(isAbsolutePath('/usr/local/bin/adb')).toBe(true)
    expect(isAbsolutePath('engines/adb.exe')).toBe(false)
  })
})

describe('providerStatuses', () => {
  it('marks a configured provider installed only when the path exists', () => {
    const statuses = providerStatuses({
      env: { REA_ADB_PATH: 'D:/platform-tools/adb.exe' },
      dataDir,
      readText: readFile(undefined),
      exists: path => path === 'D:/platform-tools/adb.exe',
    })
    expect(statuses.find(row => row.id === 'adb')).toEqual({
      id: 'adb',
      envVariable: 'REA_ADB_PATH',
      value: 'D:/platform-tools/adb.exe',
      source: 'environment',
      installed: true,
    })
    expect(statuses.find(row => row.id === 'jadx')).toEqual({
      id: 'jadx',
      envVariable: 'REA_JADX_MCP_JAR',
      installed: false,
    })
  })
})
