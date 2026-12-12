import { useMemo, useState } from 'react'
import {
  filterRows,
  sortRows,
  type Filter,
  type FilterOp,
  type SortType,
} from '../../lib/data/tableOps'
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

export default function SortFilterSpreadsheet() {
  const [t, setT] = useState<Loaded | null>(null)
  const [sortCol, setSortCol] = useState(-1)
  const [type, setType] = useState<SortType>('text')
  const [desc, setDesc] = useState(false)
  const [locale, setLocale] = useState('en')
  const [fCol, setFCol] = useState(0)
  const [op, setOp] = useState<FilterOp | 'none'>('none')
  const [value, setValue] = useState('')
  const [ic, setIc] = useState(true)
  const { error, busy, run } = useLoader()

  const out = useMemo(() => {
    if (!t) return null
    const header = t.rows.slice(0, 1)
    let body = t.rows.slice(1)
    if (op !== 'none') {
      const f: Filter = { col: fCol, op, value, ignoreCase: ic }
      body = filterRows(body, [f])
    }
    if (sortCol >= 0) {
      try {
        body = sortRows(body, [{ col: sortCol, type, desc }], locale)
      } catch {
        return {
          rows: null,
          kept: 0,
          err: 'That language code is not supported. Try "en", "de" or "sv".',
        }
      }
    }
    return { rows: [...header, ...body], kept: body.length, err: null }
  }, [t, sortCol, type, desc, locale, fCol, op, value, ic])
  const names = t ? headerNames(t.rows) : []
  const cols = names.map((h, i): [number, string] => [i, h])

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
          <p>{describeTable(t)}. The first row is the header and always stays first.</p>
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
            <legend className="font-medium">Filter (keep rows where)</legend>
            <Select label="Column to filter" value={fCol} onChange={setFCol} options={cols} />
            <Select
              label="Condition"
              value={op}
              onChange={setOp}
              options={[
                ['none', 'No filter'],
                ['contains', 'contains'],
                ['equals', 'equals'],
                ['gt', 'is a number greater than'],
                ['lt', 'is a number less than'],
                ['empty', 'is empty'],
                ['notempty', 'is not empty'],
              ]}
            />
            {op !== 'none' && op !== 'empty' && op !== 'notempty' && (
              <label className="block">
                <span className="font-medium">Value</span>
                <input
                  className="mt-1 block rounded border px-2 py-1"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                />
              </label>
            )}
            <Check label="Ignore upper/lower case" checked={ic} onChange={setIc} />
          </fieldset>
          <fieldset className="space-y-2">
            <legend className="font-medium">Sort</legend>
            <Select
              label="Sort by"
              value={sortCol}
              onChange={setSortCol}
              options={[[-1, 'No sorting'], ...cols]}
            />
            <Select
              label="Treat values as"
              value={type}
              onChange={setType}
              options={[
                ['text', 'Text'],
                ['natural', 'Text with numbers (item2 before item10)'],
                ['number', 'Numbers'],
                ['date', 'Dates (YYYY-MM-DD only)'],
              ]}
            />
            <Select
              label="Direction"
              value={desc ? 'd' : 'a'}
              onChange={(v) => setDesc(v === 'd')}
              options={[
                ['a', 'Ascending'],
                ['d', 'Descending'],
              ]}
            />
            <label className="block">
              <span className="font-medium">Language for text order</span>
              <input
                className="mt-1 block rounded border px-2 py-1"
                value={locale}
                onChange={(e) => setLocale(e.target.value)}
              />
            </label>
            <p className="text-sm">
              Empty cells always come last. Values that are not valid{' '}
              {type === 'number' ? 'numbers' : 'dates'} come after valid ones. Equal values keep
              their original order.
            </p>
          </fieldset>
          {out?.err && (
            <p role="alert" className="font-medium text-red-900">
              {out.err}
            </p>
          )}
          {out?.rows && (
            <p role="status" className="font-medium">
              {out.kept} of {t.rows.length - 1} data rows will be written.
            </p>
          )}
          <OutputBar
            parts={out?.rows ? [{ name: baseName(t.name) + '-sorted', rows: out.rows }] : null}
            baseName={baseName(t.name) + '-sorted'}
            defaultFormat={t.kind}
            label="Create file"
            onReset={() => setT(null)}
          />
        </>
      )}
    </div>
  )
}
