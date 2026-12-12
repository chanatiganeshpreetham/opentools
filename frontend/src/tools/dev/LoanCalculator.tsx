import { useMemo, useState } from 'react'
import { loan, MAX_PERIODS, PERIODS_PER_YEAR, scheduleCsv, type Ppy } from '../../lib/dev/loan'
import { downloadBytes } from '../../lib/download'
import { btnSecondary, ErrorBox, inputCls } from '../shared'
import { attempt, Select } from './parts'

const LABEL: Record<Ppy, string> = {
  12: 'Monthly (12 a year)',
  26: 'Every 2 weeks (26 a year)',
  52: 'Weekly (52 a year)',
  4: 'Quarterly',
  2: 'Twice a year',
  1: 'Yearly',
}

export default function LoanCalculator() {
  const [principal, setPrincipal] = useState('250000')
  const [rate, setRate] = useState('6.5')
  const [years, setYears] = useState('30')
  const [perYear, setPerYear] = useState<Ppy>(12)
  const [showAll, setShowAll] = useState(false)
  const r = useMemo(
    () =>
      attempt(() => {
        const y = Number(years)
        if (!/^\d+(\.\d+)?$/.test(years.trim()) || !(y > 0))
          throw new Error('Enter the term in years, for example 30 or 2.5.')
        const n = y * perYear
        if (!Number.isInteger(n))
          throw new Error(
            `${years} years is not a whole number of payments with ${perYear} payments a year.`,
          )
        if (n > MAX_PERIODS) throw new Error(`That is ${n} payments. The limit is ${MAX_PERIODS}.`)
        return loan({ principal, annualRate: rate, periods: n, perYear })
      }),
    [principal, rate, years, perYear],
  )
  const f = (id: string, label: string, v: string, set: (s: string) => void) => (
    <div>
      <label htmlFor={id} className="block font-medium">
        {label}
      </label>
      <input
        id={id}
        className={`${inputCls} mt-1 w-40`}
        value={v}
        inputMode="decimal"
        onChange={(e) => set(e.target.value)}
      />
    </div>
  )
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-4">
        {f('ln-p', 'Amount borrowed', principal, setPrincipal)}
        {f('ln-r', 'Interest rate per year (%)', rate, setRate)}
        {f('ln-y', 'Term (years)', years, setYears)}
        <Select<Ppy>
          label="Payments"
          value={perYear}
          onChange={setPerYear}
          options={PERIODS_PER_YEAR.map((p): [Ppy, string] => [p, LABEL[p]])}
        />
      </div>
      {!r.ok && <ErrorBox message={r.message} />}
      {r.ok && (
        <>
          <dl className="grid max-w-md grid-cols-2 gap-y-1" aria-label="Summary">
            <dt>Payment each period</dt>
            <dd className="font-mono text-lg font-medium" data-testid="loan-payment">
              {r.value.payment}
            </dd>
            <dt>Last payment</dt>
            <dd className="font-mono" data-testid="loan-last">
              {r.value.lastPayment}
            </dd>
            <dt>Total interest</dt>
            <dd className="font-mono" data-testid="loan-interest">
              {r.value.totalInterest}
            </dd>
            <dt>Total paid</dt>
            <dd className="font-mono">{r.value.totalPaid}</dd>
            <dt>Number of payments</dt>
            <dd className="font-mono">{r.value.rows.length}</dd>
          </dl>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className={btnSecondary}
              onClick={() =>
                downloadBytes(
                  new TextEncoder().encode(scheduleCsv(r.value.rows)),
                  'amortisation.csv',
                  'text/csv',
                )
              }
            >
              Download the schedule (CSV)
            </button>
            <button
              type="button"
              className={btnSecondary}
              onClick={() => setShowAll(!showAll)}
              aria-expanded={showAll}
            >
              {showAll ? 'Show fewer rows' : `Show all ${r.value.rows.length} rows`}
            </button>
          </div>
          <div className="max-h-96 overflow-auto">
            <table className="w-full text-right text-sm">
              <caption className="sr-only">Payment schedule</caption>
              <thead>
                <tr className="border-b border-slate-400">
                  {['No.', 'Payment', 'Interest', 'Principal', 'Balance'].map((h) => (
                    <th key={h} scope="col" className="py-1 pr-3">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="font-mono">
                {(showAll ? r.value.rows : r.value.rows.slice(0, 12)).map((x) => (
                  <tr key={x.n} className="border-b border-slate-200">
                    <td className="py-1 pr-3">{x.n}</td>
                    <td className="pr-3">{x.payment}</td>
                    <td className="pr-3">{x.interest}</td>
                    <td className="pr-3">{x.principal}</td>
                    <td className="pr-3">{x.balance}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="text-sm text-slate-700">
        An estimate for a level-payment loan, not financial advice. Interest each period is the rate
        divided by the payments per year (a nominal rate, compounded each period). The payment and
        each period's interest are rounded to the cent, and the last payment adjusts so the balance
        ends at exactly zero. Fees, insurance, taxes, variable rates and the rules of any particular
        lender or country are not included. The amount is not tied to a currency.
      </p>
    </div>
  )
}
