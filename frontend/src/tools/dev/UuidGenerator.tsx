import { useState } from 'react'
import { generateUuids, MAX_UUIDS } from '../../lib/dev/uuid'
import { btnPrimary, ErrorBox, inputCls, messageOf } from '../shared'
import { Check, Output, Select } from './parts'

export default function UuidGenerator() {
  const [version, setVersion] = useState<4 | 7>(4)
  const [count, setCount] = useState('5')
  const [upper, setUpper] = useState(false)
  const [hyphens, setHyphens] = useState(true)
  const [list, setList] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)

  const run = () => {
    try {
      setList(generateUuids({ version, count: Number(count), uppercase: upper, hyphens }))
      setError(null)
    } catch (e) {
      setError(messageOf(e))
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-6">
        <Select
          label="Version"
          value={version}
          onChange={setVersion}
          options={[
            [4, 'v4 (random)'],
            [7, 'v7 (time-ordered)'],
          ]}
        />
        <div>
          <label htmlFor="uuid-count" className="block font-medium">
            How many (1–{MAX_UUIDS})
          </label>
          <input
            id="uuid-count"
            type="number"
            min={1}
            max={MAX_UUIDS}
            inputMode="numeric"
            className={`${inputCls} mt-1 w-28`}
            value={count}
            onChange={(e) => setCount(e.target.value)}
          />
        </div>
        <Check label="Uppercase" checked={upper} onChange={setUpper} />
        <Check label="Hyphens" checked={hyphens} onChange={setHyphens} />
      </div>
      <button type="button" className={btnPrimary} onClick={run}>
        Generate
      </button>
      <ErrorBox message={error} />
      {list.length > 0 && (
        <Output
          label="UUIDs"
          value={list.join('\n')}
          filename="uuids.txt"
          rows={Math.min(12, list.length + 1)}
        />
      )}
      <p className="text-sm text-slate-700">
        Generated in your browser with its cryptographically secure random source. v7 puts the
        current time in the first 48 bits, followed by a 12-bit counter (RFC 9562 method 1), so
        values sort by creation order even when made in the same millisecond. UUIDs are identifiers,
        not secrets or passwords.
      </p>
    </div>
  )
}
