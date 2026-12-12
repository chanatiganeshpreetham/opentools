import { useMemo, useState } from 'react'
import { DevError } from '../../lib/dev/errors'
import { cleanTable, NO_CLEAN, type CleanOptions } from '../../lib/data/tableOps'
import { baseName } from '../../lib/download'
import { FileDropzone, ErrorBox } from '../shared'
import { Check, Select } from '../dev/parts'
import {
  describeTable,
  pickFirst,
  headerNames,
  loadTable,
  OutputBar,
  SheetPicker,
  TABLE_ACCEPT,
  useLoader,
  type Loaded,
} from './tableShared'

export default function CleanSpreadsheet() {
  const [t, setT] = useState<Loaded | null>(null)
  const [o, setO] = useState<CleanOptions>(NO_CLEAN)
  const { error, busy, run } = useLoader()
  const set = <K extends keyof CleanOptions>(k: K, v: CleanOptions[K]) =>
    setO((p) => ({ ...p, [k]: v }))

  const res = useMemo(() => {
    if (!t) return null
    try {
      return { r: cleanTable(t.rows, o), err: null }
    } catch (e) {
      return {
        r: null,
        err: e instanceof DevError ? e.message : 'These options cannot be applied.',
      }
    }
  }, [t, o])
  const names = t ? headerNames(t.rows) : []

  return (
    <div className="space-y-4">
      {!t && (
        <FileDropzone
          accept={TABLE_ACCEPT}
          label="Choose a CSV or Excel file or drop it here"
          hint="Processed in your browser. Nothing is uploaded."
          onFiles={(f) => pickFirst(f, run, setT)}
          disabled={busy}
        />
      )}
      <ErrorBox message={error} />
      {t && (
        <>
          <p>{describeTable(t)}</p>
          <SheetPicker
            t={t}
            onChange={(s) =>
              void run(async () =>
                setT({
                  ...(await loadTable(new File([t.bytes.slice()], t.name), s, t.bytes)),
                  sheets: t.sheets,
                }),
              )
            }
          />
          <fieldset className="space-y-2">
            <legend className="font-medium">Cleaning steps</legend>
            <Check
              label="Trim spaces at the start and end of each cell"
              checked={o.trim}
              onChange={(v) => set('trim', v)}
            />
            <Check
              label="Collapse repeated spaces into one"
              checked={o.collapseSpaces}
              onChange={(v) => set('collapseSpaces', v)}
            />
            <Check
              label="Normalise line endings inside cells to LF"
              checked={o.normaliseLineEndings}
              onChange={(v) => set('normaliseLineEndings', v)}
            />
            <Check
              label="Remove empty rows"
              checked={o.removeEmptyRows}
              onChange={(v) => set('removeEmptyRows', v)}
            />
            <Check
              label="Remove empty columns"
              checked={o.removeEmptyColumns}
              onChange={(v) => set('removeEmptyColumns', v)}
            />
          </fieldset>
          <Select
            label="Change case"
            value={o.textCase}
            onChange={(v) => set('textCase', v)}
            options={[
              ['none', 'Leave as is'],
              ['upper', 'UPPER CASE'],
              ['lower', 'lower case'],
            ]}
          />
          <div className="flex flex-wrap gap-4">
            <label className="block">
              <span className="font-medium">Find (plain text)</span>
              <input
                className="mt-1 block rounded border px-2 py-1"
                value={o.find}
                onChange={(e) => set('find', e.target.value)}
              />
            </label>
            <label className="block">
              <span className="font-medium">Replace with</span>
              <input
                className="mt-1 block rounded border px-2 py-1"
                value={o.replace}
                onChange={(e) => set('replace', e.target.value)}
              />
            </label>
          </div>
          <fieldset>
            <legend className="font-medium">Drop columns</legend>
            {names.map((h, i) => (
              <Check
                key={i}
                label={h}
                checked={o.dropColumns.includes(i)}
                onChange={(v) =>
                  set(
                    'dropColumns',
                    v ? [...o.dropColumns, i] : o.dropColumns.filter((x) => x !== i),
                  )
                }
              />
            ))}
          </fieldset>
          <fieldset>
            <legend className="font-medium">Rename headers (the first row is the header)</legend>
            {names.map((h, i) => (
              <label key={i} className="mt-1 flex items-center gap-2">
                <span className="w-40 truncate">{h}</span>
                <input
                  aria-label={`New name for ${h}`}
                  className="rounded border px-2 py-1"
                  value={o.rename[i] ?? ''}
                  onChange={(e) => set('rename', { ...o.rename, [i]: e.target.value })}
                />
              </label>
            ))}
          </fieldset>
          {res?.err && (
            <p role="alert" className="font-medium text-red-900">
              {res.err}
            </p>
          )}
          {res?.r && (
            <div>
              <p role="status" className="font-medium">
                {res.r.changedCells} cells changed, {res.r.removedRows} rows and{' '}
                {res.r.removedColumns} columns removed.
              </p>
              <table className="mt-2 text-sm">
                <caption className="text-left">Preview of the first 50 rows</caption>
                <tbody>
                  {res.r.rows.slice(0, 50).map((r, i) => (
                    <tr key={i}>
                      {r.map((v, j) => (
                        <td key={j} className="border px-2 py-0.5">
                          {v}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <OutputBar
            parts={res?.r ? [{ name: baseName(t.name) + '-clean', rows: res.r.rows }] : null}
            baseName={baseName(t.name) + '-clean'}
            defaultFormat={t.kind}
            label="Create cleaned file"
            onReset={() => {
              setT(null)
              setO(NO_CLEAN)
            }}
          />
        </>
      )}
    </div>
  )
}
