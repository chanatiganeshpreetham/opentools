import { useRef, useState } from 'react'
import type { Delimiter } from '../../lib/dev/csv'
import { runDataInWorker, type DataHandle } from '../../lib/data/dataRunner'
import { DEFAULT_LIMITS } from '../../lib/data/limits'
import {
  btnPrimary,
  btnSecondary,
  ErrorBox,
  FileDropzone,
  ResultPanel,
  Status,
  type ToolResult,
} from '../shared'
import { Select } from '../dev/parts'

interface Item {
  name: string
  bytes: Uint8Array
}

export default function CsvToXlsx() {
  const [files, setFiles] = useState<Item[]>([])
  const [numbers, setNumbers] = useState<'text' | 'auto'>('text')
  const [delimiter, setDelimiter] = useState<Delimiter | 'auto'>('auto')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notes, setNotes] = useState<string[]>([])
  const [result, setResult] = useState<ToolResult | null>(null)
  const handle = useRef<DataHandle | null>(null)

  const reset = () => {
    handle.current?.cancel()
    setFiles([])
    setResult(null)
    setError(null)
    setNotes([])
    setBusy(false)
  }

  const add = async (picked: File[]) => {
    setError(null)
    setResult(null)
    const next = [...files]
    for (const f of picked) {
      if (f.size > DEFAULT_LIMITS.maxFileBytes) {
        setError(
          `"${f.name}" is ${(f.size / 1024 / 1024).toFixed(1)} MB. The browser limit is ${DEFAULT_LIMITS.maxFileBytes / 1024 / 1024} MB.`,
        )
        continue
      }
      next.push({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })
    }
    if (next.length > DEFAULT_LIMITS.maxSheets) {
      setError(`At most ${DEFAULT_LIMITS.maxSheets} files can be combined into one workbook.`)
      return
    }
    setFiles(next)
  }

  const convert = async () => {
    setBusy(true)
    setError(null)
    const h = runDataInWorker({
      op: 'csv-to-xlsx',
      files: files.map((f) => ({ name: f.name, bytes: f.bytes.slice() })),
      options: { numbers, delimiter },
    })
    handle.current = h
    const r = await h.promise
    setBusy(false)
    if (!r.ok) return setError(r.message)
    setNotes(r.notes)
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
      {!result && (
        <FileDropzone
          accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
          multiple
          label="Choose CSV files or drop them here"
          hint="Each file becomes one sheet. Processed in your browser; nothing is uploaded."
          onFiles={(f) => void add(f)}
          disabled={busy}
        />
      )}
      {busy && <Status>Working...</Status>}
      <ErrorBox message={error} />
      {files.length > 0 && !result && (
        <div className="space-y-4">
          <ul aria-label="Files" className="text-sm">
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`} className="flex items-center gap-3">
                <span>{f.name}</span>
                <button
                  type="button"
                  className="min-h-[44px] underline"
                  onClick={() => setFiles(files.filter((_, j) => j !== i))}
                >
                  Remove {f.name}
                </button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-end gap-6">
            <Select
              label="Numbers"
              value={numbers}
              onChange={setNumbers}
              options={[
                ['text', 'Keep every cell as text (safest)'],
                ['auto', 'Store plain numbers as numbers'],
              ]}
            />
            <Select
              label="Delimiter"
              value={delimiter}
              onChange={setDelimiter}
              options={[
                ['auto', 'Detect automatically'],
                [',', 'Comma ,'],
                [';', 'Semicolon ;'],
                ['\t', 'Tab'],
                ['|', 'Pipe |'],
              ]}
            />
          </div>
          <div className="flex gap-3">
            <button
              type="button"
              className={btnPrimary}
              onClick={() => void convert()}
              disabled={busy}
            >
              Convert to Excel
            </button>
            <button type="button" className={btnSecondary} onClick={reset}>
              Clear
            </button>
          </div>
        </div>
      )}
      {result && (
        <>
          {notes.length > 0 && (
            <ul aria-label="Notes" className="text-sm text-slate-800">
              {notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
          <ResultPanel result={result} onReset={reset} />
        </>
      )}
      <p className="text-sm text-slate-700">
        Text is never turned into a formula: a cell such as =SUM(A1) is stored as text. In "text"
        mode every cell is text, so 007, 1.50 and long IDs are kept exactly. In "numbers" mode only
        values that print back identically (no leading zeros, no exponent, at most 15 digits) become
        numbers. Dates are not converted. Files that are not UTF-8 or UTF-16 are read as
        Windows-1252, and you are told when that happens. Empty trailing columns are not stored in
        an .xlsx file.
      </p>
    </div>
  )
}
