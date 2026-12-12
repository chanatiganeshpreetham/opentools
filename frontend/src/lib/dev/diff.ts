import { assertTextSize, DevError } from './errors'

export interface DiffOp {
  type: 'equal' | 'add' | 'del'
  text: string
  /** 1-based line numbers in the original / changed text (undefined where the line does not exist). */
  a?: number
  b?: number
}

export interface DiffOptions {
  ignoreWhitespace?: boolean
  ignoreCase?: boolean
}

export const MAX_DIFF_CHANGES = 2000

/** Split into lines; a final line break does not create an extra empty line. */
export function splitLines(text: string): string[] {
  if (text === '') return []
  const lines = text.split(/\r\n|\r|\n/)
  if (/(\r\n|\r|\n)$/.test(text)) lines.pop()
  return lines
}

/** Myers O(ND) shortest edit script over arbitrary comparable keys. */
export function myers(a: string[], b: string[]): ('equal' | 'add' | 'del')[] {
  const n = a.length
  const m = b.length
  if (n + m === 0) return []
  const D = Math.min(n + m, MAX_DIFF_CHANGES)
  const off = D + 1
  const v = new Int32Array(2 * D + 3)
  const trace: Int32Array[] = []
  let found = -1
  for (let d = 0; d <= D && found < 0; d++) {
    trace.push(v.slice())
    for (let k = -d; k <= d; k += 2) {
      let x =
        k === -d || (k !== d && (v[off + k - 1] as number) < (v[off + k + 1] as number))
          ? (v[off + k + 1] as number)
          : (v[off + k - 1] as number) + 1
      let y = x - k
      while (x < n && y < m && a[x] === b[y]) {
        x++
        y++
      }
      v[off + k] = x
      if (x >= n && y >= m) {
        found = d
        break
      }
    }
  }
  if (found < 0)
    throw new DevError(
      `The texts differ by more than ${MAX_DIFF_CHANGES} lines. Compare smaller parts, or use a desktop diff tool.`,
    )
  const ops: ('equal' | 'add' | 'del')[] = []
  let x = n
  let y = m
  for (let d = found; d >= 0; d--) {
    const vv = trace[d] as Int32Array
    const k = x - y
    const prevK =
      k === -d || (k !== d && (vv[off + k - 1] as number) < (vv[off + k + 1] as number))
        ? k + 1
        : k - 1
    const prevX = vv[off + prevK] as number
    const prevY = prevX - prevK
    while (x > prevX && y > prevY) {
      ops.push('equal')
      x--
      y--
    }
    if (d > 0) {
      if (x === prevX) {
        ops.push('add')
        y--
      } else {
        ops.push('del')
        x--
      }
    }
  }
  return ops.reverse()
}

export function diffLines(oldText: string, newText: string, o: DiffOptions = {}): DiffOp[] {
  assertTextSize(oldText)
  assertTextSize(newText)
  const A = splitLines(oldText)
  const B = splitLines(newText)
  const norm = (s: string) => {
    let r = s
    if (o.ignoreWhitespace) r = r.replace(/\s+/g, ' ').trim()
    if (o.ignoreCase) r = r.toLowerCase()
    return r
  }
  const ka = A.map(norm)
  const kb = B.map(norm)
  // Trim common prefix and suffix first; this makes the usual "few edits in a long file" case cheap.
  let start = 0
  while (start < ka.length && start < kb.length && ka[start] === kb[start]) start++
  let endA = ka.length
  let endB = kb.length
  while (endA > start && endB > start && ka[endA - 1] === kb[endB - 1]) {
    endA--
    endB--
  }
  const middle = myers(ka.slice(start, endA), kb.slice(start, endB))

  const out: DiffOp[] = []
  let i = 0
  let j = 0
  const push = (type: DiffOp['type']) => {
    if (type === 'equal') {
      out.push({ type, text: A[i] as string, a: i + 1, b: j + 1 })
      i++
      j++
    } else if (type === 'del') {
      out.push({ type, text: A[i] as string, a: i + 1 })
      i++
    } else {
      out.push({ type, text: B[j] as string, b: j + 1 })
      j++
    }
  }
  while (i < start) push('equal')
  for (const t of middle) push(t)
  while (i < A.length) push('equal')
  return out
}

export function diffStats(ops: DiffOp[]) {
  return {
    added: ops.filter((o) => o.type === 'add').length,
    removed: ops.filter((o) => o.type === 'del').length,
    unchanged: ops.filter((o) => o.type === 'equal').length,
  }
}

/** Unified diff text (like `diff -u`) with the given number of context lines. */
export function unifiedDiff(
  ops: DiffOp[],
  names: { a: string; b: string } = { a: 'original', b: 'changed' },
  context = 3,
): string {
  const changed = ops.map((o, idx) => (o.type === 'equal' ? -1 : idx)).filter((x) => x >= 0)
  if (changed.length === 0) return ''
  const hunks: [number, number][] = []
  for (const idx of changed) {
    const lo = Math.max(0, idx - context)
    const hi = Math.min(ops.length - 1, idx + context)
    const last = hunks[hunks.length - 1]
    if (last && lo <= last[1] + 1) last[1] = Math.max(last[1], hi)
    else hunks.push([lo, hi])
  }
  const lines = [`--- ${names.a}`, `+++ ${names.b}`]
  for (const [lo, hi] of hunks) {
    const slice = ops.slice(lo, hi + 1)
    const aCount = slice.filter((o) => o.type !== 'add').length
    const bCount = slice.filter((o) => o.type !== 'del').length
    const prevA = ops.slice(0, lo).reduce((n, o) => (o.a !== undefined ? o.a : n), 0)
    const prevB = ops.slice(0, lo).reduce((n, o) => (o.b !== undefined ? o.b : n), 0)
    const aStart = aCount ? (slice.find((o) => o.a !== undefined)?.a as number) : prevA
    const bStart = bCount ? (slice.find((o) => o.b !== undefined)?.b as number) : prevB
    lines.push(`@@ -${aStart},${aCount} +${bStart},${bCount} @@`)
    for (const o of slice)
      lines.push((o.type === 'equal' ? ' ' : o.type === 'add' ? '+' : '-') + o.text)
  }
  return lines.join('\n')
}

export interface Segment {
  text: string
  changed: boolean
}

const TOKEN = /\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu
const MAX_WORD_TOKENS = 400

/**
 * Word-level differences inside one changed line. Returns the original line and the changed line split into
 * segments; concatenating the segments of either side gives back exactly that line. Very long lines are not
 * refined (everything is marked changed) to keep the page responsive.
 */
export function wordSegments(oldLine: string, newLine: string): { old: Segment[]; new: Segment[] } {
  const ta = oldLine.match(TOKEN) ?? []
  const tb = newLine.match(TOKEN) ?? []
  if (ta.length > MAX_WORD_TOKENS || tb.length > MAX_WORD_TOKENS)
    return {
      old: oldLine ? [{ text: oldLine, changed: true }] : [],
      new: newLine ? [{ text: newLine, changed: true }] : [],
    }
  const ops = myers(ta, tb)
  const oldSegs: Segment[] = []
  const newSegs: Segment[] = []
  const add = (list: Segment[], text: string, changed: boolean) => {
    const last = list[list.length - 1]
    if (last && last.changed === changed) last.text += text
    else list.push({ text, changed })
  }
  let i = 0
  let j = 0
  for (const op of ops) {
    if (op === 'equal') {
      add(oldSegs, ta[i++] as string, false)
      add(newSegs, tb[j++] as string, false)
    } else if (op === 'del') add(oldSegs, ta[i++] as string, true)
    else add(newSegs, tb[j++] as string, true)
  }
  return { old: oldSegs, new: newSegs }
}
