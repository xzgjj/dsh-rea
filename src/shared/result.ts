/**
 * Normalize REA CLI JSON into the text the workbench shows.
 *
 * REA returns an Evidence document whose shape differs per command: overview
 * results carry `normalized_result` facts, decompilation carries pseudocode
 * text. The extractor tolerates both and never throws; unparsable output is
 * returned verbatim.
 */

/** Result of parsing one CLI stdout payload. */
export interface ParsedOutput {
  text: string
  provider?: string
}

const TEXT_KEYS = ['pseudocode', 'text', 'decompiled', 'code', 'summary', 'overview'] as const

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Parse REA stdout.
 *
 * @param raw - captured stdout.
 * @returns the display text and, when present, the provider name.
 */
export function parseReaOutput(raw: string): ParsedOutput {
  const trimmed = raw.trim()
  if (trimmed === '') return { text: '' }
  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return { text: raw }
  }
  const text = extractText(parsed, 0)
  const provider = readProvider(parsed)
  return provider === undefined ? { text } : { text, provider }
}

function readProvider(value: unknown): string | undefined {
  if (!isRecord(value)) return undefined
  const direct = value.provider
  if (isRecord(direct)) {
    const name = direct.name ?? direct.id
    if (typeof name === 'string' && name !== '') return name
  }
  const profile = value.analysis_profile
  if (isRecord(profile) && isRecord(profile.provider)) {
    const name = profile.provider.name ?? profile.provider.id
    if (typeof name === 'string' && name !== '') return name
  }
  return undefined
}

function extractText(value: unknown, depth: number): string {
  if (typeof value === 'string') return value
  if (!isRecord(value) || depth > 6) return printable(value)
  const normalized = value.normalized_result
  if (typeof normalized === 'string') return normalized
  const fromNormalized = pickText(normalized, depth + 1)
  if (fromNormalized !== undefined) return fromNormalized
  const raw = value.raw_result
  if (typeof raw === 'string') return raw
  const fromRaw = pickText(raw, depth + 1)
  if (fromRaw !== undefined) return fromRaw
  for (const key of TEXT_KEYS) {
    const candidate = value[key]
    if (typeof candidate === 'string' && candidate !== '') return candidate
  }
  return printable(value)
}

function pickText(value: unknown, depth: number): string | undefined {
  if (typeof value === 'string') return value
  if (!isRecord(value) || depth > 6) return undefined
  for (const key of TEXT_KEYS) {
    const candidate = value[key]
    if (typeof candidate === 'string' && candidate !== '') return candidate
  }
  return undefined
}

function printable(value: unknown): string {
  if (value === undefined) return ''
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}
