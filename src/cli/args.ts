/**
 * Minimal argv parser for the dsh-rea CLI.
 *
 * Supports `--flag`, `--key value`, `--key=value` and positionals. Command
 * specs decide which flags exist, so typos fail loudly instead of being
 * ignored.
 */

/** One parsed invocation. */
export interface ParsedArgs {
  command: string | undefined
  positionals: string[]
  flags: Record<string, string | true>
}

/** Flags that never consume the following token. */
const BOOLEAN_FLAGS: ReadonlySet<string> = new Set(['help', 'version', 'json'])

/**
 * Parse raw argv (without the node and script entries).
 *
 * @param argv - process argv slice.
 * @returns the command, positionals, and flags.
 */
export function parseArgs(argv: readonly string[]): ParsedArgs {
  const positionals: string[] = []
  const flags: Record<string, string | true> = {}
  let command: string | undefined

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]
    if (token === undefined) continue

    if (token.startsWith('--')) {
      const body = token.slice(2)
      const eq = body.indexOf('=')
      if (eq >= 0) {
        flags[body.slice(0, eq)] = body.slice(eq + 1)
        continue
      }
      if (BOOLEAN_FLAGS.has(body)) {
        flags[body] = true
        continue
      }
      const next = argv[index + 1]
      if (next !== undefined && !next.startsWith('--')) {
        flags[body] = next
        index += 1
      } else {
        flags[body] = true
      }
      continue
    }

    if (command === undefined) command = token
    else positionals.push(token)
  }

  return { command, positionals, flags }
}

/**
 * Read a string flag, rejecting non-string values.
 *
 * @param flags - parsed flags.
 * @param name - flag name without dashes.
 * @returns the value or undefined.
 * @throws Error when the flag is present without a value.
 */
export function stringFlag(
  flags: Record<string, string | true>,
  name: string,
): string | undefined {
  const value = flags[name]
  if (value === undefined) return undefined
  if (value === true) throw new Error(`--${name} requires a value`)
  return value
}
