import { useState } from 'react'
import { ErrorBox } from '../shared'
import { Check, Field, Output } from '../dev/parts'
import { TextBox } from './RegexParts'
import { useRegexRun } from './useRegexRun'

export default function FindReplace() {
  const [text, setText] = useState('')
  const [find, setFind] = useState('')
  const [rep, setRep] = useState('')
  const [useRegex, setUseRegex] = useState(false)
  const [caseSens, setCaseSens] = useState(false)
  const [whole, setWhole] = useState(false)

  const state = useRegexRun(
    find === ''
      ? null
      : {
          pattern: find,
          flags: caseSens ? '' : 'i',
          text,
          literal: !useRegex,
          wholeWord: whole,
          replacement: rep,
          maxMatches: 0,
        },
  )
  return (
    <div className="space-y-4">
      <Field
        label="Text"
        value={text}
        onChange={setText}
        rows={10}
        onFile
        accept=".txt,.md,.csv,text/plain"
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextBox label="Find" value={find} onChange={setFind} />
        <TextBox label="Replace with" value={rep} onChange={setRep} />
      </div>
      <div className="flex flex-wrap gap-6">
        <Check label="Use regular expression" checked={useRegex} onChange={setUseRegex} />
        <Check label="Match case" checked={caseSens} onChange={setCaseSens} />
        <Check label="Whole words only" checked={whole} onChange={setWhole} />
      </div>
      {useRegex && (
        <p className="text-sm text-slate-700">
          JavaScript regular expression syntax. In the replacement, $1 inserts group 1, $&amp; the
          whole match and $&lt;name&gt; a named group. Patterns that run longer than 2 seconds are
          stopped.
        </p>
      )}
      <p role="status" className="text-sm">
        {state.status === 'running' && 'Working…'}
        {state.status === 'done' &&
          `${state.result.total} ${state.result.total === 1 ? 'match' : 'matches'} replaced.`}
        {find === '' && 'Type what to find to see the result.'}
      </p>
      {state.status === 'error' && <ErrorBox message={state.message} />}
      {state.status === 'done' && (
        <Output
          label="Result"
          value={state.result.replaced ?? ''}
          filename="replaced.txt"
          rows={10}
        />
      )}
    </div>
  )
}
