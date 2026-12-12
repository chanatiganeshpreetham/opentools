import { useMemo, useState } from 'react'
import type { Delimiter } from '../../lib/dev/csv'
import { csvStats, type ColumnStats } from '../../lib/dev/csvstats'
import { ErrorBox } from '../shared'
import { attempt, Check, Field, Output, Select, Warnings } from './parts'

type Choice = Delimiter | 'auto'

const rows = (c: ColumnStats): [string, string][] => {
  const r: [string, string][] = [
    ['Type', c.kind === 'number' ? 'numbers' : c.kind],
    ['Rows', String(c.rows)],
    ['Empty', String(c.empty)],
    ['Distinct values', String(c.distinct)],
  ]
  if (c.numeric) {
    const n = c.numeric
    r.push(
      ['Sum', n.sum],
      ['Mean', n.mean],
      ['Median', n.median],
      ['Lower quartile', n.q1],
      ['Upper quartile', n.q3],
      ['Minimum', n.min],
      ['Maximum', n.max],
      ['Standard deviation (population)', n.stdevPop],
      ['Standard deviation (sample)', n.stdevSample ?? 'needs 2 or more values'],
    )
  }
  if (c.text)
    r.push(
      ['Shortest', `${c.text.shortest} characters`],
      ['Longest', `${c.text.longest} characters`],
      ['Most common', c.text.mostCommon.map((m) => `${m.value} (${m.count})`).join(', ')],
    )
  return r
}

export default function CsvStats() {
  const [text, setText] = useState('')
  const [delimiter, setDelimiter] = useState<Choice>('auto')
  const [header, setHeader] = useState(true)
  const res = useMemo(
    () =>
      text.trim() === ''
        ? null
        : attempt(() =>
            csvStats(text, { delimiter: delimiter === 'auto' ? undefined : delimiter, header }),
          ),
    [text, delimiter, header],
  )
  return (
    <div className="space-y-4">
      <Field
        label="CSV"
        value={text}
        onChange={setText}
        rows={10}
        placeholder={'name,score\nAnn,3.5\nBob,4'}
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
        <Check label="First row contains column names" checked={header} onChange={setHeader} />
      </div>
      {res && !res.ok && <ErrorBox message={res.message} />}
      {res && res.ok && (
        <>
          <p role="status">
            {res.value.rows} data row{res.value.rows === 1 ? '' : 's'}, {res.value.columns.length}{' '}
            column{res.value.columns.length === 1 ? '' : 's'}.
          </p>
          <Warnings list={res.value.warnings} />
          {res.value.columns.map((c) => (
            <section
              key={c.name + String(c.rows)}
              className="overflow-x-auto"
              aria-label={`Column ${c.name}`}
            >
              <h2 className="font-medium">{c.name}</h2>
              <table className="mt-1 w-full max-w-2xl border-collapse text-left">
                <tbody>
                  {rows(c).map(([k, v]) => (
                    <tr key={k} className="border-b border-slate-200">
                      <th scope="row" className="py-1 pr-4 font-normal text-slate-700">
                        {k}
                      </th>
                      <td className="py-1 font-mono" data-testid={`stat-${c.name}-${k}`}>
                        {v}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))}
          <Output
            label="All statistics as JSON"
            value={JSON.stringify(res.value.columns, null, 2)}
            filename="statistics.json"
            mime="application/json"
            rows={6}
          />
        </>
      )}
      <p className="text-sm text-slate-700">
        A column is treated as numbers only if every non-empty cell is a plain number (1234.5, -3,
        2e3); anything else makes it a text column, and decimal commas are not guessed. Sums, means
        and quartiles use exact decimal arithmetic. Quartiles use linear interpolation between
        values (the same method as NumPy's default).
      </p>
    </div>
  )
}
