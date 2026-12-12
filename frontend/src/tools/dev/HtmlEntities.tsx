import { useMemo, useState } from 'react'
import { decodeEntities, encodeEntities, type EncodeMode } from '../../lib/dev/entities'
import { ErrorBox } from '../shared'
import { attempt, Field, Output, Select, Warnings } from './parts'

type Dir = 'encode' | 'decode'

export default function HtmlEntities() {
  const [dir, setDir] = useState<Dir>('encode')
  const [mode, setMode] = useState<EncodeMode>('basic')
  const [text, setText] = useState('<p class="x">Tom & Jerry © 2024 😀</p>')
  const r = useMemo(
    () =>
      attempt(() => {
        if (dir === 'encode') return { out: encodeEntities(text, mode), problems: [] as string[] }
        const d = decodeEntities(text)
        return { out: d.text, problems: d.problems }
      }),
    [dir, mode, text],
  )
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-6">
        <Select<Dir>
          label="Direction"
          value={dir}
          onChange={setDir}
          options={[
            ['encode', 'Text to HTML entities'],
            ['decode', 'HTML entities to text'],
          ]}
        />
        {dir === 'encode' && (
          <Select<EncodeMode>
            label="Encode"
            value={mode}
            onChange={setMode}
            options={[
              ['basic', 'Only & < > " \''],
              ['ascii', 'Also every non-ASCII character'],
            ]}
          />
        )}
      </div>
      <Field
        label="Input"
        value={text}
        onChange={setText}
        rows={8}
        onFile
        accept=".txt,.html,.htm,text/plain,text/html"
      />
      {!r.ok && <ErrorBox message={r.message} />}
      {r.ok && (
        <>
          <Warnings
            list={
              r.value.problems.length
                ? [
                    `${r.value.problems.length} reference(s) were not valid: ${[...new Set(r.value.problems)].slice(0, 10).join(' ')}. Unknown names are left as written; invalid numbers become the replacement character or are removed, as in browsers.`,
                  ]
                : []
            }
          />
          <Output
            label="Output"
            value={r.value.out}
            filename={dir === 'encode' ? 'encoded.txt' : 'decoded.txt'}
            rows={8}
          />
        </>
      )}
      <p className="text-sm text-slate-700">
        Decoding follows the HTML5 rules, including old names that work without a semicolon
        (&amp;copy) and the remapping of numbers 128 to 159. It works on text only; nothing you
        paste is run or displayed as HTML.
      </p>
    </div>
  )
}
