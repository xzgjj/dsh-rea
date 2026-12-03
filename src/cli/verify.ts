/**
 * Bundle integrity checks shared by `npm run verify` and `dsh-rea verify`.
 *
 * Each check is independent so the CLI can print every failure instead of
 * stopping at the first one.
 */

import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'

/** Result of one bundle check. */
export interface BundleCheck {
  name: string
  ok: boolean
  detail?: string
}

const REQUIRED_DOCS = ['docs/CLI.md', 'docs/testing.md', 'docs/CONTRACT.md', 'CHANGELOG.md']
const BUILD_OUTPUTS = ['lib/host/index.js', 'lib/client.js', 'lib/cli.js']

async function readJson(path: string): Promise<unknown> {
  return JSON.parse(await readFile(path, 'utf8'))
}

async function fileInfo(path: string): Promise<{ exists: boolean; size: number }> {
  try {
    const info = await stat(path)
    return { exists: info.isFile(), size: info.size }
  } catch {
    return { exists: false, size: 0 }
  }
}

/**
 * Verify the bundle rooted at `root`.
 *
 * @param root - package directory.
 * @param requireBuild - when true, `lib/` outputs must exist (CI runs after build).
 * @returns one entry per check.
 */
export async function verifyBundle(root: string, requireBuild = true): Promise<BundleCheck[]> {
  const checks: BundleCheck[] = []
  const add = (name: string, ok: boolean, detail?: string): void => {
    checks.push(detail === undefined ? { name, ok } : { name, ok, detail })
  }

  let manifest: Record<string, unknown> | undefined
  try {
    const parsed = await readJson(join(root, 'package.json'))
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      manifest = parsed as Record<string, unknown>
    }
  } catch {
    manifest = undefined
  }
  add('package.json parses', manifest !== undefined)

  if (manifest !== undefined) {
    for (const field of ['name', 'version', 'type', 'exports', 'files', 'dsh']) {
      add(`manifest.${field}`, manifest[field] !== undefined)
    }
    add('manifest.type is module', manifest.type === 'module')
    const dsh = manifest.dsh as { bundle?: { patch?: unknown }; client?: { platform?: unknown } } | undefined
    add('manifest.dsh.bundle.patch', dsh?.bundle?.patch === './cordis.patch.yml')
    add('manifest.dsh.client.platform is web', dsh?.client?.platform === 'web')

    // Release version consistency: package.json is the source of truth and the
    // newest CHANGELOG heading must agree, otherwise `npm publish` and the
    // changelog describe different releases.
    if (typeof manifest.version === 'string') {
      const changelog = await readFile(join(root, 'CHANGELOG.md'), 'utf8').catch(() => '')
      const top = /^##\s*\[?([0-9]+(?:\.[0-9]+){2})\]?/m.exec(changelog)?.[1]
      add(
        'version matches CHANGELOG',
        top === manifest.version,
        top === undefined ? 'no versioned CHANGELOG heading' : `changelog ${top} vs package ${manifest.version}`,
      )
    }

    const exportsMap = manifest.exports as Record<string, unknown> | undefined
    for (const [key, target] of Object.entries(exportsMap ?? {})) {
      if (typeof target !== 'string' || target.includes('*')) continue
      if (!requireBuild && (target.startsWith('lib/') || target.startsWith('./lib/'))) continue
      const info = await fileInfo(join(root, target))
      add(`export ${key} -> ${target}`, info.exists)
    }

    const files = manifest.files
    if (Array.isArray(files)) {
      for (const entry of files) {
        if (typeof entry !== 'string' || entry.includes('*')) continue
        if (!requireBuild && (entry === 'lib' || entry.startsWith('lib/'))) continue
        const info = await stat(join(root, entry)).catch(() => undefined)
        add(`files contains ${entry}`, info !== undefined)
      }
    }
  }

  const patch = await fileInfo(join(root, 'cordis.patch.yml'))
  add('cordis.patch.yml exists', patch.exists)
  if (patch.exists) {
    const text = await readFile(join(root, 'cordis.patch.yml'), 'utf8')
    add('patch registers dsh-rea', text.includes('id: dsh-rea'))
    add('patch configures mcpServerName', text.includes('mcpServerName:'))
  }

  for (const doc of REQUIRED_DOCS) {
    add(`${doc} exists`, (await fileInfo(join(root, doc))).exists)
  }
  add('bin/dsh-rea.mjs exists', (await fileInfo(join(root, 'bin/dsh-rea.mjs'))).exists)

  const dictionaries: Record<string, Record<string, unknown>> = {}
  for (const locale of ['en', 'zh']) {
    let ok = false
    try {
      const dict = (await readJson(join(root, `locale/${locale}.json`))) as Record<string, unknown> & {
        meta?: { title?: unknown; description?: unknown }
      }
      dictionaries[locale] = dict
      ok =
        typeof dict.meta?.title === 'string' &&
        dict.meta.title.trim() !== '' &&
        typeof dict.meta?.description === 'string' &&
        dict.meta.description.trim() !== ''
    } catch {
      ok = false
    }
    add(`locale/${locale}.json meta`, ok)
  }
  if (dictionaries.en !== undefined && dictionaries.zh !== undefined) {
    const enKeys = new Set(flattenKeys(dictionaries.en))
    const zhKeys = new Set(flattenKeys(dictionaries.zh))
    const missing = [
      ...[...enKeys].filter(key => !zhKeys.has(key)),
      ...[...zhKeys].filter(key => !enKeys.has(key)),
    ]
    add('locale en/zh keys match', missing.length === 0, missing.slice(0, 8).join(', ') || undefined)
  }

  const icon = await fileInfo(join(root, 'icon.svg'))
  add('icon.svg exists', icon.exists)
  add('icon.svg within 256 KiB', icon.exists && icon.size <= 256 * 1024)

  if (requireBuild) {
    for (const output of BUILD_OUTPUTS) {
      add(`${output} built`, (await fileInfo(join(root, output))).exists)
    }
    const sourceRoot = join(root, 'src')
    const sourceLatest = await newestMtime(sourceRoot).catch(() => undefined)
    if (sourceLatest !== undefined) {
      const outputTimes = await Promise.all(
        BUILD_OUTPUTS.map(async output => ({
          output,
          mtime: await mtimeOf(join(root, output)).catch(() => 0),
        })),
      )
      const stale = outputTimes.filter(entry => entry.mtime < sourceLatest.mtime)
      add(
        'lib is fresh',
        stale.length === 0,
        stale.length === 0
          ? undefined
          : `${stale.map(entry => entry.output).join(', ')} older than ${sourceLatest.file}`,
      )
    }
  }

  return checks
}

/** Flatten a nested locale dictionary into dotted keys. */
function flattenKeys(value: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(value).flatMap(([key, child]) => {
    const path = prefix === '' ? key : `${prefix}.${key}`
    if (typeof child === 'object' && child !== null && !Array.isArray(child)) {
      return flattenKeys(child as Record<string, unknown>, path)
    }
    return [path]
  })
}

/** Newest file under a directory tree; undefined when the tree is absent. */
async function newestMtime(dir: string): Promise<{ file: string; mtime: number } | undefined> {
  let newest: { file: string; mtime: number } | undefined
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
  for (const entry of entries) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      const child = await newestMtime(path)
      if (child !== undefined && (newest === undefined || child.mtime > newest.mtime)) newest = child
      continue
    }
    // Test files are source-only and do not affect the shipped bundle.
    if (entry.name.endsWith('.test.ts')) continue
    const mtime = await mtimeOf(path)
    if (newest === undefined || mtime > newest.mtime) newest = { file: path, mtime }
  }
  return newest
}

async function mtimeOf(path: string): Promise<number> {
  return (await stat(path)).mtimeMs
}

/**
 * Whether every check passed.
 *
 * @param checks - result of {@link verifyBundle}.
 */
export function allPassed(checks: readonly BundleCheck[]): boolean {
  return checks.every(check => check.ok)
}
