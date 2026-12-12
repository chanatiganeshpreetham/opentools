import { stringifyCsv, type Delimiter } from '../dev/csv'

export type Cell = string | number | boolean | Date | null
export interface Sheet {
  name: string
  rows: Cell[][]
}
export interface Workbook {
  sheets: Sheet[]
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0')

/** ISO date; "YYYY-MM-DD" when the time is exactly midnight (UTC), else "YYYY-MM-DD HH:MM:SS[.mmm]". */
export function dateText(d: Date): string {
  if (Number.isNaN(d.getTime())) return ''
  const date = `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
  const ms = d.getUTCMilliseconds()
  if (d.getUTCHours() + d.getUTCMinutes() + d.getUTCSeconds() + ms === 0) return date
  return `${date} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}${ms ? '.' + pad(ms, 3) : ''}`
}

/** Text of a cell. Line breaks are normalised to LF (XML parsers do the same on read). */
export function cellText(c: Cell): string {
  if (c === null) return ''
  if (typeof c === 'string') return c.replace(/\r\n?/g, '\n')
  if (typeof c === 'boolean') return c ? 'TRUE' : 'FALSE'
  if (c instanceof Date) return dateText(c)
  return String(c)
}

/** All rows padded to the widest row, so every CSV line has the same number of fields. */
export function sheetToStrings(sheet: Sheet): string[][] {
  const width = sheet.rows.reduce((w, r) => Math.max(w, r.length), 0)
  return sheet.rows.map((r) => Array.from({ length: width }, (_, i) => cellText(r[i] ?? null)))
}

export interface CsvOptions {
  delimiter: Delimiter
  bom: boolean
  /** Prefix cells that start with = + - @ with an apostrophe so spreadsheets do not run them. */
  protectFormulas: boolean
}

export function sheetToCsv(sheet: Sheet, o: CsvOptions): string {
  const text = stringifyCsv(sheetToStrings(sheet), {
    delimiter: o.delimiter,
    eol: '\r\n',
    protectFormulas: o.protectFormulas,
  })
  return (o.bom ? '﻿' : '') + text
}

/** A file-name-safe version of a sheet name (display only; never used as a path). */
export function safeFileName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const s = name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim()
  return s === '' || s === '.' || s === '..' ? 'sheet' : s.slice(0, 100)
}
