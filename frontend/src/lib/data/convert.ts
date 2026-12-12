import { detectDelimiter, parseCsv, type Delimiter } from '../dev/csv'
import { DevError } from '../dev/errors'
import { DEFAULT_LIMITS, type DataLimits } from './limits'
import {
  safeFileName,
  sheetToCsv,
  type Cell,
  type CsvOptions,
  type Sheet,
  type Workbook,
} from './table'

const enc = new TextEncoder()

export interface NamedBytes {
  name: string
  bytes: Uint8Array
}

/** One CSV per selected sheet (all sheets when `sheet` is 'all'). File names are unique, case-insensitively. */
export function workbookToCsvFiles(
  wb: Workbook,
  o: CsvOptions & { sheet: string | 'all'; baseName: string },
): NamedBytes[] {
  const picked: Sheet[] =
    o.sheet === 'all' ? wb.sheets : wb.sheets.filter((s) => s.name === o.sheet)
  if (picked.length === 0) throw new DevError('That sheet was not found in the workbook.')
  const used = new Set<string>()
  return picked.map((s) => {
    const stem =
      picked.length === 1 && o.sheet !== 'all'
        ? o.baseName
        : `${o.baseName}-${safeFileName(s.name)}`
    let name = `${stem}.csv`
    for (let k = 2; used.has(name.toLowerCase()); k++) name = `${stem}-${k}.csv`
    used.add(name.toLowerCase())
    return { name, bytes: enc.encode(sheetToCsv(s, o)) }
  })
}

/**
 * A CSV text is turned into a number only when the number prints back EXACTLY as written
 * (no leading zeros, no trailing zeros after the point, no "+", no exponent, at most 15 digits).
 * Everything else, such as 007, 1.50, 12345678901234567 or +5, stays text so nothing changes.
 */
export function isSafeNumber(s: string): boolean {
  if (!/^-?(0|[1-9]\d*)(\.\d+)?$/.test(s)) return false
  if (s === '-0') return false
  if (s.replace(/[-.]/g, '').length > 15) return false
  return String(Number(s)) === s
}

export interface CsvInput {
  name: string
  text: string
}
export interface CsvToWorkbookOptions {
  numbers: 'text' | 'auto'
  delimiter: Delimiter | 'auto'
}
export interface CsvToWorkbookResult {
  workbook: Workbook
  notes: string[]
  /** Cells stored as numbers (always 0 when numbers === 'text'). */
  numericCells: number
}

export function csvToWorkbook(
  inputs: CsvInput[],
  o: CsvToWorkbookOptions,
  limits: DataLimits = DEFAULT_LIMITS,
): CsvToWorkbookResult {
  if (inputs.length === 0) throw new DevError('Choose at least one CSV file.')
  const notes: string[] = []
  let numericCells = 0
  const sheets: Sheet[] = inputs.map((f) => {
    const delimiter = o.delimiter === 'auto' ? detectDelimiter(f.text) : o.delimiter
    const rows = parseCsv(f.text, delimiter)
    if (rows.length === 0) throw new DevError(`"${f.name}" has no rows.`)
    if (rows.length > limits.maxRows)
      throw new DevError(
        `"${f.name}" has ${rows.length.toLocaleString('en-US')} rows. The limit is ${limits.maxRows.toLocaleString('en-US')}.`,
      )
    const width = rows.reduce((w, r) => Math.max(w, r.length), 0)
    if (width > limits.maxCols)
      throw new DevError(`"${f.name}" has ${width} columns. The limit is ${limits.maxCols}.`)
    if (o.delimiter === 'auto')
      notes.push(
        `${f.name}: delimiter detected as ${delimiter === '\t' ? 'tab' : `"${delimiter}"`}.`,
      )
    const cells: Cell[][] = rows.map((r) =>
      r.map((v) => {
        if (v === '') return null
        if (o.numbers === 'auto' && isSafeNumber(v)) {
          numericCells++
          return Number(v)
        }
        return v
      }),
    )
    return { name: f.name.replace(/\.[^.]*$/, ''), rows: cells }
  })
  return { workbook: { sheets }, notes, numericCells }
}
