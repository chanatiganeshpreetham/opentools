import { useMemo, useState } from 'react'
import { explainCron, MAX_RUNS } from '../../lib/dev/cron'
import { formatInZone, localZone } from '../../lib/dev/timestamp'
import { ErrorBox, inputCls } from '../shared'
import { attempt } from './parts'

export default function CronExplainer() {
  const [expr, setExpr] = useState('0 9 * * 1-5')
  const [zone, setZone] = useState(localZone())
  const [count, setCount] = useState(10)
  const [from] = useState(() => new Date())
  const r = useMemo(
    () => attempt(() => explainCron(expr, count, zone, from)),
    [expr, zone, count, from],
  )

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="cron" className="block font-medium">
          Cron expression (5 fields)
        </label>
        <input
          id="cron"
          className={`${inputCls} mt-1 w-full font-mono`}
          value={expr}
          onChange={(e) => setExpr(e.target.value)}
          spellCheck={false}
          aria-describedby="cron-help"
        />
        <p id="cron-help" className="text-sm text-slate-700">
          minute hour day-of-month month day-of-week, for example 30 2 * * mon-fri
        </p>
      </div>
      <div className="flex flex-wrap gap-6">
        <div>
          <label htmlFor="cz" className="block font-medium">
            Time zone (IANA name)
          </label>
          <input
            id="cz"
            className={`${inputCls} mt-1 w-64`}
            value={zone}
            onChange={(e) => setZone(e.target.value)}
            spellCheck={false}
          />
        </div>
        <div>
          <label htmlFor="cn" className="block font-medium">
            Runs to show (1 to {MAX_RUNS})
          </label>
          <input
            id="cn"
            type="number"
            min={1}
            max={MAX_RUNS}
            className={`${inputCls} mt-1 w-24`}
            value={count}
            onChange={(e) => setCount(Number(e.target.value))}
          />
        </div>
      </div>
      {!r.ok && <ErrorBox message={r.message} />}
      {r.ok && (
        <>
          <p role="status" className="text-lg font-medium" data-testid="cron-text">
            {r.value.text}
          </p>
          {r.value.note && <p className="text-sm">{r.value.note}</p>}
          <table className="text-sm">
            <caption className="text-left font-medium">Next runs from now, in {zone}</caption>
            <thead>
              <tr>
                <th scope="col" className="pr-4 text-left">
                  Local time
                </th>
                <th scope="col" className="text-left">
                  UTC
                </th>
              </tr>
            </thead>
            <tbody>
              {r.value.runs.map((iso) => (
                <tr key={iso}>
                  <td className="pr-4 font-mono" data-testid="cron-run">
                    {formatInZone(Date.parse(iso), zone).iso.replace('.000', '')}
                  </td>
                  <td className="font-mono">{iso}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-sm text-slate-700">
            {r.value.dialect} When the clocks change, a time that does not exist runs just after the
            gap, and a time that happens twice runs once.
          </p>
        </>
      )}
    </div>
  )
}
