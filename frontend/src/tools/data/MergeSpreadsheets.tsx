import { useMemo, useState } from 'react'
import { DevError } from '../../lib/dev/errors'
import { mergeTables, planMerge, type MergeMode } from '../../lib/data/tableOps'
import { baseName } from '../../lib/download'
import { FileDropzone, ErrorBox } from '../shared'
import { Check, Select } from '../dev/parts'
import {
  describeTable,
  loadTable,
  OutputBar,
  SheetPicker,
  TABLE_ACCEPT,
  useLoader,
  type Loaded,
} from './tableShared'

export default function MergeSpreadsheets() {
  const [files, setFiles] = useState<Loaded[]>([])
  const [mode, setMode] = useState<MergeMode>('header')
  const [source, setSource] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const { error, busy, run } = useLoader()

  const add = (picked: File[]) =>
    void run(async () => {
      const next: Loaded[] = []
      for (const f of picked) next.push(await loadTable(f))
      setFiles((cur) => [...cur, ...next])
      setConfirmed(false)
    })
  const changeSheet = (i: number, sheet: string) =>
    void run(async () => {
      const cur = files[i]
      if (!cur) return
      const upd = await loadTable(new File([cur.bytes.slice()], cur.name), sheet, cur.bytes)
      setFiles((all) => all.map((x, k) => (k === i ? { ...upd, sheets: cur.sheets } : x)))
      setConfirmed(false)
    })

  const planned = useMemo(() => {
    if (files.length < 2) return null
    const inputs = files.map((f) => ({ name: f.name, rows: f.rows }))
    try {
      return {
        plan: planMerge(inputs, mode),
        rows: mergeTables(inputs, mode, { sourceColumn: source }),
        err: null,
      }
    } catch (e) {
      return {
        plan: null,
        rows: null,
        err: e instanceof DevError ? e.message : 'These files cannot be merged.',
      }
    }
  }, [files, mode, source])

  const needsConfirm = (planned?.plan?.mismatches.length ?? 0) > 0
  return (
    <div className="space-y-4">
      <FileDropzone
        accept={TABLE_ACCEPT}
        multiple
        label="Choose two or more CSV or Excel files, or drop them here"
        hint="Processed in your browser. Nothing is uploaded."
        onFiles={add}
        disabled={busy}
      />
      <ErrorBox message={error} />
      {files.length > 0 && (
        <ul className="space-y-2">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex flex-wrap items-end gap-4">
              <span>{describeTable(f)}</span>
              <SheetPicker t={f} onChange={(s) => changeSheet(i, s)} />
              <button
                type="button"
                className="underline"
                onClick={() => setFiles(files.filter((_, k) => k !== i))}
              >
                Remove {f.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      {files.length >= 2 && (
        <>
          <Select
            label="Match columns"
            value={mode}
            onChange={(v) => {
              setMode(v)
              setConfirmed(false)
            }}
            options={[
              ['header', 'By header name'],
              ['position', 'By position'],
            ]}
          />
          <Check
            label="Add a Source column with the file name"
            checked={source}
            onChange={setSource}
          />
          {planned?.err && (
            <p role="alert" className="font-medium text-red-900">
              {planned.err}
            </p>
          )}
          {planned?.plan && (
            <div>
              <p className="font-medium">Output columns: {planned.plan.columns.join(', ')}</p>
              {needsConfirm && (
                <div
                  role="group"
                  aria-label="Column differences"
                  className="mt-2 rounded border border-amber-600 p-3"
                >
                  <p className="font-medium">The files do not have the same columns:</p>
                  <ul className="list-disc pl-5">
                    {planned.plan.mismatches.map((m) => (
                      <li key={m}>{m}</li>
                    ))}
                  </ul>
                  <Check
                    label="I have checked this mapping and want to merge"
                    checked={confirmed}
                    onChange={setConfirmed}
                  />
                </div>
              )}
              <p className="mt-2">{(planned.rows?.length ?? 1) - 1} data rows will be written.</p>
            </div>
          )}
          <OutputBar
            parts={
              planned?.rows && (!needsConfirm || confirmed)
                ? [{ name: 'merged', rows: planned.rows }]
                : null
            }
            baseName={baseName(files[0]?.name ?? 'merged') + '-merged'}
            label="Merge files"
            onReset={() => {
              setFiles([])
              setConfirmed(false)
            }}
          />
        </>
      )}
    </div>
  )
}
