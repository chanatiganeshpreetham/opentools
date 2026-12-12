import { useState } from 'react'
import { loadPixels } from '../../lib/image/canvas'
import { palette, type PaletteColor } from '../../lib/image/palette'
import { formatBytes, LIMITS } from '../../lib/pdf/limits'
import { ErrorBox, FileDropzone, inputCls, messageOf } from '../shared'
import { IMAGE_ACCEPT } from './BatchImageTool'

export default function ImagePalette() {
  const [colours, setColours] = useState<PaletteColor[] | null>(null)
  const [count, setCount] = useState(5)
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')

  const run = async (f: File, n: number) => {
    setBusy(true)
    setError(null)
    try {
      const px = await loadPixels(f)
      setColours(palette(px.data, n))
    } catch (e) {
      setColours(null)
      setError(messageOf(e))
    } finally {
      setBusy(false)
    }
  }
  const pick = (files: File[]) => {
    const f = files[0]
    if (!f) return
    if (f.size > LIMITS.maxFileBytes)
      return setError(
        `"${f.name}" is ${formatBytes(f.size)}. The browser limit is ${formatBytes(LIMITS.maxFileBytes)}.`,
      )
    setFile(f)
    void run(f, count)
  }
  const copy = async (hex: string) => {
    try {
      await navigator.clipboard.writeText(hex)
      setNote(`Copied ${hex}.`)
    } catch {
      setNote('Copy is not available here. Select the code and copy it yourself.')
    }
  }
  return (
    <div>
      <FileDropzone
        accept={IMAGE_ACCEPT}
        label="Choose a picture or drop it here"
        onFiles={pick}
        disabled={busy}
      />
      <div className="mt-4">
        <label htmlFor="pal-n" className="block font-medium">
          Number of colours
        </label>
        <select
          id="pal-n"
          className={`${inputCls} mt-1`}
          value={count}
          onChange={(e) => {
            const n = Number(e.target.value)
            setCount(n)
            if (file) void run(file, n)
          }}
        >
          {[3, 4, 5, 6, 8, 10, 12, 16].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </div>
      <ErrorBox message={error} />
      {colours && colours.length === 0 && (
        <p className="mt-4">This picture has no visible pixels (it is fully transparent).</p>
      )}
      {colours && colours.length > 0 && (
        <ul className="mt-4 grid gap-3 sm:grid-cols-2" aria-label="Dominant colours">
          {colours.map((c) => (
            <li key={c.hex} className="flex items-center gap-3 rounded border border-slate-300 p-2">
              <span
                className="h-14 w-14 shrink-0 rounded border border-slate-400"
                style={{ backgroundColor: c.hex }}
                aria-hidden="true"
              />
              <div className="text-sm">
                <button
                  type="button"
                  className="font-mono text-base underline"
                  onClick={() => copy(c.hex)}
                  aria-label={`Copy ${c.hex}`}
                >
                  {c.hex}
                </button>
                <div data-testid={`share-${c.hex}`}>
                  {(c.share * 100).toFixed(1)} % of the picture
                </div>
                <div>
                  White text: {c.contrastWhite.toFixed(2)}:1{' '}
                  {c.contrastWhite >= 4.5
                    ? '(passes AA)'
                    : c.contrastWhite >= 3
                      ? '(large text only)'
                      : '(fails)'}
                </div>
                <div>
                  Black text: {c.contrastBlack.toFixed(2)}:1{' '}
                  {c.contrastBlack >= 4.5
                    ? '(passes AA)'
                    : c.contrastBlack >= 3
                      ? '(large text only)'
                      : '(fails)'}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p role="status" className="mt-2 text-sm">
        {note}
      </p>
      <p className="mt-2 text-sm text-slate-700">
        Colours are found by grouping pixels, starting from a median cut and refining with a few
        rounds of nearest-colour averaging, on at most 60,000 evenly spaced pixels. Mostly
        transparent pixels are ignored. The shares are of the pixels counted. Contrast follows WCAG
        2.x (4.5:1 for normal text, 3:1 for large text); it says nothing about colour-blind safety.
      </p>
    </div>
  )
}
