import { useMemo, useState } from 'react'
import { DevError } from '../../lib/dev/errors'
import { splitByColumn, splitByRows } from '../../lib/data/tableOps'
import { baseName } from '../../lib/download'
import { FileDropzone, ErrorBox } from '../shared'
import { Select } from '../dev/parts'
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

export default function SplitSpreadsheet() {
  const [t, setT] = useState<Loaded | null>(null)
  const [mode, setMode] = useState<'rows' | 'column'>('rows')
  const [n, setN] = useState(1000)
  const [col, setCol] = useState(0)
  const { error, busy, run } = useLoader()

  const parts = useMemo(() => {
    if (!t) return null
    try {
      return {
        list: mode === 'rows' ? splitByRows(t.rows, n) : splitByColumn(t.rows, col),
        err: null,
      }
    } catch (e) {
      return { list: null, err: e instanceof DevError ? e.message : 'This file cannot be split.' }
    }
  }, [t, mode, n, col])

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
          <p>
            {describeTable(t)}. The first row is treated as the header and repeated in every part.
          </p>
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
          <Select
            label="Split by"
            value={mode}
            onChange={setMode}
            options={[
              ['rows', 'Number of rows'],
              ['column', 'Distinct values of a column'],
            ]}
          />
          {mode === 'rows' ? (
            <label className="block">
              <span className="font-medium">Rows per file</span>
              <input
                type="number"
                min={1}
                className="mt-1 block rounded border px-2 py-1"
                value={n}
                onChange={(e) => setN(Number(e.target.value))}
              />
            </label>
          ) : (
            <Select
              label="Column"
              value={col}
              onChange={setCol}
              options={headerNames(t.rows).map((h, i): [number, string] => [i, h])}
            />
          )}
          {parts?.err && (
            <p role="alert" className="font-medium text-red-900">
              {parts.err}
            </p>
          )}
          {parts?.list && <p>{parts.list.length} files will be made, in a ZIP.</p>}
          <OutputBar
            parts={parts?.list ?? null}
            baseName={baseName(t.name) + '-split'}
            defaultFormat={t.kind}
            label="Split file"
            onReset={() => setT(null)}
          />
        </>
      )}
    </div>
  )
}
