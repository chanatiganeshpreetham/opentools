import { useMemo, useState } from 'react'
import { CATEGORIES, convert } from '../../lib/dev/units'
import { ErrorBox, btnSecondary, inputCls } from '../shared'
import { attempt, Select } from './parts'

export default function UnitConverter() {
  const [cat, setCat] = useState('length')
  const category = CATEGORIES.find((c) => c.id === cat) ?? CATEGORIES[0]
  const [from, setFrom] = useState('in')
  const [to, setTo] = useState('mm')
  const [value, setValue] = useState('1')
  const [digits, setDigits] = useState(9)

  const changeCat = (id: string) => {
    const c = CATEGORIES.find((x) => x.id === id)
    if (!c) return
    setCat(id)
    setFrom(c.units[0]?.id ?? '')
    setTo(c.units[1]?.id ?? c.units[0]?.id ?? '')
  }
  const r = useMemo(
    () => attempt(() => convert(cat, from, to, value, digits)),
    [cat, from, to, value, digits],
  )
  const opts = (category?.units ?? []).map((x): [string, string] => [x.id, x.label])

  return (
    <div className="space-y-4">
      <Select
        label="Quantity"
        value={cat}
        onChange={changeCat}
        options={CATEGORIES.map((c): [string, string] => [c.id, c.label])}
      />
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <label htmlFor="uv" className="block font-medium">
            Value
          </label>
          <input
            id="uv"
            className={`${inputCls} mt-1 w-48 font-mono`}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            inputMode="decimal"
            spellCheck={false}
          />
        </div>
        <Select label="From" value={from} onChange={setFrom} options={opts} />
        <button
          type="button"
          className={btnSecondary}
          onClick={() => {
            setFrom(to)
            setTo(from)
          }}
        >
          Swap units
        </button>
        <Select label="To" value={to} onChange={setTo} options={opts} />
        <Select
          label="Decimals"
          value={digits}
          onChange={setDigits}
          options={[0, 2, 3, 6, 9, 12, 15].map((n): [number, string] => [n, String(n)])}
        />
      </div>
      {!r.ok && <ErrorBox message={r.message} />}
      {r.ok && (
        <div role="status">
          <p className="text-xl font-medium" data-testid="unit-result">
            {r.value.text}
          </p>
          <p className="text-sm text-slate-700">
            {r.value.factor !== null
              ? `Exact factor: 1 ${from} = ${r.value.factor} ${to}. `
              : 'Temperature is converted with offsets, not a single factor. '}
            Exact result: {r.value.exact}
          </p>
        </div>
      )}
      <p className="text-sm text-slate-700">
        Computed with exact fractions, so results are not subject to floating-point error; only the
        final rounding to the chosen decimals (half away from zero) is approximate. US customary
        volumes are US liquid units; calorie is the thermochemical calorie; BTU is International
        Table. No currency: it needs live rates. Numbers: 12.5 and 12,5 both mean twelve and a half;
        1,234.5 and 1.234,5 are read with thousands separators. A single comma before exactly three
        digits (1,234) is ambiguous, so it is refused rather than guessed.
      </p>
    </div>
  )
}
