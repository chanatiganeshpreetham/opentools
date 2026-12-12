import { useState } from 'react'
import {
  CLASSES,
  entropyBits,
  generatePassword,
  MAX_LENGTH,
  type ClassName,
} from '../../lib/dev/password'
import { btnPrimary, btnSecondary, ErrorBox, inputCls, messageOf } from '../shared'
import { Check } from './parts'

const NAMES: Record<ClassName, string> = {
  lower: 'Lowercase letters',
  upper: 'Uppercase letters',
  digits: 'Digits',
  symbols: 'Symbols',
}

export default function PasswordGenerator() {
  const [length, setLength] = useState(20)
  const [classes, setClasses] = useState<ClassName[]>(['lower', 'upper', 'digits'])
  const [ambiguous, setAmbiguous] = useState(false)
  const [count, setCount] = useState(1)
  const [list, setList] = useState<string[]>([])
  const [bits, setBits] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState('')

  const make = () => {
    try {
      const o = { length, classes, excludeAmbiguous: ambiguous }
      setList(Array.from({ length: count }, () => generatePassword(o)))
      setBits(entropyBits(o))
      setError(null)
    } catch (e) {
      setList([])
      setBits(null)
      setError(messageOf(e))
    }
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(list.join('\n'))
      setNote('Copied.')
    } catch {
      setNote('Copy is not available here. Select the text and copy it yourself.')
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-6">
        <div>
          <label htmlFor="len" className="block font-medium">
            Length (1 to {MAX_LENGTH})
          </label>
          <input
            id="len"
            type="number"
            min={1}
            max={MAX_LENGTH}
            className={`${inputCls} mt-1 w-24`}
            value={length}
            onChange={(e) => setLength(Number(e.target.value))}
          />
        </div>
        <div>
          <label htmlFor="cnt" className="block font-medium">
            How many (1 to 20)
          </label>
          <input
            id="cnt"
            type="number"
            min={1}
            max={20}
            className={`${inputCls} mt-1 w-24`}
            value={count}
            onChange={(e) => setCount(Math.min(20, Math.max(1, Number(e.target.value) || 1)))}
          />
        </div>
      </div>
      <fieldset>
        <legend className="font-medium">Characters</legend>
        {(Object.keys(CLASSES) as ClassName[]).map((c) => (
          <Check
            key={c}
            label={NAMES[c]}
            checked={classes.includes(c)}
            onChange={(v) => setClasses(v ? [...classes, c] : classes.filter((x) => x !== c))}
          />
        ))}
        <Check
          label="Leave out look-alike characters (I l 1 O 0 o and some symbols)"
          checked={ambiguous}
          onChange={setAmbiguous}
        />
      </fieldset>
      <div className="flex gap-3">
        <button type="button" className={btnPrimary} onClick={make}>
          Generate
        </button>
        <button
          type="button"
          className={btnSecondary}
          disabled={list.length === 0}
          onClick={() => void copy()}
        >
          Copy
        </button>
      </div>
      <ErrorBox message={error} />
      {list.length > 0 && (
        <>
          <ul aria-label="Generated passwords" className="space-y-1 font-mono">
            {list.map((p, i) => (
              <li key={i} data-testid="password" className="break-all">
                {p}
              </li>
            ))}
          </ul>
          {bits !== null && (
            <p className="text-sm">
              About {Math.floor(bits)} bits of strength if every character is random (an upper
              bound; requiring one of each kind lowers it slightly).
            </p>
          )}
          <p role="status" className="text-sm">
            {note}
          </p>
        </>
      )}
      <p className="text-sm text-slate-700">
        Made in your browser with the secure random generator; nothing is sent or stored. A password
        manager is the safest place to keep them.
      </p>
    </div>
  )
}
