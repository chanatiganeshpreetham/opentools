/**
 * Pure regex helpers shared by the Find & replace and Regex tester tools. They run inside a Web Worker
 * (see regexRunner.ts) so that a catastrophic pattern can be terminated instead of freezing the tab.
 * The dialect is JavaScript (ECMAScript) regular expressions.
 */

export interface RegexRequest {
  pattern: string
  flags: string
  text: string
  /** Treat the pattern as literal text instead of a regular expression. */
  literal?: boolean
  wholeWord?: boolean
  /** When set, also compute the replaced text ($1, $&, $<name> work in regex mode only). */
  replacement?: string
  maxMatches?: number
}

export interface MatchInfo {
  index: number
  text: string
  groups: (string | null)[]
  named: Record<string, string>
}

export interface RegexResult {
  ok: true
  matches: MatchInfo[]
  /** Number of matches, even beyond maxMatches. */
  total: number
  truncated: boolean
  replaced?: string
}
export interface RegexFailure {
  ok: false
  message: string
}

export const MAX_PATTERN_CHARS = 10_000
export const DEFAULT_MAX_MATCHES = 5_000
const VALID_FLAGS = new Set(['g', 'i', 'm', 's', 'u', 'y', 'd', 'v'])

export function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Build the RegExp, or return a message describing why the pattern or flags are invalid. */
export function buildRegex(
  req: Pick<RegexRequest, 'pattern' | 'flags' | 'literal' | 'wholeWord'>,
): { ok: true; re: RegExp } | RegexFailure {
  if (req.pattern === '') return { ok: false, message: 'Enter something to search for.' }
  if (req.pattern.length > MAX_PATTERN_CHARS)
    return { ok: false, message: `The pattern is longer than ${MAX_PATTERN_CHARS} characters.` }
  const flagSet = new Set<string>()
  for (const f of req.flags) {
    if (!VALID_FLAGS.has(f)) return { ok: false, message: `Unknown flag "${f}".` }
    if (flagSet.has(f)) return { ok: false, message: `Flag "${f}" is repeated.` }
    flagSet.add(f)
  }
  flagSet.add('g')
  flagSet.delete('y') // sticky would only match at one position
  let source = req.literal ? escapeRegex(req.pattern) : req.pattern
  if (req.wholeWord) {
    flagSet.add('u')
    flagSet.delete('v')
    source = `(?<![\\p{L}\\p{N}_])(?:${source})(?![\\p{L}\\p{N}_])`
  }
  try {
    return { ok: true, re: new RegExp(source, [...flagSet].join('')) }
  } catch (e) {
    return {
      ok: false,
      message: e instanceof SyntaxError ? e.message : 'Invalid regular expression.',
    }
  }
}

export function runRegex(req: RegexRequest): RegexResult | RegexFailure {
  const built = buildRegex(req)
  if (!built.ok) return built
  const max = req.maxMatches ?? DEFAULT_MAX_MATCHES
  const matches: MatchInfo[] = []
  let total = 0
  for (const m of req.text.matchAll(built.re)) {
    total++
    if (matches.length < max)
      matches.push({
        index: m.index,
        text: m[0],
        groups: m.slice(1).map((g) => g ?? null),
        named: { ...(m.groups ?? {}) },
      })
  }
  const result: RegexResult = { ok: true, matches, total, truncated: total > matches.length }
  if (req.replacement !== undefined) {
    // In literal mode the replacement is literal too: "$" must not start a substitution.
    const rep = req.literal ? req.replacement.replace(/\$/g, '$$$$') : req.replacement
    result.replaced = req.text.replace(built.re, rep)
  }
  return result
}
