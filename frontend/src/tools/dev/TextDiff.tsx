import { useMemo, useState } from 'react'
import { diffLines, diffStats, unifiedDiff, type DiffOp } from '../../lib/dev/diff'
import { ErrorBox } from '../shared'
import { attempt, Check, Field, Output, Valid } from './parts'

const CONTEXT = 3
const MARK = { equal: ' ', add: '+', del: '−' } as const
const LABEL = { equal: 'unchanged', add: 'added', del: 'removed' } as const

/** Hide long unchanged runs, keeping `CONTEXT` lines around each change. */
function collapse(ops: DiffOp[]): (DiffOp | { skipped: number; key: number })[] {
  const keep = new Array<boolean>(ops.length).fill(false)
  ops.forEach((o, i) => {
    if (o.type !== 'equal')
      for (let k = Math.max(0, i - CONTEXT); k <= Math.min(ops.length - 1, i + CONTEXT); k++)
        keep[k] = true
  })
  const out: (DiffOp | { skipped: number; key: number })[] = []
  for (let i = 0; i < ops.length; i++) {
    if (keep[i]) out.push(ops[i] as DiffOp)
    else {
      const start = i
      while (i + 1 < ops.length && !keep[i + 1]) i++
      out.push({ skipped: i - start + 1, key: start })
    }
  }
  return out
}

export default function TextDiff() {
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const [ws, setWs] = useState(false)
  const [cs, setCs] = useState(false)
  const [all, setAll] = useState(false)

  const result = useMemo(
    () =>
      a === '' && b === ''
        ? null
        : attempt(() => {
            const ops = diffLines(a, b, { ignoreWhitespace: ws, ignoreCase: cs })
            return { ops, stats: diffStats(ops) }
          }),
    [a, b, ws, cs],
  )

  const rows = useMemo(
    () => (result?.ok ? (all ? result.value.ops : collapse(result.value.ops)) : []),
    [result, all],
  )

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        <Field
          label="Original text"
          value={a}
          onChange={setA}
          rows={10}
          onFile
          accept="text/*,.md,.json,.csv,.log"
        />
        <Field
          label="Changed text"
          value={b}
          onChange={setB}
          rows={10}
          onFile
          accept="text/*,.md,.json,.csv,.log"
        />
      </div>
      <div className="flex flex-wrap gap-6">
        <Check label="Ignore whitespace differences" checked={ws} onChange={setWs} />
        <Check label="Ignore upper/lower case" checked={cs} onChange={setCs} />
        <Check label="Show every unchanged line" checked={all} onChange={setAll} />
      </div>
      {result && !result.ok && <ErrorBox message={result.message} />}
      {result?.ok && (
        <>
          {result.value.stats.added === 0 && result.value.stats.removed === 0 ? (
            <Valid>No differences.</Valid>
          ) : (
            <Valid>
              {result.value.stats.added} line{result.value.stats.added === 1 ? '' : 's'} added,{' '}
              {result.value.stats.removed} removed, {result.value.stats.unchanged} unchanged.
            </Valid>
          )}
          <div className="overflow-x-auto rounded border border-slate-300 bg-white">
            <table
              className="w-full border-collapse font-mono text-sm"
              aria-label="Line differences"
            >
              <thead className="sr-only">
                <tr>
                  <th scope="col">Original line</th>
                  <th scope="col">Changed line</th>
                  <th scope="col">Change</th>
                  <th scope="col">Text</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) =>
                  'skipped' in r ? (
                    <tr key={`s${r.key}`} className="bg-slate-100 text-slate-700">
                      <td colSpan={4} className="px-2 py-1 text-center">
                        … {r.skipped} unchanged line{r.skipped === 1 ? '' : 's'} …
                      </td>
                    </tr>
                  ) : (
                    <tr
                      key={i}
                      data-diff={r.type}
                      className={
                        r.type === 'add' ? 'bg-green-100' : r.type === 'del' ? 'bg-red-100' : ''
                      }
                    >
                      <td className="w-12 px-2 text-right text-slate-600 select-none">
                        {r.a ?? ''}
                      </td>
                      <td className="w-12 px-2 text-right text-slate-600 select-none">
                        {r.b ?? ''}
                      </td>
                      <td className="w-8 px-2 text-center font-bold select-none">
                        <span aria-hidden="true">{MARK[r.type]}</span>
                        <span className="sr-only">{LABEL[r.type]}</span>
                      </td>
                      <td className="px-2 whitespace-pre-wrap break-all">{r.text}</td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>
          {(result.value.stats.added > 0 || result.value.stats.removed > 0) && (
            <Output
              label="Unified diff"
              value={unifiedDiff(result.value.ops)}
              filename="changes.diff"
              rows={8}
            />
          )}
        </>
      )}
      <p className="text-sm text-slate-700">
        Compares line by line (not word by word). Line endings (LF, CRLF) are treated the same.
        Texts that differ by more than 2000 lines are refused so the page stays responsive.
        Differences are shown with + and − signs as well as colour.
      </p>
    </div>
  )
}
