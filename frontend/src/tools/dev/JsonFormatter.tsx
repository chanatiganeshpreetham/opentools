import { useMemo, useState } from 'react'
import { formatJson, type Indent } from '../../lib/dev/json'
import { ErrorBox } from '../shared'
import { attempt, Check, Field, Output, Select, Valid, Warnings } from './parts'

export default function JsonFormatter() {
  const [text, setText] = useState('')
  const [indent, setIndent] = useState<Indent>(2)
  const [sortKeys, setSortKeys] = useState(false)

  const result = useMemo(
    () => (text.trim() === '' ? null : attempt(() => formatJson(text, { indent, sortKeys }))),
    [text, indent, sortKeys],
  )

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
