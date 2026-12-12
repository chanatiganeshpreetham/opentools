import { useMemo, useState } from 'react'
import { formatInteger, parseInteger, widthView, WIDTHS } from '../../lib/dev/base'
import { ErrorBox } from '../shared'
import { attempt, Select } from './parts'
import { inputCls } from '../shared'

export default function NumberBase() {
  const [text, setText] = useState('')
  const [base, setBase] = useState(10)
  const [custom, setCustom] = useState(36)
  const r = useMemo(
    () => (text.trim() === '' ? null : attempt(() => parseInteger(text, base))),
    [text, base],
  )
  const n = r?.ok ? r.value : null

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-6">
        <div>
          <label htmlFor="num" className="block font-medium">
            Number
          </label>
          <input
            id="num"
            className={`${inputCls} mt-1 w-80 font-mono`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            spellCheck={false}
          />
        </div>
        <Select
          label="Base of the number you typed"
          value={base}
          onChange={setBase}
          options={Array.from({ length: 35 }, (_, i): [number, string] => [
            i + 2,
            `${i + 2}${[2, 8, 10, 16].includes(i + 2) ? { 2: ' (binary)', 8: ' (octal)', 10: ' (decimal)', 16: ' (hex)' }[i + 2] : ''}`,
          ])}
        />
      </div>
      {r && !r.ok && <ErrorBox message={r.message} />}
      {n !== null && (
        <>
          <table className="text-sm">
            <caption className="sr-only">Value in common bases</caption>
            <tbody>
              {[
                [2, 'Binary'],
                [8, 'Octal'],
                [10, 'Decimal'],
                [16, 'Hex'],
              ].map(([b, name]) => (
                <tr key={b}>
                  <th scope="row" className="pr-4 text-left">
                    {name}
                  </th>
                  <td className="font-mono break-all" data-testid={`base-${b}`}>
                    {formatInteger(n, b as number)}
                  </td>
                </tr>
              ))}
              <tr>
                <th scope="row" className="pr-4 text-left">
                  <label htmlFor="cb">Base</label>{' '}
                  <input
                    id="cb"
                    type="number"
                    min={2}
                    max={36}
                    className={`${inputCls} w-16`}
                    value={custom}
                    onChange={(e) =>
                      setCustom(Math.min(36, Math.max(2, Number(e.target.value) || 2)))
                    }
                  />
                </th>
                <td className="font-mono break-all" data-testid="base-custom">
                  {formatInteger(n, custom)}
                </td>
              </tr>
            </tbody>
          </table>
          <table className="text-sm">
            <caption className="text-left font-medium">
              Fixed-width integers (two's complement)
            </caption>
            <thead>
              <tr>
                <th scope="col" className="pr-4 text-left">
                  Width
                </th>
                <th scope="col" className="pr-4 text-left">
                  Fits as
                </th>
                <th scope="col" className="text-left">
                  Bit pattern (hex)
                </th>
              </tr>
            </thead>
            <tbody>
              {WIDTHS.map((w) => {
                const v = widthView(n, w)
                return (
                  <tr key={w}>
                    <th scope="row" className="pr-4 text-left">
                      {w}-bit
                    </th>
                    <td className="pr-4">
                      {v.signed && v.unsigned
                        ? 'signed and unsigned'
                        : v.signed
                          ? 'signed only'
                          : v.unsigned
                            ? 'unsigned only'
                            : 'does not fit'}
                    </td>
                    <td className="font-mono break-all" data-testid={`w-${w}`}>
                      {v.hex ? `0x${v.hex} = ${v.binary}` : '-'}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </>
      )}
      <p className="text-sm text-slate-700">
        Exact for any size (up to 2000 digits). You can type a sign, underscores between digits, and
        a prefix such as 0x that matches the chosen base. Fractions are not supported.
      </p>
    </div>
  )
}
