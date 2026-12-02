import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { DEFAULT_CONFIG, type ReaConfig } from './config.js'
import { probeRuntime, type RuntimeDeps } from './runtime.js'

const config: ReaConfig = { ...DEFAULT_CONFIG }

function fakeDeps(options: {
  files?: Record<string, string>
  nodeOutput?: { code: number; stdout: string }
}): RuntimeDeps {
  const files = options.files ?? {}
  const present = new Set<string>(Object.keys(files))
  return {
    async exists(path) {
      return present.has(path) || Object.keys(files).some(file => file.startsWith(`${path}\\`))
    },
    async readText(path) {
      return files[path]
    },
    async run() {
      const result = options.nodeOutput ?? { code: 0, stdout: 'v22.23.5\n' }
      return { ...result, stderr: '' }
    },
  }
}

const reaManifest = join(config.reaScript, '..', '..', 'package.json')
const ghidraProperties = join(config.ghidraHome, 'Ghidra', 'application.properties')
const javaExecutable = join(config.javaHome, 'bin', 'java.exe')
const javaRelease = join(config.javaHome, 'release')

const readyFiles: Record<string, string> = {
  [config.nodeExecutable]: '',
  [config.reaScript]: '#!/usr/bin/env node\n',
  [reaManifest]: JSON.stringify({ version: '7.0.0' }),
  [ghidraProperties]: 'application.name=Ghidra\napplication.version=12.2\n',
  [javaExecutable]: '',
  [javaRelease]: 'JAVA_VERSION="25.0.5.1"\n',
}

describe('probeRuntime', () => {
  it('reports a fully ready runtime', async () => {
    const info = await probeRuntime(config, fakeDeps({ files: readyFiles }))
    expect(info.nodeVersion).toBe('v22.23.5')
    expect(info.nodeCompatible).toBe(true)
    expect(info.reaInstalled).toBe(true)
    expect(info.reaVersion).toBe('7.0.0')
    expect(info.reaSupported).toBe(true)
    expect(info.ghidraPresent).toBe(true)
    expect(info.ghidraVersion).toBe('12.2')
    expect(info.javaPresent).toBe(true)
    expect(info.javaVersion).toBe('25.0.5.1')
  })

  it('marks an unsupported Node version incompatible', async () => {
    const info = await probeRuntime(
      config,
      fakeDeps({ files: readyFiles, nodeOutput: { code: 0, stdout: 'v26.8.1\n' } }),
    )
    expect(info.nodeCompatible).toBe(false)
  })

  it('treats a failed node probe as no version', async () => {
    const info = await probeRuntime(
      config,
      fakeDeps({ files: readyFiles, nodeOutput: { code: 1, stdout: '' } }),
    )
    expect(info.nodeVersion).toBeUndefined()
    expect(info.nodeCompatible).toBe(false)
  })

  it('reports missing REA, Ghidra and Java independently', async () => {
    const info = await probeRuntime(config, fakeDeps({ files: {} }))
    expect(info.reaInstalled).toBe(false)
    expect(info.reaVersion).toBeUndefined()
    expect(info.ghidraPresent).toBe(false)
    expect(info.javaPresent).toBe(false)
  })

  it('tolerates a malformed REA manifest', async () => {
    const files = {
      [config.nodeExecutable]: '',
      [config.reaScript]: '',
      [reaManifest]: 'not json',
    }
    const info = await probeRuntime(config, fakeDeps({ files }))
    expect(info.reaInstalled).toBe(true)
    expect(info.reaVersion).toBeUndefined()
    expect(info.reaSupported).toBe(false)
  })

  it('rejects an unsupported REA major version', async () => {
    const files = {
      ...readyFiles,
      [reaManifest]: JSON.stringify({ version: '6.1.0' }),
    }
    const info = await probeRuntime(config, fakeDeps({ files }))
    expect(info.reaVersion).toBe('6.1.0')
    expect(info.reaSupported).toBe(false)
  })
})
