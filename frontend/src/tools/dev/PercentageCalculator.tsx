import { useMemo, useState } from 'react'
import { percent, type PercentOp } from '../../lib/dev/calc'
import { ErrorBox, inputCls } from '../shared'
import { attempt, Select } from './parts'

const OPS: Record<PercentOp, { label: string; a: string; b: string; unit: string }> = {
  of: { label: 'What is X% of Y?', a: 'X (percent)', b: 'Y', unit: '' },
  what: { label: 'X is what percent of Y?', a: 'X', b: 'Y', unit: '%' },
  change: { label: 'Percentage change from X to Y', a: 'X (from)', b: 'Y (to)', unit: '%' },
  increase: { label: 'Increase Y by X%', a: 'X (percent)', b: 'Y', unit: '' },
  decrease: { label: 'Decrease Y by X%', a: 'X (percent)', b: 'Y', unit: '' },
}

export default function PercentageCalculator() {
  const [op, setOp] = useState<PercentOp>('of')
  const [a, setA] = useState('15')
  const [b, setB] = useState('200')
  const [digits, setDigits] = useState(6)
  const r = useMemo(() => attempt(() => percent(op, a, b, digits)), [op, a, b, digits])
  const o = OPS[op]
  return (
    <div className="space-y-4">
      <Select
        label="Calculation"
        value={op}
        onChange={setOp}
        options={(Object.keys(OPS) as PercentOp[]).map((k): [PercentOp, string] => [
          k,
          OPS[k].label,
        ])}
      />
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <label htmlFor="pa" className="block font-medium">
            {o.a}
          </label>
          <input
            id="pa"
            className={`${inputCls} mt-1 w-40 font-mono`}
            value={a}
            onChange={(e) => setA(e.target.value)}
            inputMode="decimal"
          />
        </div>
        <div>
          <label htmlFor="pb" className="block font-medium">
            {o.b}
          </label>
          <input
            id="pb"
            className={`${inputCls} mt-1 w-40 font-mono`}
            value={b}
            onChange={(e) => setB(e.target.value)}
            inputMode="decimal"
          />
        </div>
        <Select
          label="Decimals"
          value={digits}
          onChange={setDigits}
          options={[0, 2, 4, 6, 9, 12].map((n): [number, string] => [n, String(n)])}
        />
      </div>
      {!r.ok && <ErrorBox message={r.message} />}
      {r.ok && (
        <p role="status" className="text-xl font-medium" data-testid="pct-result">
          {r.value}
          {o.unit}
        </p>
      )}
      <p className="text-sm text-slate-700">
        Exact arithmetic (no floating-point error); only the final rounding to the chosen decimals,
        half away from zero, is approximate. Percentage change from zero is undefined and is
        refused.
      </p>
    </div>
  )
}
