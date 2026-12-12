import { useMemo, useState } from 'react'
import { csvToJson, type Delimiter } from '../../lib/dev/csv'
import { ErrorBox } from '../shared'
import { attempt, Check, Field, Output, Select, Valid, Warnings } from './parts'

type Choice = Delimiter | 'auto'

export default function CsvToJson() {
  const [text, setText] = useState('')
  const [delimiter, setDelimiter] = useState<Choice>('auto')
  const [header, setHeader] = useState(true)
  const [infer, setInfer] = useState(false)

  const result = useMemo(
    () =>
      text.trim() === ''
        ? null
        : attempt(() =>
            csvToJson(text, {
              delimiter: delimiter === 'auto' ? undefined : delimiter,
              header,
              inferTypes: infer,
            }),
          ),
    [text, delimiter, header, infer],
  )

  return (
    <div className="space-y-4">
      <Field
        label="CSV"
        value={text}
        onChange={setText}
        rows={10}
        placeholder={'name,age\nAnn,30\nBob,25'}
        onFile
        accept=".csv,.tsv,text/csv,text/plain"
      />
      <div className="flex flex-wrap items-end gap-6">
        <Select<Choice>
          label="Delimiter"
          value={delimiter}
          onChange={setDelimiter}
          options={[
            ['auto', 'Detect automatically'],
            [',', 'Comma ,'],
            [';', 'Semicolon ;'],
            ['\t', 'Tab'],
            ['|', 'Pipe |'],
          ]}
        />
        <Check label="First row is the header" checked={header} onChange={setHeader} />
        <Check
          label="Detect numbers, true/false and null (a number is converted only if it prints back identically, so 1.50, -0, 1e3 and very long numbers stay text)"
          checked={infer}
          onChange={setInfer}
        />
      </div>
      {result && !result.ok && <ErrorBox message={result.message} />}
      {result?.ok && (
        <>
          <Valid>
            Converted {result.value.rows} row{result.value.rows === 1 ? '' : 's'}.
          </Valid>
          <Warnings list={result.value.warnings} />
          <Output
            label="JSON"
            value={result.value.output}
            filename="data.json"
            mime="application/json"
          />
        </>
      )}
      <p className="text-sm text-slate-700">
        Quoted fields, doubled quotes and line breaks inside quotes are supported. Values stay text
        unless you turn on detection; with detection on, numbers with leading zeros (such as 007)
        and integers beyond 9007199254740991 stay text so no digits are lost.
      </p>
    </div>
  )
}
