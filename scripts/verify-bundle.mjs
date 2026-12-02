#!/usr/bin/env node
/**
 * Bundle integrity check used by `npm run verify` and CI.
 * Validates the manifest, packaged files, locales, icon and build outputs.
 * Exits non-zero with one line per failed check.
 */
import { readFile, stat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
const failures = []
const pass = (msg) => console.log(`  ok  ${msg}`)
const fail = (msg) => {
  failures.push(msg)
  console.error(`  FAIL ${msg}`)
}

async function checkFile(rel, label = rel) {
  const path = join(root, rel)
  if (!existsSync(path)) return fail(`${label} missing`)
  const info = await stat(path)
  if (!info.isFile()) return fail(`${label} is not a file`)
  if (info.size === 0) return fail(`${label} is empty`)
  pass(label)
  return info
}

const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))

for (const field of ['name', 'version', 'type', 'exports', 'files', 'dsh']) {
  if (pkg[field] === undefined) fail(`package.json missing "${field}"`)
}
if (pkg.type !== 'module') fail('package.json "type" must be "module"')
if (pkg.dsh?.bundle?.patch !== './cordis.patch.yml') fail('dsh.bundle.patch must be ./cordis.patch.yml')
if (pkg.dsh?.client?.platform !== 'web') fail('dsh.client.platform must be "web"')

for (const target of Object.values(pkg.exports ?? {})) {
  if (typeof target === 'string' && !target.includes('*')) await checkFile(target, `export ${target}`)
}

await checkFile('cordis.patch.yml')
await checkFile('bin/dsh-rea.mjs')
await checkFile('docs/CONTRACT.md')
await checkFile('docs/CLI.md')
await checkFile('docs/ROLLBACK.md')
await checkFile('locale/en.json')
await checkFile('locale/zh.json')

const icon = await checkFile('icon.svg')
if (icon && icon.size > 256 * 1024) fail('icon.svg exceeds 256 KiB')

for (const locale of ['en', 'zh']) {
  try {
    const dict = JSON.parse(await readFile(join(root, `locale/${locale}.json`), 'utf8'))
    if (typeof dict?.meta?.title !== 'string' || dict.meta.title.trim() === '') {
      fail(`locale/${locale}.json meta.title missing`)
    }
    if (typeof dict?.meta?.description !== 'string' || dict.meta.description.trim() === '') {
      fail(`locale/${locale}.json meta.description missing`)
    }
  } catch (error) {
    fail(`locale/${locale}.json is not valid JSON: ${error.message}`)
  }
}

const patch = await readFile(join(root, 'cordis.patch.yml'), 'utf8')
for (const id of ['rea-mcp', 'dsh-rea']) {
  if (!patch.includes(`id: ${id}`)) fail(`cordis.patch.yml missing row "${id}"`)
}
if (!patch.includes('@deepseek-ai/dsh-mcp-client')) fail('cordis.patch.yml missing mcp-client row')

if (failures.length > 0) {
  console.error(`\nverify-bundle: ${failures.length} failure(s)`)
  process.exit(1)
}
console.log('\nverify-bundle: all checks passed')
