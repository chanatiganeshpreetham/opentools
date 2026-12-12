import { useMemo, useState } from 'react'
import { DevError } from '../../lib/dev/errors'
import { compareReport, compareTables } from '../../lib/data/tableOps'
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

export default function CompareSpreadsheets() {
  const [a, setA] = useState<Loaded | null>(null)
  const [b, setB] = useState<Loaded | null>(null)
  const [key, setKey] = useState('')
  const { error, busy, run } = useLoader()
  const shared = useMemo(
    () => (a && b ? headerNames(a.rows).filter((h) => b.rows[0]?.includes(h)) : []),
    [a, b],
  )
  const keyName = useMemo(() => (shared.includes(key) ? key : (shared[0] ?? '')), [shared, key])

  const cmp = useMemo(() => {
    if (!a || !b || !keyName) return null
    try {
      return { r: compareTables(a.rows, b.rows, keyName), err: null }
    } catch (e) {
      return { r: null, err: e instanceof DevError ? e.message : 'These files cannot be compared.' }
    }
  }, [a, b, keyName])
  const sheetChange = (t: Loaded, set: (t: Loaded) => void, s: string) =>
    void run(async () =>
      set({
        ...(await loadTable(new File([t.bytes.slice()], t.name), s, t.bytes)),
        sheets: t.sheets,
      }),
    )

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          {!a ? (
            <FileDropzone
              accept={TABLE_ACCEPT}
              label="Choose the first (original) file"
              onFiles={(f) => pickFirst(f, run, setA)}
              disabled={busy}
            />
          ) : (
            <>
              <p>Original: {describeTable(a)}</p>
              <SheetPicker t={a} onChange={(s) => sheetChange(a, setA, s)} />
            </>
          )}
        </div>
        <div>
          {!b ? (
            <FileDropzone
              accept={TABLE_ACCEPT}
              label="Choose the second (changed) file"
              onFiles={(f) => pickFirst(f, run, setB)}
              disabled={busy}
            />
          ) : (
            <>
              <p>Changed: {describeTable(b)}</p>
              <SheetPicker t={b} onChange={(s) => sheetChange(b, setB, s)} />
            </>
          )}
        </div>
      </div>
      <p className="text-sm">
        Processed in your browser. Nothing is uploaded. Both files need a header row; columns are
        matched by name and rows by the key column.
      </p>
      <ErrorBox message={error} />
      {a && b && shared.length === 0 && (
        <p role="alert" className="font-medium text-red-900">
          The two files have no column name in common.
        </p>
      )}
      {a && b && shared.length > 0 && (
        <>
          <Select
            label="Key column (must be unique)"
            value={keyName}
            onChange={setKey}
            options={shared.map((h): [string, string] => [h, h])}
          />
          {cmp?.err && (
            <p role="alert" className="font-medium text-red-900">
              {cmp.err}
            </p>
          )}
          {cmp?.r && (
            <div>
              <p role="status" className="font-medium">
                {cmp.r.added.length} rows added, {cmp.r.removed.length} rows removed,{' '}
                {cmp.r.changes.length} cells changed, {cmp.r.unchangedRows} rows identical.
              </p>
              <table className="mt-2 text-sm">
                <caption className="text-left">First 50 differences</caption>
                <tbody>
                  {compareReport(cmp.r)
                    .slice(1, 51)
                    .map((r, i) => (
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
            parts={cmp?.r ? [{ name: 'comparison', rows: compareReport(cmp.r) }] : null}
            baseName={baseName(b.name) + '-comparison'}
            label="Create difference report"
            onReset={() => {
              setA(null)
              setB(null)
            }}
          />
        </>
      )}
    </div>
  )
}
