import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  countServerTools,
  mountMcpClient,
  resolveClientPath,
  type MountContext,
  type MountState,
} from './mcp-mount.js'

const baseConfig = {
  engineRoot: 'D:/rea-engines',
  nodeExecutable: 'D:/n/node.exe',
  reaScript: 'D:/rea/rea.mjs',
  ghidraHome: 'D:/ghidra',
  javaHome: 'D:/jdk',
  mcpServerName: 'rea',
  jobTimeoutMs: 1000,
  maxJobs: 1,
  maxOutputChars: 1000,
}

function ctxWith(options: {
  tools?: string[]
  views?: unknown[]
  plugin?: (plugin: unknown, config?: unknown) => unknown
}): MountContext {
  return {
    get(name: 'mcpManager' | 'tools') {
      if (name === 'mcpManager') return { list: () => options.views ?? [] }
      return {
        schemas: () => (options.tools ?? []).map(name => ({ name })),
      }
    },
    ...(options.plugin === undefined ? {} : { plugin: options.plugin }),
  } as unknown as MountContext
}

function makeProfile(): { dir: string; client: string } {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-rea-profile-'))
  const lib = join(dir, 'node_modules', '@deepseek-ai', 'dsh-mcp-client', 'lib')
  mkdirSync(lib, { recursive: true })
  const client = join(lib, 'index.js')
  writeFileSync(client, 'export function apply() {}\n')
  return { dir, client }
}

function withProfileDir<T>(dir: string | undefined, run: () => T): T {
  const previous = process.env.DSH_PROFILE_DIR
  const previousHome = process.env.DSH_HOME
  const previousProfile = process.env.DSH_PROFILE
  if (dir === undefined) delete process.env.DSH_PROFILE_DIR
  else process.env.DSH_PROFILE_DIR = dir
  delete process.env.DSH_HOME
  delete process.env.DSH_PROFILE
  try {
    return run()
  } finally {
    if (previous === undefined) delete process.env.DSH_PROFILE_DIR
    else process.env.DSH_PROFILE_DIR = previous
    if (previousHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previousHome
    if (previousProfile === undefined) delete process.env.DSH_PROFILE
    else process.env.DSH_PROFILE = previousProfile
  }
}

describe('countServerTools', () => {
  it('counts only tools of the requested server', () => {
    const count = countServerTools(
      ctxWith({ tools: ['mcp__rea__binary_session', 'mcp__rea__discover_tools', 'mcp__other__x'] }),
      'rea',
    )
    expect(count).toBe(2)
  })
})

describe('resolveClientPath', () => {
  it('uses an explicit path first', () => {
    expect(resolveClientPath({ ...baseConfig, mcpClientPath: 'D:/custom/index.js' })).toBe(
      'D:/custom/index.js',
    )
  })

  it('resolves the client under DSH_PROFILE_DIR', () => {
    const profile = makeProfile()
    try {
      expect(withProfileDir(profile.dir, () => resolveClientPath(baseConfig))).toBe(profile.client)
    } finally {
      rmSync(profile.dir, { recursive: true, force: true })
    }
  })

  it('returns undefined when no candidate exists for an explicit missing path', () => {
    expect(resolveClientPath({ ...baseConfig, mcpClientPath: 'D:/missing/index.js' })).toBe(
      'D:/missing/index.js',
    )
  })
})

describe('mountMcpClient', () => {
  it('skips mounting when an external row already owns the name', () => {
    const state: MountState = { status: 'idle' }
    mountMcpClient(ctxWith({ views: [{ name: 'rea' }] }), baseConfig, state)
    expect(state.status).toBe('mounted')
  })

  it('fails cleanly when the client package is missing', () => {
    const state: MountState = { status: 'idle' }
    mountMcpClient(
      ctxWith({ plugin: () => undefined }),
      { ...baseConfig, mcpClientPath: 'D:/definitely-missing/index.js' },
      state,
    )
    expect(state.status).toBe('failed')
    expect(state.error).toContain('MCP client not found')
  })

  it('reports a host without ctx.plugin as failed', () => {
    const state: MountState = { status: 'idle' }
    const profile = makeProfile()
    try {
      withProfileDir(profile.dir, () => {
        mountMcpClient(ctxWith({}), baseConfig, state)
      })
    } finally {
      rmSync(profile.dir, { recursive: true, force: true })
    }
    expect(state.status).toBe('failed')
    expect(state.error).toContain('ctx.plugin')
  })
})
