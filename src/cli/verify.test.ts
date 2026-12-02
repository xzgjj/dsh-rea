import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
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
      name: 'dsh-rea',
      version: '0.1.0',
      type: 'module',
      exports: { '.': './lib/host/index.js', './client': './lib/client.js' },
      files: ['lib'],
      dsh: { bundle: { patch: './cordis.patch.yml' }, client: { platform: 'web' } },
    }),
  )
  write('cordis.patch.yml', "id: dsh-rea\nname: 'dsh-rea'\nmcpServerName: rea\n")
  write('locale/en.json', JSON.stringify({ meta: { title: 'REA', description: 'd' } }))
  write('locale/zh.json', JSON.stringify({ meta: { title: 'REA', description: 'd' } }))
  write('docs/CONTRACT.md', '# c')
  write('docs/CLI.md', '# cli')
  write('docs/ROLLBACK.md', '# rollback')
  write('docs/COMPAT.md', '# compat')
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
})
