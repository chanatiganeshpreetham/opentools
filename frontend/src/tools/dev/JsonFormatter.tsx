import { useEffect, useMemo, useState } from 'react'
import { formatJson, type Indent } from '../../lib/dev/json'
import { ErrorBox } from '../shared'
import { attempt, type Attempt, Check, Field, Output, Select, Valid, Warnings } from './parts'

/** Inputs above this many characters are formatted after a visible "Working..." state. */
const LARGE_INPUT = 200_000
/** Above this size a note warns that formatting may be slow and the preview is truncated. */
const NOTE_SIZE = 1_000_000

export default function JsonFormatter() {
  const [text, setText] = useState('')
  const [indent, setIndent] = useState<Indent>(2)
  const [sortKeys, setSortKeys] = useState(false)

  const small = text.length <= LARGE_INPUT
  const sync = useMemo(
    () =>
      small && text.trim() !== '' ? attempt(() => formatJson(text, { indent, sortKeys })) : null,
    [small, text, indent, sortKeys],
  )
  // Large input: paint a "Working..." state first, then format in a later task so the tab can repaint.
  const [late, setLate] = useState<{
    text: string
    indent: Indent
    sortKeys: boolean
    res: Attempt<ReturnType<typeof formatJson>>
  } | null>(null)
  useEffect(() => {
    if (small || text.trim() === '') return
    const id = setTimeout(
      () =>
        setLate({
          text,
          indent,
          sortKeys,
          res: attempt(() => formatJson(text, { indent, sortKeys })),
        }),
      60,
    )
    return () => clearTimeout(id)
  }, [small, text, indent, sortKeys])
  const fresh = late && late.text === text && late.indent === indent && late.sortKeys === sortKeys
  const busy = !small && text.trim() !== '' && !fresh
  const result = small ? sync : fresh ? late.res : null

  return (
    <div className="space-y-4">
      <Field
        label="JSON"
        value={text}
        onChange={setText}
        rows={12}
        placeholder='{"name": "OpenTools"}'
        onFile
        accept=".json,application/json,text/plain"
        help="Checked as you type. Nothing leaves your browser."
      />
      <div className="flex flex-wrap items-end gap-6">
        <Select
          label="Format"
          value={indent}
          onChange={setIndent}
          options={[
            [2, '2 spaces'],
            [4, '4 spaces'],
            ['tab', 'Tabs'],
            [0, 'Minified'],
          ]}
        />
        <Check label="Sort keys A–Z" checked={sortKeys} onChange={setSortKeys} />
      </div>
      {text.length > NOTE_SIZE && (
        <p className="rounded border border-amber-600 bg-amber-50 p-2 text-sm text-amber-950">
          Large input ({(text.length / 1_000_000).toFixed(1)} MB). Everything stays in your browser,
          but formatting may take a few seconds. Only the first part of the result is shown on the
          page; Copy and Download use the whole result.
        </p>
      )}
      {busy && (
        <p role="status" className="font-medium" data-testid="json-working">
          Working... formatting {(text.length / 1_000_000).toFixed(1)} MB of JSON.
        </p>
      )}
      {result && !result.ok && <ErrorBox message={result.message} />}
      {result?.ok && (
        <>
          <Valid>Valid JSON.</Valid>
          <Warnings list={result.value.warnings} />
          <Output
            label="Result"
            value={result.value.output}
            filename="formatted.json"
            mime="application/json"
          />
        </>
      )}
      <p className="text-sm text-slate-700">
        Limits: numbers are re-written the way JavaScript reads them (1.0 becomes 1, integers beyond
        9007199254740991 lose precision, and you are warned). Duplicate keys keep the last value.
        JSON with comments or trailing commas is rejected because it is not valid JSON.
        Numeric-looking keys such as "10" are always listed first by JavaScript, even when sorting.
      </p>
    </div>
  )
}
