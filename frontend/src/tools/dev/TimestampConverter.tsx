import { useMemo, useState } from 'react'
import {
  dateTextToEpoch,
  formatInZone,
  formatUtcIso,
  isEpochText,
  isValidZone,
  localZone,
  parseEpoch,
  relativeTime,
  UNITS,
  type Unit,
} from '../../lib/dev/timestamp'
import { btnSecondary, ErrorBox, inputCls } from '../shared'
import { attempt, Select } from './parts'

function zoneList(): string[] {
  try {
    const f = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf
    const z = f ? f('timeZone') : []
    return ['UTC', ...z.filter((x) => x !== 'UTC')]
  } catch {
    return ['UTC']
  }
}

export default function TimestampConverter() {
  const [input, setInput] = useState('')
  const [unit, setUnit] = useState<Unit | 'auto'>('auto')
  const [zone, setZone] = useState(localZone())
  const zones = useMemo(() => zoneList(), [])
  const zoneOk = isValidZone(zone)

  const result = useMemo(() => {
    if (input.trim() === '') return null
    return attempt(() => {
      if (!zoneOk) throw new Error('zone')
      if (isEpochText(input)) {
        const p = parseEpoch(input, unit)
        return {
          ms: Number(p.ms),
          note: `Read as ${UNITS.find(([u]) => u === p.unit)?.[1].toLowerCase()}${p.detected ? ' (auto-detected)' : ''}.`,
        }
      }
      const r = dateTextToEpoch(input, zone)
      const note = r.usedZone
        ? r.note || `No offset in the text, so it was read as ${zone} time.`
        : 'The offset in the text was used.'
      return { ms: r.ms, note }
    })
  }, [input, unit, zone, zoneOk])

  const rows = result?.ok
    ? ([
        ['UTC (ISO 8601)', formatUtcIso(result.value.ms)],
        [`${zone}`, formatInZone(result.value.ms, zone).iso],
        ['Your device', formatInZone(result.value.ms, localZone()).iso],
        ['Unix seconds', String(Math.floor(result.value.ms / 1000))],
        ['Unix milliseconds', String(result.value.ms)],
        ['Relative', relativeTime(result.value.ms)],
      ] as [string, string][])
    : []

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="ts-in" className="block font-medium">
          Unix time or date
        </label>
        <div className="mt-1 flex flex-wrap gap-2">
          <input
            id="ts-in"
            className={`${inputCls} w-full max-w-md font-mono`}
            value={input}
            placeholder="1700000000 or 2024-03-10 14:30:00"
            spellCheck={false}
            aria-describedby="ts-help"
            onChange={(e) => setInput(e.target.value)}
          />
          <button
            type="button"
            className={btnSecondary}
            onClick={() => setInput(String(Date.now()))}
          >
            Now (milliseconds)
          </button>
        </div>
        <p id="ts-help" className="text-sm text-slate-700">
          A number is Unix time. A date like 2024-03-10 14:30:00 is read in the time zone below
          unless it ends with Z or an offset such as +01:00.
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-6">
        <Select<Unit | 'auto'>
          label="Unit of a number"
          value={unit}
          onChange={setUnit}
          options={UNITS}
        />
        <div>
          <label htmlFor="ts-zone" className="block font-medium">
            Time zone
          </label>
          <input
            id="ts-zone"
            list="ts-zones"
            className={`${inputCls} mt-1 w-64`}
            value={zone}
            spellCheck={false}
            onChange={(e) => setZone(e.target.value)}
          />
          <datalist id="ts-zones">
            {zones.map((z) => (
              <option key={z} value={z} />
            ))}
          </datalist>
        </div>
      </div>
      {!zoneOk && (
        <ErrorBox
          message={`"${zone}" is not a time zone name. Use a name such as Europe/London or UTC.`}
        />
      )}
      {zoneOk && result && !result.ok && <ErrorBox message={result.message} />}
      {zoneOk && result?.ok && (
        <section aria-label="Result">
          <p role="status" className="text-sm text-slate-700">
            {result.value.note}
          </p>
          <dl className="mt-2 divide-y divide-slate-300 rounded border border-slate-300 bg-white">
            {rows.map(([k, v]) => (
              <div key={k} className="flex flex-wrap justify-between gap-2 p-3">
                <dt className="font-medium">{k}</dt>
                <dd className="font-mono break-all">{v}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </div>
  )
}
