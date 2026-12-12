import { useMemo, useState } from 'react'
import {
  escapes,
  FORMS,
  graphemes,
  inspect,
  MAX_INSPECT,
  normalizeAll,
} from '../../lib/dev/unicode'
import { ErrorBox } from '../shared'
import { attempt, Field, Output } from './parts'

export default function UnicodeInspector() {
  const [text, setText] = useState('Café 😀 👨‍👩‍👧 é')
  const r = useMemo(
    () =>
      attempt(() => ({
        info: inspect(text),
        graphemes: graphemes(text),
        norm: normalizeAll(text),
        esc: escapes(text),
        units: text.length,
        bytes: new TextEncoder().encode(text).length,
      })),
    [text],
  )
  return (
    <div className="space-y-4">
      <Field label="Text" value={text} onChange={setText} rows={4} />
      {!r.ok && <ErrorBox message={r.message} />}
      {r.ok && (
        <>
          <p role="status" data-testid="uni-summary">
            {r.value.info.items.length}
            {r.value.info.truncated ? '+' : ''} code point(s), {r.value.graphemes.length} visible
            character(s), {r.value.units} UTF-16 unit(s), {r.value.bytes} byte(s) in UTF-8.
          </p>
          {r.value.info.truncated && (
            <p className="text-sm">Only the first {MAX_INSPECT} code points are listed below.</p>
          )}
          <div className="max-h-96 overflow-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Code points</caption>
              <thead>
                <tr className="border-b border-slate-400">
                  <th scope="col" className="py-1 pr-3">
                    Character
                  </th>
                  <th scope="col" className="pr-3">
                    Code point
                  </th>
                  <th scope="col" className="pr-3">
                    Category
                  </th>
                  <th scope="col" className="pr-3">
                    UTF-8
                  </th>
                  <th scope="col" className="pr-3">
                    UTF-16
                  </th>
                </tr>
              </thead>
              <tbody>
                {r.value.info.items.map((i) => (
                  <tr key={i.index} className="border-b border-slate-200">
                    <td className="py-1 pr-3 text-lg">{i.char || '·'}</td>
                    <td className="pr-3 font-mono">{i.label}</td>
                    <td className="pr-3 font-mono">{i.category ?? 'lone surrogate'}</td>
                    <td className="pr-3 font-mono">{i.utf8}</td>
                    <td className="pr-3 font-mono">{i.utf16}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {FORMS.map((f) => (
            <Output
              key={f}
              label={`${f} normalised`}
              value={r.value.norm[f]}
              filename={`${f.toLowerCase()}.txt`}
              rows={2}
            />
          ))}
          <Output
            label="JavaScript escapes"
            value={r.value.esc.js}
            filename="escapes.js.txt"
            rows={2}
          />
          <Output
            label="HTML character references"
            value={r.value.esc.html}
            filename="escapes.html.txt"
            rows={2}
          />
          <Output
            label="Percent-encoded UTF-8"
            value={r.value.esc.utf8}
            filename="escapes.url.txt"
            rows={2}
          />
        </>
      )}
      <p className="text-sm text-slate-700">
        Categories come from your browser's Unicode tables (the Unicode version can differ slightly
        between browsers). Character names are not shown because they need a large data table that
        has not been licence-checked. A dot means a character with no visible form, such as a
        control or format character. Lone surrogates are invalid text and are flagged.
      </p>
    </div>
  )
}
