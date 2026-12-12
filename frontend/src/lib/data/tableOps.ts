import { DevError } from '../dev/errors'
import { safeFileName } from './table'

export type Rows = string[][]

const width = (rows: Rows) => rows.reduce((w, r) => Math.max(w, r.length), 0)
const cell = (r: string[], i: number) => r[i] ?? ''

// ---------------------------------------------------------------- merge

export interface MergeInput {
  name: string
  /** First row is the header. */
  rows: Rows
}
export type MergeMode = 'header' | 'position'

export interface MergePlan {
  /** Output column names. */
  columns: string[]
  /** For each input, the input column index feeding each output column (-1 = missing, left empty). */
  mapping: number[][]
  /** Plain-language differences the user must confirm; empty when every file has the same columns. */
  mismatches: string[]
}

export function planMerge(files: MergeInput[], mode: MergeMode): MergePlan {
  if (files.length < 2) throw new DevError('Choose at least two files or sheets to merge.')
  for (const f of files) if (f.rows.length === 0) throw new DevError(`"${f.name}" has no rows.`)
  const headers = files.map((f) => f.rows[0] ?? [])
  const mismatches: string[] = []
  if (mode === 'position') {
    const w = Math.max(...files.map((f) => width(f.rows)))
    const columns = Array.from({ length: w }, (_, i) => {
      const first = headers[0]?.[i]
      return first !== undefined && first !== '' ? first : `Column ${i + 1}`
    })
    files.forEach((f, k) => {
      if (width(f.rows) !== w)
        mismatches.push(
          `"${f.name}" has ${width(f.rows)} columns; the widest has ${w}. Missing cells stay empty.`,
        )
      headers[k]?.forEach((h, i) => {
        if (h !== (headers[0]?.[i] ?? '') && i < (headers[0]?.length ?? 0))
          mismatches.push(
            `Column ${i + 1} is "${headers[0]?.[i]}" in "${files[0]?.name}" but "${h}" in "${f.name}".`,
          )
      })
    })
    return {
      columns,
      mapping: files.map((f) => Array.from({ length: w }, (_, i) => (i < width(f.rows) ? i : -1))),
      mismatches,
    }
  }
  // by header name
  const columns: string[] = []
  files.forEach((f, k) => {
    const seen = new Set<string>()
    for (const h of headers[k] ?? []) {
      if (seen.has(h))
        throw new DevError(
          `"${f.name}" has the column name "${h}" more than once, so columns cannot be matched by name. Use "by position" or rename it.`,
        )
      seen.add(h)
      if (!columns.includes(h)) columns.push(h)
    }
  })
  const mapping = headers.map((h) => columns.map((c) => h.indexOf(c)))
  files.forEach((f, k) => {
    const missing = columns.filter((_, ci) => mapping[k]?.[ci] === -1)
    if (missing.length)
      mismatches.push(
        `"${f.name}" has no column ${missing.map((m) => `"${m}"`).join(', ')}; those cells stay empty.`,
      )
  })
  return { columns, mapping, mismatches }
}

export function mergeTables(
  files: MergeInput[],
  mode: MergeMode,
  opts: { sourceColumn: boolean } = { sourceColumn: false },
): Rows {
  const plan = planMerge(files, mode)
  const out: Rows = [opts.sourceColumn ? [...plan.columns, 'Source'] : [...plan.columns]]
  files.forEach((f, k) => {
    for (const row of f.rows.slice(1)) {
      const r = (plan.mapping[k] ?? []).map((src) => (src < 0 ? '' : cell(row, src)))
      out.push(opts.sourceColumn ? [...r, f.name] : r)
    }
  })
  return out
}

// ---------------------------------------------------------------- split

export interface SplitPart {
  name: string
  rows: Rows
}

export function splitByRows(rows: Rows, n: number, hasHeader = true): SplitPart[] {
  if (!Number.isInteger(n) || n < 1)
    throw new DevError('Rows per file must be a whole number of at least 1.')
  const header = hasHeader ? rows.slice(0, 1) : []
  const body = hasHeader ? rows.slice(1) : rows
  if (body.length === 0) throw new DevError('There are no data rows to split.')
  const parts: SplitPart[] = []
  for (let i = 0; i < body.length; i += n)
    parts.push({
      name: `part-${String(parts.length + 1).padStart(String(Math.ceil(body.length / n)).length, '0')}`,
      rows: [...header, ...body.slice(i, i + n)],
    })
  return parts
}

export function splitByColumn(rows: Rows, col: number, hasHeader = true): SplitPart[] {
  const header = hasHeader ? rows.slice(0, 1) : []
  const body = hasHeader ? rows.slice(1) : rows
  if (col < 0 || col >= Math.max(1, width(rows))) throw new DevError('That column does not exist.')
  if (body.length === 0) throw new DevError('There are no data rows to split.')
  const groups = new Map<string, Rows>()
  for (const r of body) {
    const k = cell(r, col)
    const g = groups.get(k)
    if (g) g.push(r)
    else groups.set(k, [r])
  }
  if (groups.size > 500)
    throw new DevError(
      `That column has ${groups.size} different values; at most 500 files can be made.`,
    )
  const used = new Set<string>()
  return [...groups].map(([value, rs]) => {
    const stem = value === '' ? '(empty)' : safeFileName(value)
    let name = stem
    for (let k = 2; used.has(name.toLowerCase()); k++) name = `${stem}-${k}`
    used.add(name.toLowerCase())
    return { name, rows: [...header, ...rs] }
  })
}

// ---------------------------------------------------------------- clean

export interface CleanOptions {
  trim: boolean
  collapseSpaces: boolean
  normaliseLineEndings: boolean
  removeEmptyRows: boolean
  removeEmptyColumns: boolean
  textCase: 'none' | 'upper' | 'lower'
  find: string
  replace: string
  dropColumns: number[]
  /** New header names by column index (empty string keeps the old name). Row 1 is treated as the header. */
  rename: Record<number, string>
}
export const NO_CLEAN: CleanOptions = {
  trim: false,
  collapseSpaces: false,
  normaliseLineEndings: false,
  removeEmptyRows: false,
  removeEmptyColumns: false,
  textCase: 'none',
  find: '',
  replace: '',
  dropColumns: [],
  rename: {},
}

export interface CleanResult {
  rows: Rows
  /** Cells whose text differs from the input cell they came from (kept rows/columns only). */
  changedCells: number
  removedRows: number
  removedColumns: number
}

export function cleanTable(input: Rows, o: CleanOptions): CleanResult {
  const w = width(input)
  for (const c of [...o.dropColumns, ...Object.keys(o.rename).map(Number)])
    if (!Number.isInteger(c) || c < 0 || c >= w)
      throw new DevError('A selected column does not exist.')
  const keepCols = Array.from({ length: w }, (_, i) => i).filter((i) => !o.dropColumns.includes(i))
  let changed = 0
  const fix = (v: string): string => {
    let s = v
    if (o.normaliseLineEndings) s = s.replace(/\r\n?/g, '\n')
    if (o.trim) s = s.trim()
    if (o.collapseSpaces) s = s.replace(/[ \t\u00a0]{2,}/g, ' ')
    if (o.find !== '') s = s.split(o.find).join(o.replace)
    if (o.textCase === 'upper') s = s.toUpperCase()
    else if (o.textCase === 'lower') s = s.toLowerCase()
    return s
  }
  let rows: Rows = input.map((r, ri) =>
    keepCols.map((c) => {
      const before = cell(r, c)
      let after = fix(before)
      if (ri === 0 && o.rename[c] !== undefined && o.rename[c] !== '') after = o.rename[c]
      if (after !== before) changed++
      return after
    }),
  )
  let removedRows = 0
  if (o.removeEmptyRows) {
    const keep = rows.filter((r) => r.some((v) => v.trim() !== ''))
    removedRows = rows.length - keep.length
    rows = keep
  }
  let removedColumns = 0
  if (o.removeEmptyColumns && rows.length) {
    const keep = (rows[0] ?? []).map(
      (_, ci) =>
        rows.slice(1).some((r) => cell(r, ci).trim() !== '') || (rows[0]?.[ci] ?? '').trim() !== '',
    )
    removedColumns = keep.filter((k) => !k).length
    rows = rows.map((r) => r.filter((_, ci) => keep[ci]))
  }
  return {
    rows,
    changedCells: changed,
    removedRows,
    removedColumns: removedColumns + o.dropColumns.length,
  }
}

// ---------------------------------------------------------------- sort and filter

export type SortType = 'text' | 'number' | 'date' | 'natural'
export interface SortKey {
  col: number
  type: SortType
  desc: boolean
}
export type FilterOp = 'contains' | 'equals' | 'gt' | 'lt' | 'empty' | 'notempty'
export interface Filter {
  col: number
  op: FilterOp
  value: string
  ignoreCase: boolean
}

const NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/
export function parseNumber(s: string): number | null {
  const t = s.trim()
  return NUM.test(t) ? Number(t) : null
}
/** Only ISO dates (YYYY-MM-DD, optional time) are understood; other formats are ambiguous and are not guessed. */
export function parseIsoDate(s: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(s.trim())
  if (!m) return null
  const [y, mo, d, h = '0', mi = '0', se = '0'] = m.slice(1)
  const t = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(se))
  const back = new Date(t)
  return back.getUTCMonth() === Number(mo) - 1 && back.getUTCDate() === Number(d) ? t : null
}

export function filterRows(rows: Rows, filters: Filter[]): Rows {
  return rows.filter((r) =>
    filters.every((f) => {
      const raw = cell(r, f.col)
      const a = f.ignoreCase ? raw.toLowerCase() : raw
      const b = f.ignoreCase ? f.value.toLowerCase() : f.value
      if (f.op === 'empty') return raw.trim() === ''
      if (f.op === 'notempty') return raw.trim() !== ''
      if (f.op === 'contains') return a.includes(b)
      if (f.op === 'equals') return a === b
      const x = parseNumber(raw)
      const y = parseNumber(f.value)
      if (x === null || y === null) return false // non-numbers never satisfy a numeric comparison
      return f.op === 'gt' ? x > y : x < y
    }),
  )
}

/** Stable sort; blanks always last (even when descending); unparseable values after parseable ones. */
export function sortRows(rows: Rows, keys: SortKey[], locale = 'en'): Rows {
  const text = new Intl.Collator(locale, { sensitivity: 'variant' })
  const nat = new Intl.Collator(locale, { numeric: true, sensitivity: 'variant' })
  const rank = (v: string, t: SortType): [number, number | string] => {
    if (v.trim() === '') return [2, 0]
    if (t === 'number') {
      const n = parseNumber(v)
      return n === null ? [1, v] : [0, n]
    }
    if (t === 'date') {
      const d = parseIsoDate(v)
      return d === null ? [1, v] : [0, d]
    }
    return [0, v]
  }
  const idx = rows.map((r, i) => ({ r, i }))
  idx.sort((p, q) => {
    for (const k of keys) {
      const [ca, va] = rank(cell(p.r, k.col), k.type)
      const [cb, vb] = rank(cell(q.r, k.col), k.type)
      if (ca !== cb) return ca - cb // blank / unparseable placement ignores direction
      const c =
        typeof va === 'number' && typeof vb === 'number'
          ? va - vb
          : (k.type === 'natural' ? nat : text).compare(String(va), String(vb))
      if (c !== 0) return k.desc ? -c : c
    }
    return p.i - q.i
  })
  return idx.map((x) => x.r)
}

// ---------------------------------------------------------------- compare

export interface CellChange {
  key: string
  column: string
  before: string
  after: string
}
export interface CompareResult {
  added: Rows
  removed: Rows
  changes: CellChange[]
  header: string[]
  /** Key column index in the first file (rows in `removed` use it) and in the second file. */
  keyA: number
  keyB: number
  unchangedRows: number
}

function indexByKey(rows: Rows, col: number, label: string): Map<string, string[]> {
  const m = new Map<string, string[]>()
  for (const r of rows.slice(1)) {
    const k = cell(r, col)
    if (m.has(k))
      throw new DevError(
        `The key "${k}" appears more than once in ${label}. Choose a column whose values are unique.`,
      )
    m.set(k, r)
  }
  return m
}

/** Both tables need a header row; columns are matched by name; rows by the key column value. */
export function compareTables(a: Rows, b: Rows, keyName: string): CompareResult {
  const ha = a[0] ?? []
  const hb = b[0] ?? []
  if (ha.length === 0 || hb.length === 0) throw new DevError('Both files need a header row.')
  const ka = ha.indexOf(keyName)
  const kb = hb.indexOf(keyName)
  if (ka < 0 || kb < 0) throw new DevError(`Both files need a column named "${keyName}".`)
  const ma = indexByKey(a, ka, 'the first file')
  const mb = indexByKey(b, kb, 'the second file')
  const shared = ha.filter((h) => hb.includes(h))
  const added: Rows = []
  const removed: Rows = []
  const changes: CellChange[] = []
  let unchanged = 0
  for (const [k, rb] of mb) {
    const ra = ma.get(k)
    if (!ra) {
      added.push(rb)
      continue
    }
    let same = true
    for (const h of shared) {
      const before = cell(ra, ha.indexOf(h))
      const after = cell(rb, hb.indexOf(h))
      if (before !== after) {
        same = false
        changes.push({ key: k, column: h, before, after })
      }
    }
    if (same) unchanged++
  }
  for (const [k, ra] of ma) if (!mb.has(k)) removed.push(ra)
  return { added, removed, changes, header: hb, keyA: ka, keyB: kb, unchangedRows: unchanged }
}

export const COMPARE_HEADER = ['Type', 'Key', 'Column', 'Before', 'After']
export function compareReport(r: CompareResult): Rows {
  const out: Rows = [COMPARE_HEADER]
  for (const row of r.added) out.push(['added', cell(row, r.keyB), '', '', row.join(' | ')])
  for (const row of r.removed) out.push(['removed', cell(row, r.keyA), '', row.join(' | '), ''])
  for (const c of r.changes) out.push(['changed', c.key, c.column, c.before, c.after])
  return out
}
