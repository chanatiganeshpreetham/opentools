import { useEffect, useRef, useState } from 'react'
import { downloadBytes, baseName } from '../../lib/download'
import { prepareSvg, MAX_SVG_BYTES } from '../../lib/image/svg'
import { formatBytes } from '../../lib/pdf/limits'
import { attempt, Field, Select, Valid, Warnings } from '../dev/parts'
import { btnPrimary, ErrorBox, inputCls, Status } from '../shared'

interface Rendered {
  url: string
  bytes: Uint8Array
  width: number
  height: number
  warnings: string[]
}

/** Draws the cleaned SVG through an <img> (scripts and outside loads are blocked by the browser) onto a canvas. */
async function render(svg: string, w: number, h: number, bg: string | null): Promise<Uint8Array> {
  const blobUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const img = new Image()
    img.decoding = 'async'
    const loaded = new Promise<void>((res, rej) => {
      img.onload = () => res()
      img.onerror = () => rej(new Error('draw'))
    })
    img.src = blobUrl
    await Promise.race([
      loaded,
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 15000)),
    ])
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    const ctx = c.getContext('2d')
    if (!ctx) throw new Error('canvas')
    if (bg) {
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, w, h)
    }
    ctx.drawImage(img, 0, 0, w, h)
    const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/png'))
    c.width = 0
    c.height = 0
    if (!blob) throw new Error('png')
    return new Uint8Array(await blob.arrayBuffer())
  } finally {
    URL.revokeObjectURL(blobUrl)
  }
}

export default function SvgToPng() {
  const [svg, setSvg] = useState('')
  const [fileName, setFileName] = useState('image')
  const [sizeMode, setSizeMode] = useState<'scale' | 'width'>('scale')
  const [scale, setScale] = useState(1)
  const [width, setWidth] = useState('1024')
  const [bgMode, setBgMode] = useState<'transparent' | 'white' | 'custom'>('transparent')
  const [color, setColor] = useState('#ffffff')
  const [done, setDone] = useState<{
    key: string
    out: Rendered | null
    error: string | null
  } | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const token = useRef(0)

  const widthNum = /^\d+$/.test(width.trim()) ? Number(width) : NaN
  const widthError = sizeMode === 'width' && svg.trim() !== '' && !(widthNum >= 1)
  const prepared =
    svg.trim() === '' || widthError
      ? null
      : attempt(() =>
          prepareSvg(svg, sizeMode === 'scale' ? { scale } : { scale: 1, targetWidth: widthNum }),
        )
  const bg = bgMode === 'transparent' ? null : bgMode === 'white' ? '#ffffff' : color
  const prepKey = prepared?.ok
    ? `${prepared.value.svg}|${prepared.value.width}x${prepared.value.height}|${bg}`
    : ''
  const current = prepKey !== '' && done?.key === prepKey ? done : null
  const busy = prepKey !== '' && current === null
  const out = current?.out ?? null
  const error = current?.error ?? null

  useEffect(() => {
    if (!prepared?.ok) return
    const my = ++token.current
    const p = prepared.value
    render(p.svg, p.width, p.height, bg)
      .then((bytes) => {
        if (my !== token.current) return
        const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'image/png' }))
        setDone((old) => {
          if (old?.out) URL.revokeObjectURL(old.out.url)
          return {
            key: prepKey,
            error: null,
            out: { url, bytes, width: p.width, height: p.height, warnings: p.warnings },
          }
        })
      })
      .catch(() => {
        if (my !== token.current) return
        setDone({
          key: prepKey,
          out: null,
          error:
            'Your browser could not draw this SVG. The file may be damaged, not well-formed XML, or use features the browser does not support when an SVG is drawn as an image.',
        })
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prepKey])

  useEffect(
    () => () => {
      token.current++
    },
    [],
  )

  const loadFile = async (f: File | undefined) => {
    if (!f) return
    setLoadError(null)
    if (f.size > MAX_SVG_BYTES) {
      setSvg('')
      return setLoadError(
        `"${f.name}" is ${formatBytes(f.size)}. The limit is ${formatBytes(MAX_SVG_BYTES)}.`,
      )
    }
    setFileName(baseName(f.name))
    setSvg(await f.text())
  }

  return (
    <div className="space-y-4">
      <Field
        label="SVG code (paste it, or load a file below)"
        value={svg}
        onChange={(v) => {
          setSvg(v)
          setFileName('image')
        }}
        rows={8}
        placeholder='<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">…</svg>'
      />
      <div>
        <label className="text-sm">
          <span className="mr-2">Or load an .svg file:</span>
          <input
            type="file"
            accept=".svg,image/svg+xml"
            onChange={(e) => {
              void loadFile(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </label>
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <Select
          label="Size"
          value={sizeMode}
          onChange={setSizeMode}
          options={[
            ['scale', 'Multiply the SVG size'],
            ['width', 'Set the width in pixels'],
          ]}
        />
        {sizeMode === 'scale' ? (
          <Select
            label="Scale"
            value={scale}
            onChange={setScale}
            options={[1, 2, 3, 4].map((n): [number, string] => [n, `${n}×`])}
          />
        ) : (
          <div>
            <label htmlFor="svg-width" className="block font-medium">
              Width (pixels)
            </label>
            <input
              id="svg-width"
              className={`${inputCls} mt-1 w-32`}
              value={width}
              inputMode="numeric"
              aria-invalid={widthError}
              onChange={(e) => setWidth(e.target.value)}
            />
          </div>
        )}
        <Select
          label="Background"
          value={bgMode}
          onChange={setBgMode}
          options={[
            ['transparent', 'Transparent'],
            ['white', 'White'],
            ['custom', 'Colour…'],
          ]}
        />
        {bgMode === 'custom' && (
          <div>
            <label htmlFor="svg-bg" className="block font-medium">
              Colour
            </label>
            <input
              id="svg-bg"
              type="color"
              className="mt-1 h-11 w-16 rounded border border-slate-500"
              value={color}
              onChange={(e) => setColor(e.target.value)}
            />
          </div>
        )}
      </div>
      {widthError && <ErrorBox message="The width must be a whole number of pixels, 1 or more." />}
      {prepared && !prepared.ok && <ErrorBox message={prepared.message} />}
      <ErrorBox message={loadError ?? error} />
      {busy && <Status>Drawing…</Status>}
      {out && !busy && (
        <section aria-label="Result" className="space-y-3">
          <Warnings list={out.warnings} />
          <Valid>
            PNG ready: {out.width} × {out.height} pixels, {formatBytes(out.bytes.length)}.
          </Valid>
          <img
            src={out.url}
            alt="Rendered PNG preview"
            data-testid="svg-png-preview"
            className="max-h-80 max-w-full rounded border border-slate-300 bg-[repeating-conic-gradient(#e2e8f0_0_25%,#ffffff_0_50%)] bg-[length:16px_16px] object-contain"
          />
          <div>
            <button
              type="button"
              className={btnPrimary}
              onClick={() => downloadBytes(out.bytes, `${fileName}.png`, 'image/png')}
            >
              Download {fileName}.png
            </button>
          </div>
        </section>
      )}
      <p className="text-sm text-slate-700">
        The SVG is drawn by your browser as a picture, so scripts in it never run and it cannot load
        outside files; SVGs that point to outside images, style sheets or addresses are refused
        rather than drawn incompletely, and scripts are removed from the copy that is drawn. Fonts
        that are not installed on your device are replaced, so text can look different; convert text
        to outlines first for exact results. Limits: 5 MB of SVG, 16384 pixels per side and 36
        million pixels in total. Rendering is by your browser, so results can differ slightly
        between browsers.
      </p>
    </div>
  )
}
