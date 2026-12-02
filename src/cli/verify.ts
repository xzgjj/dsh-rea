/**
 * Bundle integrity checks shared by `npm run verify` and `dsh-rea verify`.
 *
 * Each check is independent so the CLI can print every failure instead of
 * stopping at the first one.
 */

import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'

/** Result of one bundle check. */
export interface BundleCheck {
  name: string
  ok: boolean
  detail?: string
}

const REQUIRED_DOCS = ['docs/CONTRACT.md', 'docs/CLI.md', 'docs/ROLLBACK.md']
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

    const exportsMap = manifest.exports as Record<string, unknown> | undefined
    for (const [key, target] of Object.entries(exportsMap ?? {})) {
      if (typeof target !== 'string' || target.includes('*')) continue
      if (!requireBuild && (target.startsWith('lib/') || target.startsWith('./lib/'))) continue
      const info = await fileInfo(join(root, target))
      add(`export ${key} -> ${target}`, info.exists)
    }
  }

  const patch = await fileInfo(join(root, 'cordis.patch.yml'))
  add('cordis.patch.yml exists', patch.exists)
  if (patch.exists) {
    const text = await readFile(join(root, 'cordis.patch.yml'), 'utf8')
    add('patch registers rea-mcp', text.includes('id: rea-mcp'))
    add('patch registers dsh-rea', text.includes('id: dsh-rea'))
    add('patch uses mcp-client', text.includes('@deepseek-ai/dsh-mcp-client'))
  }

  for (const doc of REQUIRED_DOCS) {
    add(`${doc} exists`, (await fileInfo(join(root, doc))).exists)
  }
  add('bin/dsh-rea.mjs exists', (await fileInfo(join(root, 'bin/dsh-rea.mjs'))).exists)

  for (const locale of ['en', 'zh']) {
    let ok = false
    try {
      const dict = (await readJson(join(root, `locale/${locale}.json`))) as {
        meta?: { title?: unknown; description?: unknown }
      }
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

  const icon = await fileInfo(join(root, 'icon.svg'))
  add('icon.svg exists', icon.exists)
  add('icon.svg within 256 KiB', icon.exists && icon.size <= 256 * 1024)

  if (requireBuild) {
    for (const output of BUILD_OUTPUTS) {
      add(`${output} built`, (await fileInfo(join(root, output))).exists)
    }
  }

  return checks
}

/**
 * Whether every check passed.
 *
 * @param checks - result of {@link verifyBundle}.
 */
export function allPassed(checks: readonly BundleCheck[]): boolean {
  return checks.every(check => check.ok)
}
