#!/usr/bin/env node
/**
 * Build entry: three esbuild passes.
 *   host   -> lib/host/index.js (Node ESM, node:* external)
 *   client -> lib/client.js      (browser IIFE calling window.__ModuleLoader__)
 *   cli    -> lib/cli.js         (Node ESM)
 */
import { build } from 'esbuild'
import { mkdir } from 'node:fs/promises'

const shared = {
  bundle: true,
  sourcemap: true,
  logLevel: 'info',
  legalComments: 'none',
}

await mkdir('lib/host', { recursive: true })

await build({
  ...shared,
  entryPoints: ['src/host/index.ts'],
  outfile: 'lib/host/index.js',
  platform: 'node',
  format: 'esm',
  target: 'node22',
  external: ['node:*'],
})

await build({
  ...shared,
  entryPoints: ['src/cli/index.ts'],
  outfile: 'lib/cli.js',
  platform: 'node',
  format: 'esm',
  target: 'node22',
  external: ['node:*'],
})

await build({
  ...shared,
  entryPoints: ['src/client/entry.ts'],
  outfile: 'lib/client.js',
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
})
