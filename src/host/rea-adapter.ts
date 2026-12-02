/**
 * REA CLI adapter boundary.
 *
 * Everything that knows the REA command line lives here (and in
 * `src/shared/commands.ts`). Host services, the HTTP contract, and the
 * workbench UI never build CLI arguments, so a REA release that changes flags
 * or adds a command is adapted in this module only.
 *
 * Compatibility policy: docs/COMPAT.md.
 */

import { buildReaArgs, type AnalysisRequest } from '../shared/commands.js'

/** Bumped when the adapter's behavior or assumptions change. */
export const REA_ADAPTER_VERSION = 1

/** REA major versions this adapter is written and tested against. */
export const SUPPORTED_REA_MAJORS: readonly number[] = [7]

/**
 * Whether a REA version is inside the supported major range.
 *
 * @param version - `rea --version` text, or the package version.
 * @returns true when the major version is supported.
 */
export function isSupportedReaVersion(version: string | undefined): boolean {
  if (version === undefined || version === '') return false
  const major = Number.parseInt(version.split('.')[0] ?? '', 10)
  return Number.isInteger(major) && SUPPORTED_REA_MAJORS.includes(major)
}

/**
 * Build the CLI arguments for one analysis request.
 *
 * @param request - job request.
 * @returns arguments after the REA script path.
 */
export function buildReaCommandArgs(request: AnalysisRequest): string[] {
  return buildReaArgs(request)
}
