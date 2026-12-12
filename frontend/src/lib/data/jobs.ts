import { DevError } from '../dev/errors'
import { csvToWorkbook, workbookToCsvFiles, type CsvToWorkbookOptions } from './convert'
import { readWorkbook } from './xlsxRead'
import { writeWorkbook } from './xlsxWrite'
import { zipFiles } from '../zip'
import { dedupe, type DedupeOptions } from './dedupe'
import { decodeText } from './encoding'
import { detectDelimiter, parseCsv, stringifyCsv, type Delimiter } from '../dev/csv'
import { cellText, sheetToStrings, type Cell, type CsvOptions, type Sheet } from './table'

export interface TableSource {
  kind: 'csv' | 'xlsx'
  bytes: Uint8Array
  /** Sheet name for xlsx (first sheet when omitted). */
  sheet?: string
}

export interface OutPart {
  name: string
  rows: string[][]
}

export type DataRequest =
  | { op: 'read-table'; source: TableSource }
  | {
      op: 'write-table'
      parts: OutPart[]
      format: 'csv' | 'xlsx'
      numbers: 'text' | 'auto'
      bom: boolean
      /** Base name of the single output file, or of the ZIP when there are several parts. */
      baseName: string
    }
  | { op: 'table-open'; source: TableSource }
  | {
      op: 'dedupe'
      source: TableSource
      options: DedupeOptions
      output: 'same' | 'csv'
      baseName: string
    }
  | { op: 'sheets'; bytes: Uint8Array }
  | {
      op: 'xlsx-to-csv'
      bytes: Uint8Array
      baseName: string
      sheet: string | 'all'
      csv: CsvOptions
    }
  | {
      op: 'csv-to-xlsx'
      files: { name: string; bytes: Uint8Array }[]
      options: Omit<CsvToWorkbookOptions, never>
    }

export type DataResponse =
  | {
      ok: true
      sheets?: { name: string; rows: number; cols: number }[]
      /** table-open: the first row (column names when there is a header) and the row count. */
      firstRow?: string[]
      /** read-table: every row of the chosen sheet as text. */
      rows?: string[][]
      rowCount?: number
      file?: { name: string; bytes: Uint8Array; mime: string }
      notes: string[]
      summary: string
    }
  | { ok: false; message: string }

const CRLF = '\r\n' as const
const BOM = String.fromCharCode(0xfeff)
const plural = (n: number, w: string) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`

async function loadSheet(
  src: TableSource,
): Promise<{ sheets: string[]; sheet: Sheet; delimiter: Delimiter }> {
  if (src.kind === 'xlsx') {
    const wb = await readWorkbook(src.bytes)
    const sheet = wb.sheets.find((x) => x.name === src.sheet) ?? wb.sheets[0]
    if (!sheet) throw new DevError('The workbook contains no sheets.')
    return { sheets: wb.sheets.map((x) => x.name), sheet, delimiter: ',' }
  }
  if (src.bytes.length === 0) throw new DevError('The file is empty.')
  const text = decodeText(src.bytes).text
  const delimiter = detectDelimiter(text)
  const rows = parseCsv(text, delimiter)
  if (rows.length === 0) throw new DevError('The file has no rows.')
  return { sheets: [], sheet: { name: 'Sheet1', rows: rows as Cell[][] }, delimiter }
}

/** Pure job runner: used by the worker and directly by tests. */
export async function runDataJob(req: DataRequest): Promise<DataResponse> {
  try {
    if (req.op === 'read-table') {
      const { sheets, sheet } = await loadSheet(req.source)
      const rows = sheetToStrings(sheet)
      return {
        ok: true,
        notes: [],
        summary: '',
        sheets: sheets.map((n) => ({ name: n, rows: 0, cols: 0 })),
        rows,
        rowCount: rows.length,
      }
    }
    if (req.op === 'write-table') {
      if (req.parts.length === 0) throw new DevError('There is nothing to write.')
      const files = await Promise.all(
        req.parts.map(async (p) => {
          if (req.format === 'csv') {
            const text = (req.bom ? BOM : '') + stringifyCsv(p.rows, { delimiter: ',', eol: CRLF })
            return { name: `${p.name}.csv`, bytes: new TextEncoder().encode(text) }
          }
          const r = csvToWorkbook(
            [{ name: p.name, text: stringifyCsv(p.rows, { delimiter: ',', eol: CRLF }) }],
            { numbers: req.numbers, delimiter: ',' },
          )
          return { name: `${p.name}.xlsx`, bytes: (await writeWorkbook(r.workbook)).bytes }
        }),
      )
      const mime =
        req.format === 'csv'
          ? 'text/csv'
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      const rows = req.parts.reduce((a, p) => a + p.rows.length, 0)
      const first = files[0]
      if (files.length === 1 && first)
        return {
          ok: true,
          notes: [],
          summary: `${plural(rows, 'row')} written.`,
          file: { name: `${req.baseName}.${req.format}`, bytes: first.bytes, mime },
        }
      return {
        ok: true,
        notes: [],
        summary: `${plural(files.length, 'file')} (${plural(rows, 'row')}) written in a ZIP.`,
        file: { name: `${req.baseName}.zip`, bytes: zipFiles(files), mime: 'application/zip' },
      }
    }
    if (req.op === 'table-open') {
      const { sheets, sheet } = await loadSheet(req.source)
      const strings = sheetToStrings(sheet)
      return {
        ok: true,
        notes: [],
        summary: '',
        sheets: sheets.map((n) => ({ name: n, rows: 0, cols: 0 })),
        firstRow: strings[0] ?? [],
        rowCount: strings.length,
      }
    }
    if (req.op === 'dedupe') {
      const { sheet, delimiter } = await loadSheet(req.source)
      const strings = sheetToStrings(sheet)
      const r = dedupe(strings, req.options)
      const drop = new Set(r.removedRows.map((n) => n - 1))
      const kept = sheet.rows.filter((_, i) => !drop.has(i))
      const summary = `${plural(r.removed, 'duplicate row')} removed; ${plural(r.kept, 'row')} kept.`
      const notes = r.removedRows.length
        ? [
            `Removed input rows: ${r.removedRows.slice(0, 50).join(', ')}${r.removedRows.length > 50 ? `, and ${r.removedRows.length - 50} more` : ''}.`,
          ]
        : ['No duplicates were found, so the file is unchanged.']
      if (req.source.kind === 'xlsx' && req.output === 'same') {
        const out = await writeWorkbook({ sheets: [{ name: sheet.name, rows: kept }] })
        return {
          ok: true,
          notes,
          summary,
          file: {
            name: `${req.baseName}-deduplicated.xlsx`,
            bytes: out.bytes,
            mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          },
        }
      }
      const text = stringifyCsv(
        kept.map((row) => row.map(cellText)),
        {
          delimiter: req.source.kind === 'csv' ? delimiter : ',',
          eol: '\r\n',
        },
      )
      return {
        ok: true,
        notes,
        summary,
        file: {
          name: `${req.baseName}-deduplicated.csv`,
          bytes: new TextEncoder().encode(text),
          mime: 'text/csv',
        },
      }
    }
    if (req.op === 'sheets') {
      const wb = await readWorkbook(req.bytes)
      return {
        ok: true,
        notes: [],
        summary: '',
        sheets: wb.sheets.map((s) => ({
          name: s.name,
          rows: s.rows.length,
          cols: s.rows.reduce((w, r) => Math.max(w, r.length), 0),
        })),
      }
    }
    if (req.op === 'xlsx-to-csv') {
      const wb = await readWorkbook(req.bytes)
      const files = workbookToCsvFiles(wb, { ...req.csv, sheet: req.sheet, baseName: req.baseName })
      const rows = (req.sheet === 'all' ? wb.sheets : wb.sheets.filter((s) => s.name === req.sheet))
        .map((s) => s.rows.length)
        .reduce((a, b) => a + b, 0)
      if (files.length === 1) {
        const f = files[0] ?? { name: '', bytes: new Uint8Array() }
        return {
          ok: true,
          notes: [],
          summary: `${plural(rows, 'row')} written to CSV.`,
          file: { name: f.name, bytes: f.bytes, mime: 'text/csv' },
        }
      }
      return {
        ok: true,
        notes: [],
        summary: `${plural(files.length, 'sheet')} (${plural(rows, 'row')}) written as separate CSV files in a ZIP.`,
        file: { name: `${req.baseName}-csv.zip`, bytes: zipFiles(files), mime: 'application/zip' },
      }
    }
    const { decodeText } = await import('./encoding')
    const notes: string[] = []
    const inputs = req.files.map((f) => {
      const d = decodeText(f.bytes)
      if (d.note) notes.push(`${f.name}: ${d.note}`)
      return { name: f.name, text: d.text }
    })
    const r = csvToWorkbook(inputs, req.options)
    notes.push(...r.notes)
    const out = await writeWorkbook(r.workbook)
    if (out.cleanedCells > 0)
      notes.push(
        `${plural(out.cleanedCells, 'cell')} contained control characters that Excel cannot store; they were removed.`,
      )
    const rows = r.workbook.sheets.reduce((a, s) => a + s.rows.length, 0)
    const base = inputs.length === 1 ? r.workbook.sheets[0]?.name || 'sheet' : 'combined'
    return {
      ok: true,
      notes,
      summary: `${plural(rows, 'row')} in ${plural(r.workbook.sheets.length, 'sheet')} written.`,
      file: {
        name: `${base}.xlsx`,
        bytes: out.bytes,
        mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      },
    }
  } catch (e) {
    return {
      ok: false,
      message:
        e instanceof DevError ? e.message : 'The file could not be converted. It may be damaged.',
    }
  }
}
