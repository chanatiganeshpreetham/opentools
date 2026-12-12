export type SortMode = 'alpha' | 'numeric' | 'natural' | 'length'

export interface SortOptions {
  mode: SortMode
  descending?: boolean
  ignoreCase?: boolean
  /** Compare by UTF-16 code units (like `LC_ALL=C sort`) instead of locale rules. */
  codeUnits?: boolean
  locale?: string
}

export function splitLines(text: string): string[] {
  if (text === '') return []
  const lines = text.split(/\r\n|\r|\n/u)
  if (lines[lines.length - 1] === '') lines.pop() // a trailing newline does not add an empty line
  return lines
}

export const joinLines = (lines: string[]) => lines.join('\n')

/** Leading decimal number of a line (like `sort -n`): optional spaces, sign, digits, optional fraction. */
export function leadingNumber(line: string): number | null {
  const m = /^\s*([+-]?(?:\d+\.?\d*|\.\d+))/u.exec(line)
  return m ? Number(m[1]) : null
}

function collator(o: SortOptions): Intl.Collator {
  return new Intl.Collator(o.locale || undefined, {
    sensitivity: o.ignoreCase ? 'accent' : 'variant',
    numeric: o.mode === 'natural',
  })
}

/** Stable sort. Numeric mode puts lines without a leading number last, in their original order. */
export function sortLines(lines: string[], o: SortOptions): string[] {
  const dir = o.descending ? -1 : 1
  const indexed = lines.map((line, i) => ({ line, i }))
  let cmp: (a: { line: string; i: number }, b: { line: string; i: number }) => number
  if (o.mode === 'numeric') {
    const nums = new Map(indexed.map((x) => [x.i, leadingNumber(x.line)]))
    cmp = (a, b) => {
      const x = nums.get(a.i) ?? null
      const y = nums.get(b.i) ?? null
      if (x === null && y === null) return 0
      if (x === null) return 1 // not reversed by "descending": non-numeric lines stay last
      if (y === null) return -1
      return (x - y) * dir
    }
  } else if (o.mode === 'length') {
    cmp = (a, b) => (Array.from(a.line).length - Array.from(b.line).length) * dir
  } else if (o.codeUnits) {
    const key = (s: string) => (o.ignoreCase ? s.toLowerCase() : s)
    cmp = (a, b) => {
      const x = key(a.line)
      const y = key(b.line)
      return (x < y ? -1 : x > y ? 1 : 0) * dir
    }
  } else {
    const c = collator(o)
    cmp = (a, b) => c.compare(a.line, b.line) * dir
  }
  return indexed.sort((a, b) => cmp(a, b) || a.i - b.i).map((x) => x.line)
}

export function reverseLines(lines: string[]): string[] {
  return [...lines].reverse()
}

/** Uniform random integer in [0, n) without modulo bias (rejection sampling). */
export function randomBelow(
  n: number,
  rand: (buf: Uint32Array) => void = (b) => crypto.getRandomValues(b),
): number {
  if (n <= 1) return 0
  const limit = Math.floor(0x1_0000_0000 / n) * n
  const buf = new Uint32Array(1)
  for (;;) {
    rand(buf)
    const v = buf[0] ?? 0
    if (v < limit) return v % n
  }
}

/** Fisher-Yates shuffle with a cryptographic random source. */
export function shuffleLines(lines: string[], rand?: (buf: Uint32Array) => void): string[] {
  const a = [...lines]
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomBelow(i + 1, rand)
    const tmp = a[i] as string
    a[i] = a[j] as string
    a[j] = tmp
  }
  return a
}

export interface DedupeOptions {
  ignoreCase?: boolean
  trim?: boolean
  /** Keep the first (default) or last occurrence. */
  keep?: 'first' | 'last'
}

export function dedupeLines(
  lines: string[],
  o: DedupeOptions = {},
): { lines: string[]; removed: number } {
  const key = (l: string) => {
    let k = l.normalize('NFC')
    if (o.trim) k = k.trim()
    if (o.ignoreCase) k = k.toLowerCase()
    return k
  }
  const keys = lines.map(key)
  const keepIdx = new Set<number>()
  const seen = new Set<string>()
  const order = lines.map((_, i) => (o.keep === 'last' ? lines.length - 1 - i : i))
  for (const i of order) {
    const k = keys[i] as string
    if (!seen.has(k)) {
      seen.add(k)
      keepIdx.add(i)
    }
  }
  const out = lines.filter((_, i) => keepIdx.has(i))
  return { lines: out, removed: lines.length - out.length }
}

export const removeEmptyLines = (lines: string[], whitespaceCounts = true) =>
  lines.filter((l) => (whitespaceCounts ? l.trim() !== '' : l !== ''))

export const trimLines = (lines: string[], side: 'both' | 'start' | 'end' = 'both') =>
  lines.map((l) => (side === 'both' ? l.trim() : side === 'start' ? l.trimStart() : l.trimEnd()))

export const addAffix = (lines: string[], prefix: string, suffix: string) =>
  lines.map((l) => prefix + l + suffix)

export function numberLines(lines: string[], start = 1, sep = '. '): string[] {
  return lines.map((l, i) => `${start + i}${sep}${l}`)
}

export const joinWith = (lines: string[], delimiter: string) => lines.join(delimiter)

export function splitBy(text: string, delimiter: string): string[] {
  if (delimiter === '') return Array.from(text)
  return text.split(delimiter)
}
