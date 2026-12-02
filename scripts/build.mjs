#!/usr/bin/env node
/**
 * Build entry: three esbuild passes into a staging directory, then one atomic
 * directory swap. A failed or interrupted build never leaves a half-written
 * `lib/` behind.
 *
 *   host   -> lib/host/index.js (Node ESM, node:* external)
 *   client -> lib/client.js      (browser IIFE calling window.__ModuleLoader__)
 *   cli    -> lib/cli.js         (Node ESM)
 */
import { build } from 'esbuild'
import { existsSync } from 'node:fs'
import { mkdir, rename, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const pkgRoot = dirname(dirname(fileURLToPath(import.meta.url)))
const outDir = join(pkgRoot, 'lib')
const staging = join(pkgRoot, '.lib-staging')
const backup = join(pkgRoot, '.lib-backup')

const shared = {
  bundle: true,
  sourcemap: true,
  logLevel: 'info',
  legalComments: 'none',
}

const passes = [
  {
    entryPoints: [join(pkgRoot, 'src/host/index.ts')],
    outfile: join(staging, 'host/index.js'),
    platform: 'node',
    format: 'esm',
    target: 'node22',
    external: ['node:*'],
  },
  {
    entryPoints: [join(pkgRoot, 'src/cli/index.ts')],
    outfile: join(staging, 'cli.js'),
    platform: 'node',
    format: 'esm',
    target: 'node22',
    external: ['node:*'],
  },
  {
    entryPoints: [join(pkgRoot, 'src/client/entry.ts')],
    outfile: join(staging, 'client.js'),
    platform: 'browser',
    format: 'iife',
    target: 'es2022',
  },
]

await rm(staging, { recursive: true, force: true })
await rm(backup, { recursive: true, force: true })
await mkdir(join(staging, 'host'), { recursive: true })

try {
  for (const pass of passes) {
    await build({ ...shared, ...pass })
  }
  // Self-check before swapping: every declared export must point at a real file.
  for (const file of ['host/index.js', 'cli.js', 'client.js']) {
    if (!existsSync(join(staging, file))) throw new Error(`build did not produce ${file}`)
  }
  if (existsSync(outDir)) await rename(outDir, backup)
  try {
    await rename(staging, outDir)
  } catch (error) {
    if (existsSync(backup) && !existsSync(outDir)) await rename(backup, outDir)
    throw error
  }
  await rm(backup, { recursive: true, force: true })
} catch (error) {
  await rm(staging, { recursive: true, force: true })
  throw error
}

// Keep the old directory out of the way if a Windows process still holds it.
await rm(backup, { recursive: true, force: true }).catch(() => undefined)
