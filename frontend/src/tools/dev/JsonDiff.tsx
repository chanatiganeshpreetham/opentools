import { useMemo, useState } from 'react'
import { parseJson } from '../../lib/dev/json'
import { applyPatch, diffJson, type Json, type PatchOp } from '../../lib/dev/jsonpath'
import { ErrorBox } from '../shared'
import { attempt, Field, Output, Select, Valid } from './parts'

type Mode = 'diff' | 'apply'

export default function JsonDiff() {
  const [mode, setMode] = useState<Mode>('diff')
  const [a, setA] = useState('{"name":"Ann","tags":["x","y"],"age":30}')
  const [b, setB] = useState('{"name":"Ann","tags":["x","z"],"city":"Oslo"}')
  const r = useMemo(
    () =>
      a.trim() === '' || b.trim() === ''
        ? null
        : attempt(() => {
            const left = parseJson(a) as Json
            if (mode === 'diff') {
              const patch = diffJson(left, parseJson(b) as Json)
              return { patch, text: JSON.stringify(patch, null, 2), count: patch.length }
            }
            const out = applyPatch(left, parseJson(b) as PatchOp[])
            return { patch: [], text: JSON.stringify(out, null, 2), count: -1 }
          }),
    [a, b, mode],
  )
  return (
    <div className="space-y-4">
      <Select<Mode>
        label="What to do"
        value={mode}
        onChange={setMode}
        options={[
          ['diff', 'Compare two documents and create a patch'],
          ['apply', 'Apply a patch to a document'],
        ]}
      />
      <Field
        label={mode === 'diff' ? 'Original JSON' : 'JSON document'}
        value={a}
        onChange={setA}
        rows={8}
        onFile
        accept=".json,application/json,text/plain"
      />
      <Field
        label={mode === 'diff' ? 'Changed JSON' : 'Patch (RFC 6902, an array of operations)'}
        value={b}
        onChange={setB}
        rows={8}
        onFile
        accept=".json,application/json,text/plain"
      />
      {r && !r.ok && <ErrorBox message={r.message} />}
      {r && r.ok && (
        <>
          {mode === 'diff' && (
            <Valid>
              {r.value.count === 0
                ? 'The two documents are identical.'
                : `${r.value.count} operation${r.value.count === 1 ? '' : 's'}.`}
            </Valid>
          )}
          <Output
            label={mode === 'diff' ? 'JSON Patch' : 'Result'}
            value={r.value.text}
            filename={mode === 'diff' ? 'patch.json' : 'patched.json'}
            mime="application/json"
            rows={10}
          />
        </>
      )}
      <p className="text-sm text-slate-700">
        The patch follows RFC 6902 and applying it to the original gives exactly the changed
        document. Arrays are compared position by position without move detection, so a patch can be
        longer than the shortest possible one. Numbers outside JavaScript's precise range lose
        digits when read.
      </p>
    </div>
  )
}
