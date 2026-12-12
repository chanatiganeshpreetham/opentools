import { useRef, useState } from 'react'
import { runDataInWorker, type DataHandle } from '../../lib/data/dataRunner'
import { DEFAULT_LIMITS } from '../../lib/data/limits'
import { baseName } from '../../lib/download'
import {
  btnPrimary,
  btnSecondary,
  ErrorBox,
  FileDropzone,
  ResultPanel,
  Status,
  type ToolResult,
} from '../shared'
import { Check, Select } from '../dev/parts'

interface SheetInfo {
  name: string
  rows: number
  cols: number
}

export default function XlsxToCsv() {
  const [file, setFile] = useState<{ name: string; bytes: Uint8Array } | null>(null)
  const [sheets, setSheets] = useState<SheetInfo[]>([])
  const [sheet, setSheet] = useState<string>('all')
  const [delimiter, setDelimiter] = useState<',' | ';' | '\t' | '|'>(',')
  const [bom, setBom] = useState(true)
  const [protect, setProtect] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ToolResult | null>(null)
  const handle = useRef<DataHandle | null>(null)

  const reset = () => {
    handle.current?.cancel()
    setFile(null)
    setSheets([])
    setResult(null)
    setError(null)
    setBusy(false)
    setSheet('all')
  }

  const load = async (f: File) => {
    reset()
    if (f.size > DEFAULT_LIMITS.maxFileBytes) {
      setError(
        `"${f.name}" is ${(f.size / 1024 / 1024).toFixed(1)} MB. The browser limit is ${DEFAULT_LIMITS.maxFileBytes / 1024 / 1024} MB.`,
      )
      return
    }
    setBusy(true)
    const bytes = new Uint8Array(await f.arrayBuffer())
    const h = runDataInWorker({ op: 'sheets', bytes: bytes.slice() })
    handle.current = h
    const r = await h.promise
    setBusy(false)
    if (!r.ok) return setError(r.message)
    setFile({ name: f.name, bytes })
    setSheets(r.sheets ?? [])
  }

  const convert = async () => {
    if (!file) return
    setBusy(true)
    setError(null)
    setResult(null)
    const h = runDataInWorker({
      op: 'xlsx-to-csv',
      bytes: file.bytes.slice(),
      baseName: baseName(file.name),
      sheet,
      csv: { delimiter, bom, protectFormulas: protect },
    })
    handle.current = h
    const r = await h.promise
    setBusy(false)
    if (!r.ok) return setError(r.message)
    if (r.file)
      setResult({
        filename: r.file.name,
        bytes: r.file.bytes,
        mime: r.file.mime,
        summary: r.summary,
      })
  }

  return (
    <div className="space-y-4">
      {!file && (
        <FileDropzone
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          label="Choose an Excel file (.xlsx) or drop it here"
          hint="Opened in your browser. Nothing is uploaded."
          onFiles={(f) => f[0] && void load(f[0])}
          disabled={busy}
        />
      )}
      {busy && <Status>Working...</Status>}
      <ErrorBox message={error} />
      {file && !result && (
        <div className="space-y-4">
          <p>
            <strong>{file.name}</strong>: {sheets.length} sheet{sheets.length === 1 ? '' : 's'}
          </p>
          <ul className="text-sm text-slate-800">
            {sheets.map((s) => (
              <li key={s.name}>
                {s.name}: {s.rows.toLocaleString('en-US')} rows, {s.cols} columns
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-end gap-6">
            <Select
              label="Sheet"
              value={sheet}
              onChange={setSheet}
              options={[
                ['all', sheets.length > 1 ? 'All sheets (ZIP of CSV files)' : 'The sheet'],
                ...sheets.map((s): [string, string] => [s.name, s.name]),
              ]}
            />
            <Select
              label="Delimiter"
              value={delimiter}
              onChange={setDelimiter}
              options={[
                [',', 'Comma ,'],
                [';', 'Semicolon ;'],
                ['\t', 'Tab'],
                ['|', 'Pipe |'],
              ]}
            />
            <Check label="Add a BOM so Excel reads UTF-8" checked={bom} onChange={setBom} />
            <Check
              label="Protect against spreadsheet formulas (adds ' before = + - @)"
              checked={protect}
              onChange={setProtect}
            />
          </div>
          <div className="flex gap-3">
            <button
              type="button"
              className={btnPrimary}
              onClick={() => void convert()}
              disabled={busy}
            >
              Convert to CSV
            </button>
            <button type="button" className={btnSecondary} onClick={reset}>
              Choose another file
            </button>
          </div>
        </div>
      )}
      {result && <ResultPanel result={result} onReset={reset} />}
      <p className="text-sm text-slate-700">
        Values only: formulas are not recalculated, so you get the last value Excel saved. Numbers
        keep the exact text stored in the file (a spreadsheet stores numbers as doubles, so digits
        beyond about 15 may already be gone in the file itself, and a stored negative zero appears
        as -0); cell formats such as percent or currency are not applied. Dates are written as
        YYYY-MM-DD (with the time when there is one). Hidden sheets are included. Password-protected
        and old .xls files are not supported.
      </p>
    </div>
  )
}
