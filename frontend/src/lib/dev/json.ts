import { assertTextSize, DevError } from './errors'

export type Indent = 0 | 2 | 4 | 'tab'

export interface JsonResult {
  output: string
  warnings: string[]
}

/** Line/column (1-based) for a character offset. */
export function positionOf(text: string, offset: number): { line: number; column: number } {
  const clamped = Math.max(0, Math.min(offset, text.length))
  let line = 1
  let last = -1
  for (let i = 0; i < clamped; i++) {
    if (text.charCodeAt(i) === 10) {
      line++
      last = i
    }
  }
  return { line, column: clamped - last }
}

/** Pull a position out of the different wording browsers use for JSON.parse errors. */
export function locate(
  message: string,
  text: string,
): { line: number; column: number } | undefined {
  const lc = /line (\d+) column (\d+)/i.exec(message)
  if (lc) return { line: Number(lc[1]), column: Number(lc[2]) }
  const pos = /position (\d+)/i.exec(message)
  if (pos) return positionOf(text, Number(pos[1]))
  return undefined
}

/** Integers beyond 2^53 and floats with more than 17 significant digits cannot survive JSON.parse. */
export function findPrecisionLoss(text: string): string[] {
  const found: string[] = []
  let i = 0
  while (i < text.length && found.length < 3) {
    const c = text[i] as string
    if (c === '"') {
      i++
      while (i < text.length && text[i] !== '"') i += text[i] === '\\' ? 2 : 1
      i++
    } else if (c === '-' || (c >= '0' && c <= '9')) {
      let j = i + 1
      while (j < text.length && /[0-9.eE+-]/.test(text[j] as string)) j++
      const tok = text.slice(i, j)
      if (/^-?\d+$/.test(tok)) {
        if (!Number.isSafeInteger(Number(tok))) found.push(tok)
      } else if (/^-?\d+\.\d+$/.test(tok)) {
        const digits = tok.replace(/^-?0*\.?0*/, '').replace('.', '')
        if (digits.length > 17) found.push(tok)
      }
      i = j
    } else i++
  }
  return found
}

function sortDeep(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortDeep)
  if (v !== null && typeof v === 'object') {
    // fromEntries defines own properties, so a "__proto__" key stays data instead of changing the prototype.
    return Object.fromEntries(
      Object.entries(v as Record<string, unknown>)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, x]) => [k, sortDeep(x)]),
    )
  }
  return v
}

export function parseJson(text: string): unknown {
  assertTextSize(text)
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  if (src.trim() === '') throw new DevError('Enter some JSON.')
  try {
    return JSON.parse(src)
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Invalid JSON.'
    const at = locate(msg, src)
    throw new DevError(
      at ? `Invalid JSON at line ${at.line}, column ${at.column}: ${msg}` : `Invalid JSON: ${msg}`,
      at?.line,
      at?.column,
    )
  }
}

/** Validate and pretty-print or minify JSON. Throws DevError with a location when invalid. */
export function formatJson(
  text: string,
  opts: { indent: Indent; sortKeys?: boolean } = { indent: 2 },
): JsonResult {
  const value = parseJson(text)
  const v = opts.sortKeys ? sortDeep(value) : value
  const space = opts.indent === 'tab' ? '\t' : opts.indent
  const warnings: string[] = []
  const lost = findPrecisionLoss(text)
  if (lost.length)
    warnings.push(
      `Number${lost.length > 1 ? 's' : ''} like ${lost[0]} cannot be represented exactly by JavaScript and ${lost.length > 1 ? 'were' : 'was'} rounded in the output.`,
    )
  warnings.push(
    ...(/(^|[^\\])"__proto__"/.test(text) ? ['The key "__proto__" is kept as ordinary data.'] : []),
  )
  return { output: JSON.stringify(v, null, space), warnings }
}
