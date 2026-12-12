import { useMemo, useState } from 'react'
import type { MatchInfo } from '../../lib/text/regexCore'
import { ErrorBox } from '../shared'
import { Check, Field } from '../dev/parts'
import { TextBox } from './RegexParts'
import { useRegexRun } from './useRegexRun'

const FLAGS: [string, string][] = [
  ['i', 'Ignore case (i)'],
  ['m', 'Multiline: ^ and $ match at each line (m)'],
  ['s', 'Dot matches line breaks (s)'],
  ['u', 'Unicode mode (u)'],
]
const MAX_HIGHLIGHT = 1000

function segments(text: string, matches: MatchInfo[]) {
  const out: { text: string; hit: boolean }[] = []
  let pos = 0
  for (const m of matches.slice(0, MAX_HIGHLIGHT)) {
    if (m.index < pos || m.text === '') continue
    if (m.index > pos) out.push({ text: text.slice(pos, m.index), hit: false })
    out.push({ text: m.text, hit: true })
    pos = m.index + m.text.length
  }
  if (pos < text.length) out.push({ text: text.slice(pos), hit: false })
  return out
}

export default function RegexTester() {
  const [pattern, setPattern] = useState('')
  const [text, setText] = useState('')
  const [flags, setFlags] = useState<Record<string, boolean>>({
    i: false,
    m: false,
    s: false,
    u: false,
  })
  const [useRep, setUseRep] = useState(false)
  const [rep, setRep] = useState('')

  const flagStr = Object.entries(flags)
    .filter(([, on]) => on)
    .map(([f]) => f)
    .join('')
  const state = useRegexRun(
    pattern === ''
      ? null
      : { pattern, flags: flagStr, text, replacement: useRep ? rep : undefined, maxMatches: 1000 },
  )
  const result = state.status === 'done' ? state.result : null
  const segs = useMemo(() => (result ? segments(text, result.matches) : []), [result, text])

  return (
    <div className="space-y-4">
      <TextBox label="Regular expression" value={pattern} onChange={setPattern} />
      <fieldset className="flex flex-wrap gap-x-6 gap-y-2">
        <legend className="font-medium">Flags</legend>
        {FLAGS.map(([f, l]) => (
          <Check
            key={f}
            label={l}
            checked={flags[f] ?? false}
            onChange={(v) => setFlags({ ...flags, [f]: v })}
          />
        ))}
      </fieldset>
      <Field label="Test text" value={text} onChange={setText} rows={8} />
      <p className="text-sm text-slate-700">
        JavaScript (ECMAScript) regular expression syntax, which differs from PCRE and Python in
        places. All matches are found (the g flag is always on). Patterns that run longer than 2
        seconds are stopped.
      </p>
      <p role="status" aria-live="polite" className="font-medium">
        {state.status === 'running' && 'Working…'}
        {result &&
          `${result.total} ${result.total === 1 ? 'match' : 'matches'}${result.truncated ? ` (showing the first ${result.matches.length})` : ''}`}
        {pattern === '' && 'Enter a pattern to test it.'}
      </p>
      {state.status === 'error' && <ErrorBox message={state.message} />}
      {result && (
        <>
          <div>
            <h3 className="font-medium">Highlighted matches</h3>
            <pre
              aria-label="Text with matches highlighted"
              className="mt-1 max-h-72 overflow-auto rounded border border-slate-400 bg-white p-3 text-sm whitespace-pre-wrap break-words"
            >
              {segs.map((s, i) =>
                s.hit ? (
                  <mark
                    key={i}
                    className="rounded bg-yellow-200 px-0.5 text-[#0f172a] ring-1 ring-yellow-600"
                  >
                    {s.text}
                  </mark>
                ) : (
                  <span key={i}>{s.text}</span>
                ),
              )}
            </pre>
          </div>
          {result.matches.length > 0 && (
            <div className="max-h-72 overflow-auto rounded border border-slate-300">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Matches</caption>
                <thead className="bg-slate-100">
                  <tr>
                    <th scope="col" className="p-2">
                      #
                    </th>
                    <th scope="col" className="p-2">
                      Index
                    </th>
                    <th scope="col" className="p-2">
                      Match
                    </th>
                    <th scope="col" className="p-2">
                      Groups
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {result.matches.slice(0, 200).map((m, i) => (
                    <tr key={i} className="border-t border-slate-300">
                      <td className="p-2">{i + 1}</td>
                      <td className="p-2">{m.index}</td>
                      <td className="p-2 font-mono break-all">
                        {m.text === '' ? '(empty)' : m.text}
                      </td>
                      <td className="p-2 font-mono break-all">
                        {m.groups.map((g, gi) => `$${gi + 1}=${g ?? 'undefined'}`).join('  ')}
                        {Object.entries(m.named)
                          .map(([k, v]) => `  ${k}=${v}`)
                          .join('')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      <Check label="Also preview a replacement" checked={useRep} onChange={setUseRep} />
      {useRep && (
        <div className="space-y-2">
          <TextBox label="Replacement (use $1, $&, $<name>)" value={rep} onChange={setRep} />
          {result?.replaced !== undefined && (
            <pre
              aria-label="Replacement preview"
              className="max-h-60 overflow-auto rounded border border-slate-400 bg-white p-3 text-sm whitespace-pre-wrap break-words"
            >
              {result.replaced}
            </pre>
          )}
        </div>
      )}
    </div>
  )
}
