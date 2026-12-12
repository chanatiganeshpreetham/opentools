import { useMemo, useState } from 'react'
import { parseJson } from '../../lib/dev/json'
import { queryPath, type Json } from '../../lib/dev/jsonpath'
import { ErrorBox, inputCls } from '../shared'
import { attempt, Field, Output, Valid } from './parts'

export default function JsonPathQuery() {
  const [text, setText] = useState(
    '{"store":{"book":[{"title":"A","price":8},{"title":"B","price":12}],"open":true}}',
  )
  const [path, setPath] = useState('$.store.book[*].title')
  const r = useMemo(
    () => (text.trim() === '' ? null : attempt(() => queryPath(parseJson(text) as Json, path))),
    [text, path],
  )
  return (
    <div className="space-y-4">
      <Field
        label="JSON"
        value={text}
        onChange={setText}
        rows={10}
        onFile
        accept=".json,application/json,text/plain"
      />
      <div>
        <label htmlFor="jpath" className="block font-medium">
          Path
        </label>
        <input
          id="jpath"
          className={`${inputCls} mt-1 w-full max-w-xl font-mono`}
          value={path}
          onChange={(e) => setPath(e.target.value)}
          spellCheck={false}
          aria-describedby="jpath-help"
        />
        <p id="jpath-help" className="mt-1 text-sm text-slate-700">
          JSONPath (RFC 9535 subset): <code>$</code> root, <code>.name</code> or{' '}
          <code>['name']</code>, <code>[0]</code> and <code>[-1]</code>, <code>[*]</code>, slices{' '}
          <code>[1:3]</code>, unions <code>[0,2]</code>, and <code>..name</code> to search at any
          depth. Filters such as <code>[?(@.price&lt;10)]</code> are not supported yet.
        </p>
      </div>
      {r && !r.ok && <ErrorBox message={r.message} />}
      {r && r.ok && (
        <>
          <Valid>
            {r.value.length} match{r.value.length === 1 ? '' : 'es'}.
          </Valid>
          <Output
            label="Matching values (JSON array)"
            value={JSON.stringify(
              r.value.map((m) => m.value),
              null,
              2,
            )}
            filename="matches.json"
            mime="application/json"
            rows={8}
          />
          <Output
            label="Where each value was found"
            value={r.value.map((m) => m.path).join('\n')}
            filename="paths.txt"
            rows={Math.min(8, Math.max(2, r.value.length))}
          />
        </>
      )}
      <p className="text-sm text-slate-700">
        Results are in document order. Object keys that look like whole numbers (such as "10") are
        ordered first by the browser, which can change the order of results for those objects.
      </p>
    </div>
  )
}
