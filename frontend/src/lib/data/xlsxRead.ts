import readXlsxFile from 'read-excel-file/universal-single-thread'
import { DevError } from '../dev/errors'
import { DEFAULT_LIMITS, type DataLimits } from './limits'
import type { Cell, Sheet, Workbook } from './table'
import { guardZip } from './zipGuard'

/**
 * Reads an .xlsx file into values (never formulas). Numbers keep the exact text stored in the file
 * (no 15-digit rounding), dates become Date objects (1900 and 1904 systems handled by the reader),
 * formulas give their last saved value, and cell formatting (percent, currency, 0.00) is not applied.
 */
export async function readWorkbook(
  bytes: Uint8Array,
  limits: DataLimits = DEFAULT_LIMITS,
): Promise<Workbook> {
  if (bytes.length === 0) throw new DevError('The file is empty.')
  if (bytes.length > limits.maxFileBytes)
    throw new DevError(
      `The file is ${(bytes.length / 1024 / 1024).toFixed(1)} MB. The browser limit is ${limits.maxFileBytes / 1024 / 1024} MB.`,
    )
  guardZip(bytes, limits)
  let raw: { sheet: string; data: (string | boolean | Date | null)[][] }[]
  try {
    raw = (await readXlsxFile<string>(new Blob([bytes as BlobPart]), {
      parseNumber: (s) => s,
      trim: false,
    })) as typeof raw
  } catch {
    throw new DevError(
      'This file could not be read as an .xlsx spreadsheet. It may be damaged, password-protected, or an older .xls file.',
    )
  }
  if (raw.length === 0) throw new DevError('The workbook contains no sheets.')
  if (raw.length > limits.maxSheets)
    throw new DevError(`The workbook has ${raw.length} sheets. The limit is ${limits.maxSheets}.`)
  const sheets: Sheet[] = raw.map((s) => {
    if (s.data.length > limits.maxRows)
      throw new DevError(
        `Sheet "${s.sheet}" has ${s.data.length.toLocaleString('en-US')} rows. The limit is ${limits.maxRows.toLocaleString('en-US')}.`,
      )
    const width = s.data.reduce((w, r) => Math.max(w, r.length), 0)
    if (width > limits.maxCols)
      throw new DevError(`Sheet "${s.sheet}" has ${width} columns. The limit is ${limits.maxCols}.`)
    return { name: s.sheet, rows: s.data as Cell[][] }
  })
  return { sheets }
}
