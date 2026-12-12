import { useMemo, useState } from 'react'
import { contrastReport, formatAll, parseColor } from '../../lib/dev/color'
import { btnSecondary, ErrorBox, inputCls } from '../shared'
import { attempt } from './parts'

function ColorField(props: {
  id: string
  label: string
  value: string
  onChange: (v: string) => void
}) {
  const parsed = attempt(() => formatAll(parseColor(props.value)))
  return (
    <div>
      <label htmlFor={props.id} className="block font-medium">
        {props.label}
      </label>
      <div className="mt-1 flex items-center gap-2">
        <input
          id={props.id}
          className={`${inputCls} w-64 font-mono`}
          value={props.value}
          spellCheck={false}
          onChange={(e) => props.onChange(e.target.value)}
        />
        <input
          type="color"
          aria-label={`${props.label}: pick a colour`}
          className="h-11 w-14 cursor-pointer rounded border border-slate-500 bg-white p-1"
          value={parsed.ok ? parsed.value.hex.slice(0, 7) : '#000000'}
          onChange={(e) => props.onChange(e.target.value)}
        />
      </div>
    </div>
  )
}

export default function ColorConverter() {
  const [fg, setFg] = useState('#1d4ed8')
  const [bg, setBg] = useState('#ffffff')
  const [note, setNote] = useState('')
  const out = useMemo(() => attempt(() => formatAll(parseColor(fg))), [fg])
  const contrast = useMemo(
    () => attempt(() => contrastReport(parseColor(fg), parseColor(bg))),
    [fg, bg],
  )
  const copy = async (v: string) => {
    try {
      await navigator.clipboard.writeText(v)
      setNote(`Copied ${v}`)
    } catch {
      setNote('Copy is not available here. Select the text and copy it yourself.')
    }
  }
  const pass = (ok: boolean) => (ok ? 'Pass' : 'Fail')
  return (
    <div className="space-y-6">
      <ColorField id="color-in" label="Colour" value={fg} onChange={setFg} />
      <p className="text-sm text-slate-700">
        Accepts #rgb, #rrggbb, #rrggbbaa, rgb(), hsl(), hwb() and oklch(). Names like “red” are not
        supported.
      </p>
      {!out.ok && <ErrorBox message={out.message} />}
      {out.ok && (
        <section aria-label="Converted values">
          <div
            className="h-16 w-full max-w-md rounded border border-slate-500"
            style={{ background: out.value.hex }}
            role="img"
            aria-label={`Preview of ${out.value.hex}`}
          />
          <dl className="mt-3 divide-y divide-slate-300 rounded border border-slate-300 bg-white">
            {(
              [
                ['HEX', out.value.hex],
                ['RGB', out.value.rgb],
                ['HSL', out.value.hsl],
                ['HWB', out.value.hwb],
                ['OKLCH', out.value.oklch],
              ] as [string, string][]
            ).map(([k, v]) => (
              <div key={k} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <dt className="font-medium">{k}</dt>
                <dd className="flex items-center gap-3">
                  <code className="break-all">{v}</code>
                  <button
                    type="button"
                    className={btnSecondary}
                    onClick={() => void copy(v)}
                    aria-label={`Copy ${k}`}
                  >
                    Copy
                  </button>
                </dd>
              </div>
            ))}
          </dl>
          <p role="status" className="mt-2 text-sm text-slate-700">
            {note}
          </p>
          {!out.value.inGamut && (
            <p
              role="status"
              className="mt-2 rounded border border-amber-600 bg-amber-50 p-2 text-sm text-amber-950"
            >
              This colour is outside the sRGB gamut. HEX, RGB, HSL and HWB show the nearest clipped
              colour; OKLCH keeps the exact value.
            </p>
          )}
        </section>
      )}

      <section aria-labelledby="contrast-h" className="space-y-3">
        <h2 id="contrast-h" className="text-lg font-semibold">
          Contrast checker (WCAG 2.x)
        </h2>
        <ColorField id="color-bg" label="Background colour" value={bg} onChange={setBg} />
        {contrast.ok && (
          <>
            <div
              className="rounded border border-slate-500 p-4"
              style={{ background: out.ok ? bg : undefined, color: fg }}
            >
              Sample text in the colour above
            </div>
            <p role="status" className="text-lg font-semibold">
              Contrast ratio {contrast.value.display}:1
            </p>
            <table className="text-sm">
              <caption className="sr-only">WCAG results</caption>
              <thead>
                <tr>
                  <th scope="col" className="pr-6 text-left">
                    Level
                  </th>
                  <th scope="col" className="pr-6 text-left">
                    Normal text
                  </th>
                  <th scope="col" className="text-left">
                    Large text
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row" className="pr-6 text-left font-normal">
                    AA
                  </th>
                  <td className="pr-6">{pass(contrast.value.aaNormal)} (4.5:1)</td>
                  <td>{pass(contrast.value.aaLarge)} (3:1)</td>
                </tr>
                <tr>
                  <th scope="row" className="pr-6 text-left font-normal">
                    AAA
                  </th>
                  <td className="pr-6">{pass(contrast.value.aaaNormal)} (7:1)</td>
                  <td>{pass(contrast.value.aaaLarge)} (4.5:1)</td>
                </tr>
              </tbody>
            </table>
            <p className="text-sm text-slate-700">
              Transparency is ignored. Large text is 24 px, or 18.66 px bold, and up.
            </p>
          </>
        )}
        {!contrast.ok && <ErrorBox message={contrast.message} />}
      </section>
    </div>
  )
}
