import { DevError } from '../dev/errors'

export interface DedupeOptions {
  /** Column indexes that form the key. Empty means the whole row. */
  columns: number[]
  caseInsensitive: boolean
  trim: boolean
  /** Compare canonically equivalent Unicode text (é written two ways) as equal. */
  normalizeUnicode: boolean
  keep: 'first' | 'last'
  hasHeader: boolean
}

export interface DedupeResult {
  rows: string[][]
  removed: number
  /** 1-based row numbers (in the input, counting the header) that were removed. */
  removedRows: number[]
  kept: number
}

function norm(v: string, o: DedupeOptions): string {
  let s = v
  if (o.trim) s = s.trim()
  if (o.normalizeUnicode) s = s.normalize('NFC')
  if (o.caseInsensitive) s = s.toLowerCase()
  return s
}

/**
 * Removes rows whose key (selected columns, or the whole row) was already seen. Keys are built from
 * length-prefixed fields, so ("ab","c") and ("a","bc") never collide. Kept rows stay in input order.
 */
export function dedupe(input: string[][], o: DedupeOptions): DedupeResult {
  const header = o.hasHeader ? input.slice(0, 1) : []
  const body = o.hasHeader ? input.slice(1) : input
  const width = input.reduce((w, r) => Math.max(w, r.length), 0)
  for (const c of o.columns)
    if (!Number.isInteger(c) || c < 0 || c >= width)
      throw new DevError('A selected column does not exist in this table.')
  const cols = o.columns.length ? o.columns : Array.from({ length: width }, (_, i) => i)
  const keyOf = (row: string[]) =>
    cols
      .map((c) => {
        const v = norm(row[c] ?? '', o)
        return `${v.length}:${v}`
      })
      .join('|')
  const offset = o.hasHeader ? 2 : 1 // 1-based row number of body[0]
  const winner = new Map<string, number>() // key -> index of the row to keep
  body.forEach((row, i) => {
    const k = keyOf(row)
    if (o.keep === 'last' || !winner.has(k)) winner.set(k, i)
  })
  const rows: string[][] = [...header]
  const removedRows: number[] = []
  body.forEach((row, i) => {
    if (winner.get(keyOf(row)) === i) rows.push(row)
    else removedRows.push(i + offset)
  })
  return { rows, removed: removedRows.length, removedRows, kept: body.length - removedRows.length }
}
