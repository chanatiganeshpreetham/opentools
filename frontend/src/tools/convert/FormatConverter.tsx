import { useMemo, useState } from 'react'
import { convert, FORMATS, type Format } from '../../lib/convert/formats'
import { attempt, Field, Output, Select, Valid, Warnings } from '../dev/parts'
import { ErrorBox } from '../shared'

const MIME: Record<Format, string> = {
  json: 'application/json',
  yaml: 'application/yaml',
  toml: 'application/toml',
  xml: 'application/xml',
}

export default function FormatConverter() {
  const [from, setFrom] = useState<Format>('json')
  const [to, setTo] = useState<Format>('yaml')
  const [text, setText] = useState('')

  const result = useMemo(
    () => (text.trim() === '' ? null : attempt(() => convert(from, to, text))),
    [from, to, text],
  )
  const options = FORMATS.map((f): [Format, string] => [f.id, f.label])
  const accept = '.json,.yaml,.yml,.toml,.xml,text/plain'

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-6">
        <Select label="From" value={from} onChange={setFrom} options={options} />
        <Select label="To" value={to} onChange={setTo} options={options} />
        <button
          type="button"
          className="min-h-[44px] rounded border border-slate-500 px-3 py-2"
          onClick={() => {
            setFrom(to)
            setTo(from)
            if (result?.ok) setText(result.value.output)
          }}
        >
          Swap formats
        </button>
      </div>
      <Field
        label={`Input (${from.toUpperCase()})`}
        value={text}
        onChange={setText}
        rows={12}
        onFile
        accept={accept}
      />
      {result && !result.ok && <ErrorBox message={result.message} />}
      {result?.ok && (
        <>
          <Valid>
            Converted from {from.toUpperCase()} to {to.toUpperCase()}.
          </Valid>
          <Warnings list={result.value.warnings} />
          <Output
            label={`Output (${to.toUpperCase()})`}
            value={result.value.output}
            filename={`converted.${to === 'yaml' ? 'yaml' : to}`}
            mime={`${MIME[to]};charset=utf-8`}
          />
        </>
      )}
      <ul className="list-disc pl-5 text-sm text-slate-700">
        <li>
          YAML output is quoted where older YAML readers (1.1) would turn text such as no, yes, on
          or 2024-01-01 into booleans or dates, so the data reads back the same everywhere.
        </li>
        <li>
          TOML has no null and needs an object at the top; TOML output lists plain values before
          tables, so key order can change. TOML dates and times become text, written with
          milliseconds.
        </li>
        <li>
          XML: attributes become keys starting with @, element text next to attributes or children
          becomes #text, repeated elements become a list, an empty element becomes an empty string,
          and all values are text. Comments, processing instructions and the order of mixed text and
          elements are not kept. Documents that define entities are refused.
        </li>
        <li>
          JSON numbers above 15 digits can lose precision; you are warned. YAML anchors are
          expanded, duplicate keys and files with several documents are errors, and YAML tags are
          not run.
        </li>
      </ul>
    </div>
  )
}
