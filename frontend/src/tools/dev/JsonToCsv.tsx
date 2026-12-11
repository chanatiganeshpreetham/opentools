import { useMemo, useState } from 'react'
import { jsonToCsv, type Delimiter } from '../../lib/dev/csv'
import { ErrorBox } from '../shared'
import { attempt, Check, Field, Output, Select, Valid, Warnings } from './parts'

export default function JsonToCsv() {
  const [text, setText] = useState('')
  const [delimiter, setDelimiter] = useState<Delimiter>(',')
  const [protect, setProtect] = useState(false)
  const [bom, setBom] = useState(false)

  const result = useMemo(
    () =>
      text.trim() === ''
        ? null
        : attempt(() => jsonToCsv(text, { delimiter, protectFormulas: protect, bom })),
    [text, delimiter, protect, bom],
  )

  return (
    <div className="space-y-4">
      <Field
        label="JSON (an array of objects)"
        value={text}
        onChange={setText}
        rows={10}
        placeholder='[{"name":"Ann","age":30},{"name":"Bob","age":25}]'
        onFile
        accept=".json,application/json,text/plain"
      />
      <div className="flex flex-wrap items-end gap-6">
        <Select
          label="Delimiter"
          value={delimiter}
          onChange={setDelimiter}
          options={[
            [',', 'Comma ,'],
            [';', 'Semicolon ;'],
            ['\t', 'Tab'],
            ['|', 'Pipe |'],
          ]}
        />
        <Check label="Add a BOM so Excel reads UTF-8" checked={bom} onChange={setBom} />
        <Check
          label="Protect against spreadsheet formulas (adds ' before = + - @)"
          checked={protect}
          onChange={setProtect}
        />
      </div>
      {result && !result.ok && <ErrorBox message={result.message} />}
      {result?.ok && (
        <>
          <Valid>
            Converted {result.value.rows} row{result.value.rows === 1 ? '' : 's'} and{' '}
            {result.value.columns} column
            {result.value.columns === 1 ? '' : 's'}.
          </Valid>
          <Warnings list={result.value.warnings} />
          <Output
            label="CSV"
            value={result.value.output}
            filename="data.csv"
            mime="text/csv;charset=utf-8"
          />
        </>
      )}
      <p className="text-sm text-slate-700">
        Nested objects become columns named like address.city. Arrays are written as JSON text in
        one cell. CSV cannot tell null from an empty string, and every value becomes text. Columns
        appear in the order keys are first seen.
      </p>
    </div>
  )
}
