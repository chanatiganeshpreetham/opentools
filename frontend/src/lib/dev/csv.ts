import { assertTextSize, DevError } from './errors'
import { parseJson, type Indent } from './json'

export type Delimiter = ',' | ';' | '\t' | '|'

/** Guess the delimiter from the first line, ignoring quoted text. Falls back to a comma. */
export function detectDelimiter(text: string): Delimiter {
  const counts: Record<Delimiter, number> = { ',': 0, ';': 0, '\t': 0, '|': 0 }
  let quoted = false
  for (const ch of text.slice(0, 20000)) {
    if (ch === '"') quoted = !quoted
    else if (!quoted && (ch === '\n' || ch === '\r')) break
    else if (!quoted && ch in counts) counts[ch as Delimiter]++
  }
  const best = (Object.keys(counts) as Delimiter[]).reduce((a, b) =>
    counts[b] > counts[a] ? b : a,
  )
  return counts[best] > 0 ? best : ','
}

/**
 * RFC 4180 style parser: quoted fields, doubled quotes, delimiters and line breaks inside quotes,
 * CRLF/LF/CR. A leading BOM is removed and completely empty lines are skipped.
 * A stray quote inside an unquoted field is kept as text; an unterminated quoted field is an error.
 */
export function parseCsv(text: string, delimiter: Delimiter = ','): string[][] {
  assertTextSize(text)
  const s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  let startedField = false
  let quotedInRow = false // an explicit "" field makes a row real, unlike a blank line
  let rowNo = 1
  const endField = () => {
    row.push(field)
    field = ''
    startedField = false
  }
  const endRow = () => {
    endField()
    if (!(row.length === 1 && row[0] === '' && !quotedInRow)) rows.push(row)
    row = []
    quotedInRow = false
    rowNo++
  }
  for (let i = 0; i < s.length; i++) {
    const c = s[i] as string
    if (inQuotes) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"'
          i++
        } else inQuotes = false
      } else field += c
    } else if (c === '"' && !startedField) {
      inQuotes = true
      startedField = true
      quotedInRow = true
    } else if (c === delimiter) endField()
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++
      endRow()
    } else {
      field += c
      startedField = true
    }
  }
  if (inQuotes)
    throw new DevError(
      `A quoted field starting on row ${rowNo} is never closed. Check for a missing quote.`,
    )
  if (field !== '' || row.length > 0 || startedField || quotedInRow) endRow()
  return rows
}

export interface StringifyOptions {
  delimiter?: Delimiter
  eol?: '\r\n' | '\n'
  /** Prefix cells that spreadsheets would run as formulas (= + - @ tab CR) with an apostrophe. */
  protectFormulas?: boolean
}

/** Prefix text that a spreadsheet would run as a formula (= + - @ tab CR) with an apostrophe. */
export const protectFormula = (v: string) => (/^[=+\-@\t\r]/.test(v) ? `'${v}` : v)

export function csvCell(value: string, o: StringifyOptions = {}): string {
  const d = o.delimiter ?? ','
  let v = value
  if (o.protectFormulas) v = protectFormula(v)
  return /["\r\n]/.test(v) || v.includes(d) || /^\s|\s$/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
}

export function stringifyCsv(rows: string[][], o: StringifyOptions = {}): string {
  const d = o.delimiter ?? ','
  return rows.map((r) => r.map((c) => csvCell(c, o)).join(d)).join(o.eol ?? '\r\n')
}

// ---------- JSON -> CSV ----------

export interface ConvertResult {
  output: string
  rows: number
  columns: number
  warnings: string[]
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v)

interface FlatStats {
  protect: boolean
  arrays: number
  nulls: number
  collisions: number
}

function flatten(
  value: Record<string, unknown>,
  prefix: string,
  out: Map<string, string>,
  stats: FlatStats,
): void {
  for (const [k, v] of Object.entries(value)) {
    const path = prefix ? `${prefix}.${k}` : k
    if (isPlainObject(v) && Object.keys(v).length > 0) {
      flatten(v, path, out, stats)
      continue
    }
    let cell: string
    if (v === null) {
      stats.nulls++
      cell = ''
    } else if (Array.isArray(v)) {
      stats.arrays++
      cell = JSON.stringify(v)
    } else if (isPlainObject(v)) cell = '{}'
    else cell = typeof v === 'string' && stats.protect ? protectFormula(v) : String(v) // numbers such as -5 are not text
    if (out.has(path)) stats.collisions++
    out.set(path, cell)
  }
}

/**
 * Convert a JSON array of objects (or one object) to CSV. Nested objects become "a.b" columns, arrays are
 * written as JSON text in one cell, null becomes an empty cell; each case is reported in `warnings`.
 */
export function jsonToCsv(
  text: string,
  o: StringifyOptions & { bom?: boolean } = {},
): ConvertResult {
  const data = parseJson(text)
  const warnings: string[] = []
  let items: unknown[]
  if (Array.isArray(data)) items = data
  else if (isPlainObject(data)) {
    items = [data]
    warnings.push('The input is a single object, so the CSV has one data row.')
  } else throw new DevError('JSON to CSV needs an array of objects (or a single object).')
  if (items.length === 0) throw new DevError('The array is empty, so there is nothing to convert.')

  const stats: FlatStats = { protect: !!o.protectFormulas, arrays: 0, nulls: 0, collisions: 0 }
  const columns: string[] = []
  const seen = new Set<string>()
  const flat: Map<string, string>[] = items.map((item) => {
    const m = new Map<string, string>()
    if (isPlainObject(item)) flatten(item, '', m, stats)
    else {
      if (item === null) stats.nulls++
      m.set(
        'value',
        Array.isArray(item)
          ? JSON.stringify(item)
          : item === null
            ? ''
            : typeof item === 'string' && stats.protect
              ? protectFormula(item)
              : String(item),
      )
      if (Array.isArray(item)) stats.arrays++
    }
    for (const k of m.keys())
      if (!seen.has(k)) {
        seen.add(k)
        columns.push(k)
      }
    return m
  })
  if (columns.length === 0) throw new DevError('The objects have no fields to turn into columns.')
  if (stats.arrays)
    warnings.push(`${stats.arrays} array value(s) were written as JSON text inside one cell.`)
  if (stats.nulls)
    warnings.push(`${stats.nulls} null value(s) became empty cells; CSV cannot tell null from "".`)
  if (stats.collisions)
    warnings.push(
      `${stats.collisions} value(s) were overwritten because two keys flatten to the same column name.`,
    )
  if (items.some((i) => !isPlainObject(i)) && items.some(isPlainObject))
    warnings.push('Some items are not objects; their values are in a "value" column.')

  const header = o.protectFormulas ? columns.map(protectFormula) : columns
  const rows = [header, ...flat.map((m) => columns.map((c) => m.get(c) ?? ''))]
  const csv = stringifyCsv(rows, { ...o, protectFormulas: false }) // protection was applied to text values above
  return {
    output: (o.bom ? '﻿' : '') + csv,
    rows: items.length,
    columns: columns.length,
    warnings,
  }
}

// ---------- CSV -> JSON ----------

const NUM = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/

export function inferValue(s: string): string | number | boolean | null {
  if (s === 'true') return true
  if (s === 'false') return false
  if (s === 'null') return null
  if (NUM.test(s)) {
    const n = Number(s)
    // Only when the number prints back as the same text: keeps -0, 1.50, 1e3 and 20-digit values as text.
    if (Number.isFinite(n) && String(n) === s) return n
  }
  return s
}

export function csvToJson(
  text: string,
  o: { delimiter?: Delimiter; header?: boolean; inferTypes?: boolean; indent?: Indent } = {},
): ConvertResult {
  const delimiter = o.delimiter ?? detectDelimiter(text)
  const header = o.header ?? true
  const table = parseCsv(text, delimiter)
  if (table.length === 0) throw new DevError('Enter some CSV.')
  const warnings: string[] = []
  const conv = (s: string) => (o.inferTypes ? inferValue(s) : s)
  const space = o.indent === 'tab' ? '\t' : (o.indent ?? 2)

  let data: unknown
  let columns: number
  if (header) {
    const raw = table[0] as string[]
    const names: string[] = []
    const used = new Set<string>()
    let renamed = 0
    raw.forEach((h, i) => {
      let n = h.trim() === '' ? `column_${i + 1}` : h
      if (n !== h) renamed++
      if (used.has(n)) {
        let k = 2
        while (used.has(`${n}_${k}`)) k++
        n = `${n}_${k}`
        renamed++
      }
      used.add(n)
      names.push(n)
    })
    if (renamed)
      warnings.push(
        `${renamed} header(s) were empty or duplicated and were renamed (column_N or name_2).`,
      )
    columns = names.length
    let ragged = 0
    data = table.slice(1).map((r) => {
      if (r.length !== names.length) ragged++
      // Own data properties via fromEntries, so a header named "__proto__" is data, not a prototype change.
      const entries: [string, unknown][] = names.map((n, i) => [
        n,
        i < r.length ? conv(r[i] as string) : '',
      ])
      for (let i = names.length; i < r.length; i++)
        entries.push([`column_${i + 1}`, conv(r[i] as string)])
      const obj = Object.fromEntries(entries)
      return obj
    })
    if (ragged)
      warnings.push(
        `${ragged} row(s) had a different number of cells than the header; missing cells are "" and extra cells are kept as column_N.`,
      )
  } else {
    columns = Math.max(...table.map((r) => r.length))
    data = table.map((r) => r.map(conv))
    if (table.some((r) => r.length !== columns))
      warnings.push('Rows have different numbers of cells.')
  }
  if (!o.inferTypes)
    warnings.push(
      'All values are kept as text. Turn on type detection to get numbers, true/false and null.',
    )
  return {
    output: JSON.stringify(data, null, space),
    rows: (data as unknown[]).length,
    columns,
    warnings,
  }
}
