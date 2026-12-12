import { useRef, useState } from 'react'
import { runDataInWorker, type DataHandle } from '../../lib/data/dataRunner'
import type { DedupeOptions } from '../../lib/data/dedupe'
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

interface Source {
  name: string
  kind: 'csv' | 'xlsx'
  bytes: Uint8Array
}

export default function RemoveDuplicates() {
  const [src, setSrc] = useState<Source | null>(null)
  const [sheets, setSheets] = useState<string[]>([])
  const [sheet, setSheet] = useState('')
  const [firstRow, setFirstRow] = useState<string[]>([])
  const [rowCount, setRowCount] = useState(0)
  const [hasHeader, setHasHeader] = useState(true)
  const [chosen, setChosen] = useState<number[]>([])
  const [caseInsensitive, setCaseInsensitive] = useState(false)
  const [trim, setTrim] = useState(false)
  const [normalizeUnicode, setNormalizeUnicode] = useState(false)
  const [keep, setKeep] = useState<'first' | 'last'>('first')
  const [output, setOutput] = useState<'same' | 'csv'>('same')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notes, setNotes] = useState<string[]>([])
  const [result, setResult] = useState<ToolResult | null>(null)
  const handle = useRef<DataHandle | null>(null)

  const reset = () => {
    handle.current?.cancel()
    setSrc(null)
    setSheets([])
    setSheet('')
    setFirstRow([])
    setChosen([])
    setResult(null)
    setNotes([])
    setError(null)
    setBusy(false)
  }

  const open = async (s: Source, sheetName?: string) => {
    setBusy(true)
    setError(null)
    const h = runDataInWorker({
      op: 'table-open',
      source: { kind: s.kind, bytes: s.bytes.slice(), sheet: sheetName },
    })
    handle.current = h
    const r = await h.promise
    setBusy(false)
    if (!r.ok) {
      setSrc(null)
      return setError(r.message)
    }
    setSrc(s)
    setFirstRow(r.firstRow ?? [])
    setRowCount(r.rowCount ?? 0)
    setChosen([])
    if (r.sheets?.length) {
      setSheets(r.sheets.map((x) => x.name))
      setSheet(sheetName ?? r.sheets[0]?.name ?? '')
    }
  }

  const load = async (f: File) => {
    reset()
    if (f.size > DEFAULT_LIMITS.maxFileBytes) {
      setError(
        `"${f.name}" is ${(f.size / 1024 / 1024).toFixed(1)} MB. The browser limit is ${DEFAULT_LIMITS.maxFileBytes / 1024 / 1024} MB.`,
      )
      return
    }
    const kind = f.name.toLowerCase().endsWith('.xlsx') ? 'xlsx' : 'csv'
    await open({ name: f.name, kind, bytes: new Uint8Array(await f.arrayBuffer()) })
  }

  const run = async () => {
    if (!src) return
    setBusy(true)
    setError(null)
    const options: DedupeOptions = {
      columns: chosen,
      caseInsensitive,
      trim,
      normalizeUnicode,
      keep,
      hasHeader,
    }
    const h = runDataInWorker({
      op: 'dedupe',
      source: { kind: src.kind, bytes: src.bytes.slice(), sheet },
      options,
      output,
      baseName: baseName(src.name),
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

  const colName = (i: number) =>
    hasHeader && firstRow[i] ? `${firstRow[i]} (column ${i + 1})` : `Column ${i + 1}`

  return (
    <div className="space-y-4">
      {!src && (
        <FileDropzone
          accept=".csv,.tsv,.txt,.xlsx,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          label="Choose a CSV or Excel (.xlsx) file or drop it here"
          hint="Processed in your browser. Nothing is uploaded."
          onFiles={(f) => f[0] && void load(f[0])}
          disabled={busy}
        />
      )}
      {busy && <Status>Working...</Status>}
      <ErrorBox message={error} />
      {src && !result && (
        <div className="space-y-4">
          <p>
            <strong>{src.name}</strong>: {rowCount.toLocaleString('en-US')} rows
          </p>
          {sheets.length > 1 && (
            <Select
              label="Sheet"
              value={sheet}
              onChange={(v) => void open(src, v)}
              options={sheets.map((n): [string, string] => [n, n])}
            />
          )}
          <Check label="The first row is a header" checked={hasHeader} onChange={setHasHeader} />
          <fieldset>
            <legend className="font-medium">Columns that define a duplicate</legend>
            <p className="text-sm text-slate-700">
              Leave all unticked to compare whole rows. Tick some to compare only those columns.
            </p>
            <div className="mt-2 flex flex-wrap gap-x-6">
              {firstRow.map((_, i) => (
                <Check
                  key={i}
                  label={colName(i)}
                  checked={chosen.includes(i)}
                  onChange={(on) =>
                    setChosen(
                      on ? [...chosen, i].sort((a, b) => a - b) : chosen.filter((c) => c !== i),
                    )
                  }
                />
              ))}
            </div>
          </fieldset>
          <div className="flex flex-wrap items-end gap-6">
            <Check
              label="Ignore upper/lower case"
              checked={caseInsensitive}
              onChange={setCaseInsensitive}
            />
            <Check label="Ignore spaces at the start and end" checked={trim} onChange={setTrim} />
            <Check
              label="Treat accented letters written in different ways as equal"
              checked={normalizeUnicode}
              onChange={setNormalizeUnicode}
            />
          </div>
          <div className="flex flex-wrap items-end gap-6">
            <Select
              label="Which copy to keep"
              value={keep}
              onChange={setKeep}
              options={[
                ['first', 'The first one'],
                ['last', 'The last one'],
              ]}
            />
            {src.kind === 'xlsx' && (
              <Select
                label="Save as"
                value={output}
                onChange={setOutput}
                options={[
                  ['same', 'Excel (.xlsx)'],
                  ['csv', 'CSV'],
                ]}
              />
            )}
          </div>
          <div className="flex gap-3">
            <button type="button" className={btnPrimary} onClick={() => void run()} disabled={busy}>
              Remove duplicates
            </button>
            <button type="button" className={btnSecondary} onClick={reset}>
              Choose another file
            </button>
          </div>
        </div>
      )}
      {result && (
        <>
          <ul aria-label="Details" className="text-sm text-slate-800">
            {notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
          <ResultPanel result={result} onReset={reset} />
        </>
      )}
      <p className="text-sm text-slate-700">
        Text is compared exactly unless you tick an option; 007 and 7 are different. Remaining rows
        keep their original order. For Excel files only the chosen sheet is written, with values
        only (formulas become their last saved value, and formatting is not kept).
      </p>
    </div>
  )
}
