import { useId, useMemo, useState } from 'react'
import { convertWall, knownZones } from '../../lib/dev/timezone'
import { localZone } from '../../lib/dev/timestamp'
import { btnSecondary, ErrorBox, inputCls } from '../shared'
import { attempt, Select, Warnings } from './parts'

const DEFAULT_TARGETS = ['UTC', 'America/New_York', 'Europe/London', 'Asia/Kolkata', 'Asia/Tokyo']

function today(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export default function TimeZoneConverter() {
  const zones = useMemo(() => knownZones(), [])
  const [from, setFrom] = useState(() => {
    const z = localZone()
    return zones.includes(z) ? z : 'UTC'
  })
  const [date, setDate] = useState(today)
  const [time, setTime] = useState('09:00')
  const [targets, setTargets] = useState<string[]>(DEFAULT_TARGETS)
  const [add, setAdd] = useState('')
  const [pick, setPick] = useState<'earlier' | 'later'>('earlier')
  const listId = useId()

  const r = useMemo(
    () => attempt(() => convertWall({ date, time }, from, targets, pick)),
    [date, time, from, targets, pick],
  )
  const addZone = () => {
    const z = zones.find((x) => x.toLowerCase() === add.trim().toLowerCase())
    if (z && !targets.includes(z)) setTargets([...targets, z])
    if (z) setAdd('')
  }
  const unknown =
    add.trim() !== '' && !zones.some((x) => x.toLowerCase() === add.trim().toLowerCase())
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <label htmlFor="tz-date" className="block font-medium">
            Date
          </label>
          <input
            id="tz-date"
            type="date"
            className={`${inputCls} mt-1`}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="tz-time" className="block font-medium">
            Time (24-hour)
          </label>
          <input
            id="tz-time"
            type="time"
            className={`${inputCls} mt-1`}
            value={time}
            onChange={(e) => setTime(e.target.value)}
          />
        </div>
        <Select
          label="From time zone"
          value={from}
          onChange={setFrom}
          options={zones.map((z): [string, string] => [z, z])}
        />
      </div>
      {!r.ok && <ErrorBox message={r.message} />}
      {r.ok && (
        <>
          <Warnings list={r.value.notes} />
          {r.value.kind === 'ambiguous' && (
            <Select
              label="This time happens twice. Which one?"
              value={pick}
              onChange={setPick}
              options={[
                ['earlier', 'The first (before the clocks go back)'],
                ['later', 'The second (after the clocks go back)'],
              ]}
            />
          )}
          <table className="w-full text-left" aria-label="Converted times">
            <thead>
              <tr className="border-b border-slate-400 text-sm">
                <th scope="col" className="py-2 pr-3">
                  Time zone
                </th>
                <th scope="col" className="pr-3">
                  Local time
                </th>
                <th scope="col" className="pr-3">
                  UTC offset
                </th>
                <th scope="col">
                  <span className="sr-only">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {r.value.rows.map((row) => (
                <tr
                  key={row.zone}
                  className="border-b border-slate-200 align-top"
                  data-zone={row.zone}
                >
                  <th scope="row" className="py-2 pr-3 font-normal break-all">
                    {row.zone}
                  </th>
                  <td className="pr-3 font-mono" data-testid={`tz-${row.zone}`}>
                    {row.local}
                    {row.dayShift !== 0 && (
                      <span className="ml-2 text-sm text-slate-700">
                        ({row.dayShift > 0 ? `+${row.dayShift}` : row.dayShift} day
                        {Math.abs(row.dayShift) === 1 ? '' : 's'})
                      </span>
                    )}
                  </td>
                  <td className="pr-3 font-mono">{row.offset}</td>
                  <td>
                    <button
                      type="button"
                      className={btnSecondary}
                      aria-label={`Remove ${row.zone}`}
                      onClick={() => setTargets(targets.filter((t) => t !== row.zone))}
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="tz-add" className="block font-medium">
            Add a time zone
          </label>
          <input
            id="tz-add"
            list={listId}
            className={`${inputCls} mt-1 w-72 max-w-full`}
            value={add}
            placeholder="e.g. Australia/Sydney"
            autoComplete="off"
            onChange={(e) => setAdd(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') addZone()
            }}
          />
          <datalist id={listId}>
            {zones.map((z) => (
              <option key={z} value={z} />
            ))}
          </datalist>
        </div>
        <button
          type="button"
          className={btnSecondary}
          onClick={addZone}
          disabled={add.trim() === '' || unknown}
        >
          Add
        </button>
      </div>
      {unknown && (
        <p className="text-sm text-red-900">
          &quot;{add}&quot; is not a time zone name this browser knows (use names like
          Europe/Paris).
        </p>
      )}
      <p className="text-sm text-slate-700">
        Uses your browser&apos;s built-in time zone data (Intl), so the result follows the rules
        your browser and operating system currently have. Past and future rules for some places can
        differ between browsers, and governments change daylight saving rules with little notice, so
        check important meeting times. Where a local time does not exist (clocks jump forward) or
        happens twice (clocks go back), the tool says so. Nothing is sent anywhere.
      </p>
    </div>
  )
}
