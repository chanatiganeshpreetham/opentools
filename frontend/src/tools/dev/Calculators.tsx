import { useId, useMemo, useState, type ReactNode } from 'react'
import { bmi, discount, tip, WHO_BANDS } from '../../lib/dev/money'
import { formatRat } from '../../lib/dev/units'
import { ErrorBox, inputCls } from '../shared'
import { attempt, Select } from './parts'

function NumberField(props: {
  label: string
  value: string
  onChange: (v: string) => void
  width?: string
  hint?: string
}) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="block font-medium">
        {props.label}
      </label>
      <input
        id={id}
        className={`${inputCls} mt-1 ${props.width ?? 'w-40'} font-mono`}
        value={props.value}
        inputMode="decimal"
        autoComplete="off"
        onChange={(e) => props.onChange(e.target.value)}
        aria-describedby={props.hint ? `${id}-hint` : undefined}
      />
      {props.hint && (
        <p id={`${id}-hint`} className="text-sm text-slate-700">
          {props.hint}
        </p>
      )}
    </div>
  )
}

const Row = ({
  label,
  value,
  testId,
  strong,
}: {
  label: string
  value: ReactNode
  testId?: string
  strong?: boolean
}) => (
  <div className="flex flex-wrap justify-between gap-x-6 border-b border-slate-200 py-2">
    <dt className="text-slate-800">{label}</dt>
    <dd className={`font-mono ${strong ? 'text-xl font-medium' : ''}`} data-testid={testId}>
      {value}
    </dd>
  </div>
)

const Note = ({ children }: { children: ReactNode }) => (
  <p className="text-sm text-slate-700">{children}</p>
)

// ------------------------------------------------------------------ BMI

export function BmiCalculator() {
  const [system, setSystem] = useState<'metric' | 'imperial'>('metric')
  const [weight, setWeight] = useState('')
  const [height, setHeight] = useState('')
  const [feet, setFeet] = useState('')
  const [inches, setInches] = useState('')
  const empty =
    weight.trim() === '' &&
    (system === 'metric' ? height.trim() === '' : feet.trim() === '' && inches.trim() === '')
  const r = useMemo(
    () => (empty ? null : attempt(() => bmi({ system, weight, height, feet, inches }))),
    [empty, system, weight, height, feet, inches],
  )
  return (
    <div className="space-y-4">
      <Select
        label="Units"
        value={system}
        onChange={setSystem}
        options={[
          ['metric', 'Metric (kg, cm)'],
          ['imperial', 'Imperial (lb, ft, in)'],
        ]}
      />
      <div className="flex flex-wrap items-end gap-4">
        <NumberField
          label={system === 'metric' ? 'Weight (kg)' : 'Weight (lb)'}
          value={weight}
          onChange={setWeight}
        />
        {system === 'metric' ? (
          <NumberField label="Height (cm)" value={height} onChange={setHeight} />
        ) : (
          <>
            <NumberField label="Height: feet" value={feet} onChange={setFeet} width="w-24" />
            <NumberField label="Height: inches" value={inches} onChange={setInches} width="w-24" />
          </>
        )}
      </div>
      {r && !r.ok && <ErrorBox message={r.message} />}
      {r?.ok && (
        <section aria-label="Result" className="rounded-lg border border-slate-300 bg-white p-4">
          <p role="status" className="text-2xl font-medium">
            BMI <span data-testid="bmi-value">{r.value.bmi}</span> kg/m²
          </p>
          <p className="mt-1" data-testid="bmi-category">
            WHO adult category: {r.value.category}
          </p>
          <p className="mt-2 text-sm text-slate-800">
            At this height, a BMI between 18.5 and 25 corresponds to {r.value.normalLow} to{' '}
            {r.value.normalHigh} {r.value.unit}.
          </p>
        </section>
      )}
      <details className="rounded border border-slate-300 bg-white p-3">
        <summary className="cursor-pointer font-medium">WHO categories for adults</summary>
        <ul className="mt-2 text-sm">
          {WHO_BANDS.map((b, i) => {
            const next = WHO_BANDS[i + 1]
            const from = formatRat(b.from, 1)
            return (
              <li key={b.label}>
                {b.label}:{' '}
                {next ? `${from} to below ${formatRat(next.from, 1)}` : `${from} and above`}
              </li>
            )
          })}
        </ul>
      </details>
      <Note>
        BMI is weight divided by height squared. It is a rough population screening number, not a
        diagnosis and not medical advice: it does not tell fat from muscle or bone, and it is not
        validated the same way for children and teenagers, pregnancy, older adults, athletes or
        different ethnic groups. Categories are the WHO adult cut-offs, applied to the exact value
        rather than the rounded one. Talk to a health professional about your own situation.
        Calculated in your browser; nothing is stored or sent.
      </Note>
    </div>
  )
}

// ------------------------------------------------------------------ discount

export function DiscountCalculator() {
  const [mode, setMode] = useState<'sale' | 'original'>('sale')
  const [price, setPrice] = useState('')
  const [p1, setP1] = useState('')
  const [p2, setP2] = useState('')
  const [tax, setTax] = useState('')
  const r = useMemo(
    () =>
      price.trim() === '' && p1.trim() === ''
        ? null
        : attempt(() =>
            discount({ mode, price, percents: mode === 'sale' ? [p1, p2] : [p1], tax }),
          ),
    [mode, price, p1, p2, tax],
  )
  return (
    <div className="space-y-4">
      <Select
        label="What do you want to find?"
        value={mode}
        onChange={setMode}
        options={[
          ['sale', 'Sale price after a discount'],
          ['original', 'Original price from a sale price'],
        ]}
      />
      <div className="flex flex-wrap items-end gap-4">
        <NumberField
          label={mode === 'sale' ? 'Original price' : 'Sale price'}
          value={price}
          onChange={setPrice}
        />
        <NumberField label="Discount (%)" value={p1} onChange={setP1} width="w-28" />
        {mode === 'sale' && (
          <NumberField
            label="Second discount (%), optional"
            value={p2}
            onChange={setP2}
            width="w-28"
            hint="Applied after the first."
          />
        )}
        {mode === 'sale' && (
          <NumberField
            label="Sales tax or VAT (%), optional"
            value={tax}
            onChange={setTax}
            width="w-28"
            hint="You enter your own rate."
          />
        )}
      </div>
      {r && !r.ok && <ErrorBox message={r.message} />}
      {r?.ok && (
        <section aria-label="Result" className="rounded-lg border border-slate-300 bg-white p-4">
          <dl>
            <Row label="Original price" value={r.value.original} testId="disc-original" />
            {r.value.steps.map((s, i) => (
              <Row
                key={i}
                label={`Discount ${r.value.steps.length > 1 ? i + 1 : ''} (${s.percent}%)`.replace(
                  '  ',
                  ' ',
                )}
                value={`− ${s.amount}`}
              />
            ))}
            <Row label="Sale price" value={r.value.sale} testId="disc-sale" strong />
            <Row label="You save" value={r.value.saved} testId="disc-saved" />
            {r.value.tax !== null && (
              <Row label="Tax" value={`+ ${r.value.tax}`} testId="disc-tax" />
            )}
            {r.value.total !== null && (
              <Row label="Total to pay" value={r.value.total} testId="disc-total" strong />
            )}
          </dl>
        </section>
      )}
      <Note>
        Amounts are worked out exactly and rounded to two decimals, half up, at each step, the way a
        till would: each discount is rounded to cents and taken off, then tax is added to the
        discounted price. Shops may round differently. Working back from a sale price gives the
        original price that would produce it, rounded to cents; several original prices can round to
        the same sale price. No currency is assumed and no tax rates are built in.
      </Note>
    </div>
  )
}

// ------------------------------------------------------------------ tip and split

export function TipCalculator() {
  const [bill, setBill] = useState('')
  const [pct, setPct] = useState('15')
  const [people, setPeople] = useState('1')
  const r = useMemo(
    () => (bill.trim() === '' ? null : attempt(() => tip({ bill, tipPercent: pct, people }))),
    [bill, pct, people],
  )
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-4">
        <NumberField label="Bill amount" value={bill} onChange={setBill} />
        <NumberField label="Tip (%)" value={pct} onChange={setPct} width="w-28" />
        <NumberField label="People" value={people} onChange={setPeople} width="w-24" />
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Common tip percentages">
        {['10', '15', '18', '20', '25'].map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={pct === p}
            className={`min-h-11 min-w-14 rounded-md border px-3 text-sm font-medium ${pct === p ? 'border-blue-800 bg-blue-800 text-[#ffffff]' : 'border-slate-500 bg-white hover:bg-slate-100'}`}
            onClick={() => setPct(p)}
          >
            {p}%
          </button>
        ))}
      </div>
      {r && !r.ok && <ErrorBox message={r.message} />}
      {r?.ok && (
        <section aria-label="Result" className="rounded-lg border border-slate-300 bg-white p-4">
          <dl>
            <Row label="Tip" value={r.value.tip} testId="tip-amount" />
            <Row label="Total with tip" value={r.value.total} testId="tip-total" strong />
            <Row
              label={r.value.people > 1 ? 'Each person pays' : 'You pay'}
              value={r.value.shareHigh ? `${r.value.share} or ${r.value.shareHigh}` : r.value.share}
              testId="tip-share"
            />
          </dl>
          {r.value.shareHigh && (
            <p className="mt-2 text-sm" data-testid="tip-split-note">
              The total does not divide evenly. {r.value.extraPeople}{' '}
              {r.value.extraPeople === 1 ? 'person pays' : 'people pay'} {r.value.shareHigh} and the
              other {r.value.people - r.value.extraPeople} pay {r.value.share}, so the shares add up
              to the total exactly.
            </p>
          )}
        </section>
      )}
      <Note>
        The tip is calculated on the bill you enter (include or exclude tax as local custom
        suggests) and rounded to two decimals, half up. Tipping customs differ by country; the
        percentages are only shortcuts. No currency is assumed.
      </Note>
    </div>
  )
}
