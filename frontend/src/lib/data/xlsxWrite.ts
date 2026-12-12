import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import writeXlsxFile from 'write-excel-file/universal'
import { DevError } from '../dev/errors'
import { DEFAULT_LIMITS, type DataLimits } from './limits'
import type { Cell, Workbook } from './table'

/** Characters XML 1.0 cannot represent (everything below U+0020 except tab, LF, CR). */
// eslint-disable-next-line no-control-regex
const XML_BAD = /[\x00-\x08\x0b\x0c\x0e-\x1f￾￿]/g

/** Excel sheet names: 1-31 characters, none of []:*?/\ , not starting or ending with an apostrophe. */
export function sheetName(raw: string, used: Set<string>): string {
  const base =
    raw
      .replace(/[[\]:*?/\\]/g, '_')
      .replace(/^'+|'+$/g, '')
      .trim()
      .slice(0, 31) || 'Sheet'
  let name = base
  for (let k = 2; used.has(name.toLowerCase()) || name.toLowerCase() === 'history'; k++) {
    const suffix = `-${k}`
    name = base.slice(0, 31 - suffix.length) + suffix
  }
  used.add(name.toLowerCase())
  return name
}

/**
 * write-excel-file 4.1.1 keeps its shared-string table in a plain object, so a text cell whose value is
 * an Object.prototype member name ("__proto__", "constructor", "toString", "hasOwnProperty"...) is
 * silently dropped and the file is written corrupt (found by our tests; openpyxl cannot open it either).
 * Such strings are written as unique placeholders and put back into xl/sharedStrings.xml afterwards.
 */
const isRisky = (v: string) => v in Object.prototype
const xmlEscape = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export interface WriteReport {
  bytes: Uint8Array
  /** Cells whose control characters had to be removed because Excel cannot store them. */
  cleanedCells: number
}

/**
 * Writes a workbook with explicit cell types: strings are ALWAYS stored as text (never as formulas),
 * numbers as numbers, booleans and dates as such. Text beginning with "=" therefore stays text.
 */
export async function writeWorkbook(
  wb: Workbook,
  limits: DataLimits = DEFAULT_LIMITS,
): Promise<WriteReport> {
  if (wb.sheets.length === 0) throw new DevError('There is nothing to write.')
  if (wb.sheets.length > limits.maxSheets)
    throw new DevError(`At most ${limits.maxSheets} sheets can be written.`)
  let cleanedCells = 0
  const restore = new Map<string, string>()
  const used = new Set<string>()
  const sheets = wb.sheets.map((s) => {
    if (s.rows.length > limits.maxRows)
      throw new DevError(
        `Sheet "${s.name}" has more than ${limits.maxRows.toLocaleString('en-US')} rows.`,
      )
    const data = s.rows.map((row) => {
      if (row.length > limits.maxCols)
        throw new DevError(`Sheet "${s.name}" has more than ${limits.maxCols} columns.`)
      return row.map((c: Cell) => {
        if (c === null) return null
        if (typeof c === 'string') {
          if (c.length > limits.maxCellChars)
            throw new DevError(
              `A cell in "${s.name}" has ${c.length.toLocaleString('en-US')} characters. Excel allows at most ${limits.maxCellChars.toLocaleString('en-US')} per cell.`,
            )
          let v = c
          if (XML_BAD.test(v)) {
            cleanedCells++
            v = v.replace(XML_BAD, '')
          }
          XML_BAD.lastIndex = 0
          if (isRisky(v)) {
            const token = `OT${restore.size}`
            restore.set(token, v)
            v = token
          }
          return v === '' ? null : { value: v, type: String }
        }
        if (typeof c === 'number') return { value: c, type: Number }
        if (typeof c === 'boolean') return { value: c, type: Boolean }
        return { value: c, type: Date, format: 'yyyy-mm-dd hh:mm:ss' }
      })
    })
    return { sheet: sheetName(s.name, used), data }
  })
  const blob = await writeXlsxFile(sheets).toBlob()
  let bytes = new Uint8Array(await blob.arrayBuffer())
  if (restore.size > 0) {
    const files = unzipSync(bytes)
    const sst = files['xl/sharedStrings.xml']
    if (!sst) throw new DevError('The spreadsheet could not be written.')
    let xml = strFromU8(sst)
    for (const [token, original] of restore) xml = xml.split(token).join(xmlEscape(original))
    files['xl/sharedStrings.xml'] = strToU8(xml)
    bytes = zipSync(files)
  }
  return { bytes, cleanedCells }
}
