import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  countServerTools,
  mountMcpClient,
  resolveClientPath,
  unmountMcpClient,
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
  dataDir: 'C:/tmp/dsh-rea-test',
}

function ctxWith(options: {
  tools?: string[]
  views?: unknown[]
  plugin?: (plugin: unknown, config?: unknown) => unknown
}): MountContext {
  return {
    get(name: 'mcpManager' | 'tools') {
      if (name === 'mcpManager') return { list: () => options.views ?? [] }
      return { schemas: () => (options.tools ?? []).map(name => ({ name })) }
    },
    ...(options.plugin === undefined ? {} : { plugin: options.plugin }),
  } as unknown as MountContext
}

function makeProfile(withClient: boolean): { dir: string; entry?: string } {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-rea-profile-'))
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'profile' }))
  if (!withClient) return { dir }
  const pkg = join(dir, 'node_modules', '@deepseek-ai', 'dsh-mcp-client')
  mkdirSync(join(pkg, 'lib'), { recursive: true })
  writeFileSync(
    join(pkg, 'package.json'),
    JSON.stringify({
      name: '@deepseek-ai/dsh-mcp-client',
      version: '0.2.2-rc.5',
      type: 'module',
      main: 'lib/index.js',
      exports: './lib/index.js',
    }),
  )
  const entry = join(pkg, 'lib', 'index.js')
  writeFileSync(entry, 'export function apply() {}\n')
  return { dir, entry }
}

const tick = (ms = 30) => new Promise(resolve => setTimeout(resolve, ms))

async function waitFor(predicate: () => boolean, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (!predicate() && Date.now() < deadline) await tick(20)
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
  it('resolves the client through the profile node_modules', () => {
    const profile = makeProfile(true)
    try {
      const resolved = resolveClientPath({
        env: { DSH_PROFILE_DIR: profile.dir },
        argv: ['node'],
      })
      expect(resolved).toBe(profile.entry)
    } finally {
      rmSync(profile.dir, { recursive: true, force: true })
    }
  })

  it('falls back to the installation beside the launched script', () => {
    const profile = makeProfile(true)
    try {
      const script = join(profile.dir, 'bin.js')
      writeFileSync(script, '')
      const resolved = resolveClientPath({ env: {}, argv: ['node', script] })
      expect(resolved).toBe(profile.entry)
    } finally {
      rmSync(profile.dir, { recursive: true, force: true })
    }
  })

  it('returns undefined when neither profile nor installation provides the client', () => {
    const profile = makeProfile(false)
    try {
      const script = join(profile.dir, 'bin.js')
      writeFileSync(script, '')
      expect(
        resolveClientPath({ env: { DSH_PROFILE_DIR: profile.dir }, argv: ['node', script] }),
      ).toBeUndefined()
    } finally {
      rmSync(profile.dir, { recursive: true, force: true })
    }
  })
})

describe('mountMcpClient', () => {
  it('skips mounting when an external row already owns the name', () => {
    const state: MountState = { status: 'idle', generation: 0 }
    mountMcpClient(ctxWith({ views: [{ name: 'rea' }] }), baseConfig, state)
    expect(state.status).toBe('mounted')
  })

  it('fails cleanly when the client package is missing', () => {
    const state: MountState = { status: 'idle', generation: 0 }
    mountMcpClient(ctxWith({ plugin: () => undefined }), baseConfig, state, () => undefined)
    expect(state.status).toBe('failed')
    expect(state.error).toContain('MCP client not found')
  })

  it('mounts through ctx.plugin and disposes on unmount', async () => {
    const state: MountState = { status: 'idle', generation: 0 }
    const dispose = () => {}
    const plugin = (): { dispose: () => void } => ({ dispose })
    const profile = makeProfile(true)
    try {
      mountMcpClient(ctxWith({ plugin }), baseConfig, state, () => profile.entry)
      await waitFor(() => state.status !== 'mounting', 2000)
      expect(state.status).toBe('mounted')
      expect(state.dispose).toBeTypeOf('function')
      unmountMcpClient(state)
      expect(state.status).toBe('idle')
    } finally {
      rmSync(profile.dir, { recursive: true, force: true })
    }
  })

  it('injects provider variables into the child environment', async () => {
    const state: MountState = { status: 'idle', generation: 0 }
    let seen: { env?: Record<string, string> } | undefined
    const plugin = (_plugin: unknown, config?: unknown): { dispose: () => void } => {
      seen = config as { env?: Record<string, string> }
      return { dispose: () => {} }
    }
    const profile = makeProfile(true)
    try {
      mountMcpClient(
        ctxWith({ plugin }),
        baseConfig,
        state,
        () => profile.entry,
        () => ({ REA_JADX_MCP_JAR: 'D:/engines/jadx-all.jar' }),
      )
      await waitFor(() => state.status !== 'mounting', 2000)
      expect(seen?.env?.REA_JADX_MCP_JAR).toBe('D:/engines/jadx-all.jar')
      expect(seen?.env?.REA_MCP_TOOL_CATALOG_PROFILE).toBe('hot-cold')
      expect(seen?.env?.GHIDRA_INSTALL_DIR).toBe('D:/ghidra')
    } finally {
      rmSync(profile.dir, { recursive: true, force: true })
    }
  })

  it('never publishes a mount superseded by unmount', async () => {
    const state: MountState = { status: 'idle', generation: 0 }
    let pluginCalls = 0
    const profile = makeProfile(true)
    try {
      mountMcpClient(
        ctxWith({
          plugin: () => {
            pluginCalls += 1
            return { dispose: () => {} }
          },
        }),
        baseConfig,
        state,
        () => profile.entry,
      )
      unmountMcpClient(state)
      await tick(300)
      expect(pluginCalls).toBe(0)
      expect(state.status).toBe('idle')
    } finally {
      rmSync(profile.dir, { recursive: true, force: true })
    }
  })
})

