import { useRef, useState, type ReactNode } from 'react'
import { runDataInWorker, type DataHandle } from '../../lib/data/dataRunner'
import { DEFAULT_LIMITS } from '../../lib/data/limits'
import type { OutPart } from '../../lib/data/jobs'
import { baseName } from '../../lib/download'
import { Check, Select } from '../dev/parts'
import { btnPrimary, btnSecondary, ErrorBox, ResultPanel, Status, type ToolResult } from '../shared'

export interface Loaded {
  name: string
  kind: 'csv' | 'xlsx'
  bytes: Uint8Array
  sheets: string[]
  sheet: string
  rows: string[][]
}

export const TABLE_ACCEPT =
  '.csv,.tsv,.txt,.xlsx,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

/** Reads a CSV or .xlsx file (one sheet) in the worker. Throws an Error with a user-facing message. */
export async function loadTable(f: File, sheet?: string, prior?: Uint8Array): Promise<Loaded> {
  if (f.size > DEFAULT_LIMITS.maxFileBytes)
    throw new Error(
      `"${f.name}" is ${(f.size / 1024 / 1024).toFixed(1)} MB. The browser limit is ${DEFAULT_LIMITS.maxFileBytes / 1024 / 1024} MB.`,
    )
  const bytes = prior ?? new Uint8Array(await f.arrayBuffer())
  const kind = f.name.toLowerCase().endsWith('.xlsx') ? 'xlsx' : 'csv'
  const r = await runDataInWorker({
    op: 'read-table',
    source: { kind, bytes: bytes.slice(), sheet },
  }).promise
  if (!r.ok) throw new Error(r.message)
  const sheets = r.sheets?.map((s) => s.name) ?? []
  return { name: f.name, kind, bytes, sheets, sheet: sheet ?? sheets[0] ?? '', rows: r.rows ?? [] }
}

export function describeTable(t: Loaded): string {
  const cols = t.rows.reduce((w, r) => Math.max(w, r.length), 0)
  return `${t.name}: ${t.rows.length.toLocaleString('en-US')} rows, ${cols} columns`
}

/** Header names (row 1) for column pickers; falls back to "Column N". */
export function headerNames(rows: string[][]): string[] {
  const w = rows.reduce((m, r) => Math.max(m, r.length), 0)
  return Array.from({ length: w }, (_, i) => (rows[0]?.[i] ? rows[0][i] : `Column ${i + 1}`))
}

export function SheetPicker({ t, onChange }: { t: Loaded; onChange: (sheet: string) => void }) {
  if (t.sheets.length < 2) return null
  return (
    <Select
      label={`Sheet of ${t.name}`}
      value={t.sheet}
      onChange={onChange}
      options={t.sheets.map((n): [string, string] => [n, n])}
    />
  )
}

/** Output format options, the create button, and the result panel. */
export function OutputBar(props: {
  parts: OutPart[] | null
  baseName: string
  defaultFormat?: 'csv' | 'xlsx'
  disabled?: boolean
  onReset: () => void
  label?: string
  children?: ReactNode
}) {
  const [format, setFormat] = useState<'csv' | 'xlsx'>(props.defaultFormat ?? 'csv')
  const [numbers, setNumbers] = useState<'text' | 'auto'>('text')
  const [bom, setBom] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ToolResult | null>(null)
  const handle = useRef<DataHandle | null>(null)

  const make = async () => {
    if (!props.parts) return
    setBusy(true)
    setError(null)
    const h = runDataInWorker({
      op: 'write-table',
      parts: props.parts,
      format,
      numbers,
      bom,
      baseName: props.baseName,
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

  if (result)
    return (
      <ResultPanel
        result={result}
        onReset={() => {
          setResult(null)
          props.onReset()
        }}
      />
    )
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-6">
        <Select
          label="Save as"
          value={format}
          onChange={setFormat}
          options={[
            ['csv', 'CSV'],
            ['xlsx', 'Excel (.xlsx)'],
          ]}
        />
        {format === 'csv' ? (
          <Check label="Add a BOM so Excel reads UTF-8" checked={bom} onChange={setBom} />
        ) : (
          <Select
            label="Numbers"
            value={numbers}
            onChange={setNumbers}
            options={[
              ['text', 'Keep every cell as text (safest)'],
              ['auto', 'Store plain numbers as numbers'],
            ]}
          />
        )}
      </div>
      {props.children}
      <div className="flex gap-3">
        <button
          type="button"
          className={btnPrimary}
          disabled={busy || props.disabled || !props.parts}
          onClick={() => void make()}
        >
          {props.label ?? 'Create file'}
        </button>
        <button type="button" className={btnSecondary} onClick={props.onReset}>
          Start over
        </button>
      </div>
      {busy && <Status>Working...</Status>}
      <ErrorBox message={error} />
    </div>
  )
}

/** Loads the first picked file with the given loader runner; used by the single-file tools. */
export function pickFirst(
  files: File[],
  run: <T>(fn: () => Promise<T>) => Promise<T | undefined>,
  set: (t: Loaded) => void,
): void {
  const first = files[0]
  if (first) void run(async () => set(await loadTable(first)))
}

export function useLoader() {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const run = async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    setError(null)
    setBusy(true)
    try {
      return await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The file could not be read.')
      return undefined
    } finally {
      setBusy(false)
    }
  }
  return { error, busy, run, setError }
}

export { baseName }
