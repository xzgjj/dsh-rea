import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { DEFAULT_CONFIG } from '../host/config.js'
import { resolveCliConfig } from './config-load.js'

const tempDirs: string[] = []

function tempConfig(content: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-rea-cli-'))
  tempDirs.push(dir)
  const file = join(dir, 'config.json')
  writeFileSync(file, content)
  return file
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

describe('resolveCliConfig', () => {
  it('returns defaults with an empty environment', () => {
    expect(resolveCliConfig({ env: {} })).toEqual(DEFAULT_CONFIG)
  })

  it('applies environment variables', () => {
    const config = resolveCliConfig({
      env: { DSH_REA_NODE: 'D:/node.exe', DSH_REA_TIMEOUT_MS: '120000' },
    })
    expect(config.nodeExecutable).toBe('D:/node.exe')
    expect(config.jobTimeoutMs).toBe(120000)
  })

  it('applies the JSON file between env and overrides', () => {
    const file = tempConfig(JSON.stringify({ javaHome: 'D:/jdk-file', maxJobs: 3 }))
    const config = resolveCliConfig({
      file,
      env: { DSH_REA_JAVA_HOME: 'D:/jdk-env' },
      overrides: { maxJobs: 4 },
    })
    expect(config.javaHome).toBe('D:/jdk-env')
    expect(config.maxJobs).toBe(4)
  })

  it('rejects an unreadable or invalid config file', () => {
    expect(() => resolveCliConfig({ file: 'D:/does/not/exist.json', env: {} })).toThrow(/cannot read config file/)
    const bad = tempConfig('{ not json')
    expect(() => resolveCliConfig({ file: bad, env: {} })).toThrow(/not valid JSON/)
  })
})
