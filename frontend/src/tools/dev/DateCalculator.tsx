import { useMemo, useState } from 'react'
import {
  addToDate,
  businessDays,
  dateDiff,
  formatYmd,
  parseYmd,
  weekday,
  WEEKDAYS,
} from '../../lib/dev/calc'
import { ErrorBox, inputCls } from '../shared'
import { attempt, Check, Select } from './parts'

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

export default function DateCalculator() {
  const [mode, setMode] = useState<'diff' | 'add' | 'age'>('diff')
  const [a, setA] = useState('2024-01-31')
  const [b, setB] = useState(() => today())
  const [years, setYears] = useState('0')
  const [months, setMonths] = useState('1')
  const [days, setDays] = useState('0')
  const [sat, setSat] = useState(true)
  const [sun, setSun] = useState(true)

  const r = useMemo(
    () =>
      attempt(() => {
        const from = parseYmd(a)
        if (mode === 'add') {
          const n = (t: string) => {
            if (!/^-?\d{1,6}$/.test(t.trim()))
              throw new Error('Years, months and days must be whole numbers.')
            return Number(t)
          }
          const out = addToDate(from, { years: n(years), months: n(months), days: n(days) })
          return [`${formatYmd(out)} (${WEEKDAYS[weekday(out)]})`]
        }
        const to = parseYmd(b)
        const d = dateDiff(from, to)
        const lines = [
          `${plural(d.years, 'year')}, ${plural(d.months, 'month')}, ${plural(d.days, 'day')}`,
          `${plural(d.totalDays, 'day')} in total (${(d.totalDays / 7).toFixed(2)} weeks)`,
        ]
        if (mode === 'diff')
          lines.push(
            `${plural(businessDays(from, to, [...(sun ? [0] : []), ...(sat ? [6] : [])]), 'business day')} (start counted, end not; no holidays)`,
          )
        return lines
      }),
    [mode, a, b, years, months, days, sat, sun],
  )
  const f = (id: string, label: string, v: string, set: (s: string) => void, w = 'w-40') => (
    <div>
      <label htmlFor={id} className="block font-medium">
        {label}
      </label>
      <input
        id={id}
        className={`${inputCls} mt-1 ${w} font-mono`}
        value={v}
        onChange={(e) => set(e.target.value)}
      />
    </div>
  )
  return (
    <div className="space-y-4">
      <Select
        label="Calculation"
        value={mode}
        onChange={setMode}
        options={[
          ['diff', 'Difference between two dates'],
          ['add', 'Add or subtract time'],
          ['age', 'Age on a date'],
        ]}
      />
      <div className="flex flex-wrap items-end gap-4">
        {f(
          'da',
          mode === 'age' ? 'Date of birth (YYYY-MM-DD)' : 'Start date (YYYY-MM-DD)',
          a,
          setA,
        )}
        {mode !== 'add' &&
          f('db', mode === 'age' ? 'Age on (YYYY-MM-DD)' : 'End date (YYYY-MM-DD)', b, setB)}
        {mode === 'add' && (
          <>
            {f('dy', 'Years', years, setYears, 'w-24')}
            {f('dm', 'Months', months, setMonths, 'w-24')}
            {f('dd', 'Days', days, setDays, 'w-24')}
          </>
        )}
      </div>
      {mode === 'diff' && (
        <div className="flex gap-6">
          <Check label="Saturday is a weekend day" checked={sat} onChange={setSat} />
          <Check label="Sunday is a weekend day" checked={sun} onChange={setSun} />
        </div>
      )}
      {!r.ok && <ErrorBox message={r.message} />}
      {r.ok && (
        <ul role="status" className="text-lg font-medium" data-testid="date-result">
          {r.value.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      )}
      <p className="text-sm text-slate-700">
        Calendar dates only (no time zones, no daylight saving). Months are added first; a day that
        does not exist in the target month moves to its last day (31 January + 1 month = 28 or 29
        February), then days are added. Dates from year 1 to 9999 in the Gregorian calendar. No
        holiday data is used.
      </p>
    </div>
  )
}
