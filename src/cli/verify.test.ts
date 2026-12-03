import { mkdtempSync, mkdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { allPassed, verifyBundle } from './verify.js'
const tempDirs: string[] = []

function makeBundle(options: { withIcon?: boolean; withLib?: boolean } = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'dsh-rea-verify-'))
  tempDirs.push(root)
  const write = (rel: string, content: string): void => {
    const path = join(root, rel)
    mkdirSync(join(path, '..'), { recursive: true })
    writeFileSync(path, content)
  }
  write(
    'package.json',
    JSON.stringify({
      name: 'dsh-rea-studio',
      version: '0.1.0',
      type: 'module',
      exports: { '.': './lib/host/index.js', './client': './lib/client.js' },
      files: ['lib'],
      dsh: { bundle: { patch: './cordis.patch.yml' }, client: { platform: 'web' } },
    }),
  )
  write('cordis.patch.yml', "id: dsh-rea\nname: 'dsh-rea-studio'\nmcpServerName: rea\n")
  write('locale/en.json', JSON.stringify({ meta: { title: 'REA', description: 'd' } }))
  write('locale/zh.json', JSON.stringify({ meta: { title: 'REA', description: 'd' } }))
  write('docs/CLI.md', '# cli')
  write('docs/testing.md', '# testing')
  write('docs/CONTRACT.md', '# contract\n\nCONTRACT_VERSION = 8')
  write('CHANGELOG.md', '## [0.1.0] - 2026-01-01\n\n- initial')
  write('bin/dsh-rea.mjs', '#!/usr/bin/env node\n')
  if (options.withIcon !== false) write('icon.svg', '<svg/>')
  if (options.withLib !== false) {
    write('lib/host/index.js', 'export {}')
    write('lib/client.js', '')
    write('lib/cli.js', '')
  }
  return root
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

describe('verifyBundle', () => {
  it('passes for a complete bundle', async () => {
    const checks = await verifyBundle(makeBundle(), true)
    expect(allPassed(checks)).toBe(true)
  })

  it('reports a missing icon and a missing build output', async () => {
    const checks = await verifyBundle(makeBundle({ withIcon: false, withLib: false }), true)
    expect(allPassed(checks)).toBe(false)
    expect(checks.find(c => c.name === 'icon.svg exists')?.ok).toBe(false)
    expect(checks.find(c => c.name === 'lib/cli.js built')?.ok).toBe(false)
  })

  it('skips build checks when requireBuild is false', async () => {
    const checks = await verifyBundle(makeBundle({ withLib: false }), false)
    expect(checks.filter(check => !check.ok)).toEqual([])
  })

  it('fails when the built bundle is older than the source', async () => {
    const root = makeBundle()
    mkdirSync(join(root, 'src'), { recursive: true })
    writeFileSync(join(root, 'src/a.ts'), 'export {}')
    const past = new Date(Date.now() - 60_000)
    for (const file of ['lib/host/index.js', 'lib/client.js', 'lib/cli.js']) {
      utimesSync(join(root, file), past, past)
    }
    const checks = await verifyBundle(root, true)
    expect(checks.find(check => check.name === 'lib is fresh')?.ok).toBe(false)
  })

  it('ignores newer test files when checking build freshness', async () => {
    const root = makeBundle()
    mkdirSync(join(root, 'src'), { recursive: true })
    writeFileSync(join(root, 'src/a.ts'), 'export {}')
    const past = new Date(Date.now() - 60_000)
    utimesSync(join(root, 'src/a.ts'), past, past)
    writeFileSync(join(root, 'src/a.test.ts'), 'test')
    const checks = await verifyBundle(root, true)
    expect(checks.find(check => check.name === 'lib is fresh')?.ok).toBe(true)
  })

  it('fails when the locale dictionaries have different keys', async () => {
    const root = makeBundle()
    writeFileSync(
      join(root, 'locale/zh.json'),
      JSON.stringify({ meta: { title: 'REA', description: 'd' }, extra: 'only zh' }),
    )
    const checks = await verifyBundle(root, true)
    expect(checks.find(check => check.name === 'locale en/zh keys match')?.ok).toBe(false)
  })

  it('fails when the CHANGELOG version drifts from package.json', async () => {
    const root = makeBundle()
    writeFileSync(join(root, 'CHANGELOG.md'), '## [0.2.0] - 2026-01-01\n')
    const checks = await verifyBundle(root, true)
    expect(checks.find(check => check.name === 'version matches CHANGELOG')?.ok).toBe(false)
  })

  it('fails when the CHANGELOG has no version heading', async () => {
    const root = makeBundle()
    writeFileSync(join(root, 'CHANGELOG.md'), '# changelog\n')
    const checks = await verifyBundle(root, true)
    expect(checks.find(check => check.name === 'version matches CHANGELOG')?.ok).toBe(false)
  })
})
