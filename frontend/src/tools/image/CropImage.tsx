import { useEffect, useRef, useState } from 'react'
import { baseName } from '../../lib/download'
import { centeredAspectRect, type Rect, type Size } from '../../lib/image/dims'
import { ImageError } from '../../lib/image/errors'
import { EXT } from '../../lib/image/names'
import { probeImage, transformImage } from '../../lib/image/process'
import { formatBytes, LIMITS } from '../../lib/pdf/limits'
import {
  btnPrimary,
  btnSecondary,
  ErrorBox,
  FileDropzone,
  FileInfo,
  inputCls,
  messageOf,
  ResultPanel,
  Status,
  type ToolResult,
} from '../shared'
import { IMAGE_ACCEPT } from './BatchImageTool'
import { FormatField, QualityField, type FormatChoice } from './options'

const RATIOS: [string, number, number][] = [
  ['1:1 (square)', 1, 1],
  ['4:3', 4, 3],
  ['3:2', 3, 2],
  ['16:9', 16, 9],
  ['3:4 (portrait)', 3, 4],
  ['9:16 (portrait)', 9, 16],
]

export default function CropImage() {
  const [file, setFile] = useState<File | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [size, setSize] = useState<Size | null>(null)
  const [rect, setRect] = useState({ x: '0', y: '0', width: '', height: '' })
  const [format, setFormat] = useState<FormatChoice>('same')
  const [quality, setQuality] = useState(92)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ToolResult | null>(null)
  const urlRef = useRef<string | null>(null)
  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current)
    },
    [],
  )

  const choose = async (files: File[]) => {
    setError(null)
    const f = files[0]
    if (!f) return
    if (f.size > LIMITS.maxFileBytes)
      return setError(
        `"${f.name}" is ${formatBytes(f.size)}. The browser limit is ${formatBytes(LIMITS.maxFileBytes)}.`,
      )
    try {
      const s = await probeImage(f)
      if (urlRef.current) URL.revokeObjectURL(urlRef.current)
      const u = URL.createObjectURL(f)
      urlRef.current = u
      setFile(f)
      setUrl(u)
      setSize({ width: s.width, height: s.height })
      setRect({ x: '0', y: '0', width: String(s.width), height: String(s.height) })
    } catch (e) {
      setError(messageOf(e))
    }
  }

  const nums = (): Rect => ({
    x: Number(rect.x),
    y: Number(rect.y),
    width: Number(rect.width),
    height: Number(rect.height),
  })

  const applyRatio = (w: number, h: number) => {
    if (!size) return
    const r = centeredAspectRect(size, w, h)
    setRect({ x: String(r.x), y: String(r.y), width: String(r.width), height: String(r.height) })
  }

  const run = async () => {
    if (!file) return
    setError(null)
    setBusy(true)
    await new Promise((r) => setTimeout(r, 0))
    try {
      const r = await transformImage(file, { crop: nums(), format, quality: quality / 100 })
      setResult({
        filename: `${baseName(file.name)}-cropped.${EXT[r.format]}`,
        bytes: r.bytes,
        mime: r.mime,
        summary: `Cropped to ${r.width}×${r.height} px (from ${r.srcWidth}×${r.srcHeight}).`,
      })
    } catch (e) {
      setError(e instanceof ImageError ? e.message : messageOf(e))
    } finally {
      setBusy(false)
    }
  }

  if (result)
    return (
      <ResultPanel
        result={result}
        onReset={() => {
          setResult(null)
          setFile(null)
          setSize(null)
          setUrl(null)
        }}
      />
    )

  const field = (id: keyof typeof rect, label: string) => (
    <div>
      <label htmlFor={`crop-${id}`} className="block font-medium">
        {label}
      </label>
      <input
        id={`crop-${id}`}
        type="number"
        min={0}
        inputMode="numeric"
        className={`${inputCls} mt-1 w-28`}
        value={rect[id]}
        onChange={(e) => setRect((r) => ({ ...r, [id]: e.target.value }))}
      />
    </div>
  )

  const r = nums()
  const overlay =
    size && [r.x, r.y, r.width, r.height].every(Number.isFinite)
      ? {
          left: `${(r.x / size.width) * 100}%`,
          top: `${(r.y / size.height) * 100}%`,
          width: `${(r.width / size.width) * 100}%`,
          height: `${(r.height / size.height) * 100}%`,
        }
      : null

  return (
    <div>
      <FileDropzone
        accept={IMAGE_ACCEPT}
        label="Choose an image or drop it here"
        hint="JPEG, PNG, WebP or GIF."
        onFiles={choose}
        onRejected={() => setError('That file is not a JPEG, PNG, WebP or GIF image.')}
        disabled={busy}
      />
      <ErrorBox message={error} />
      {file && size && url && (
        <>
          <FileInfo name={file.name} size={file.size} />
          <p className="mt-2 text-sm">
            Original size: {size.width}×{size.height} px
          </p>
          <div className="relative mt-3 inline-block max-w-full">
            <img src={url} alt={`Preview of ${file.name}`} className="block h-auto max-w-full" />
            {overlay && (
              <div
                aria-hidden="true"
                data-testid="crop-overlay"
                className="pointer-events-none absolute border-2 border-blue-700 bg-blue-600/20"
                style={overlay}
              />
            )}
          </div>
          <fieldset className="mt-4">
            <legend className="font-medium">Crop area (pixels, from the top-left corner)</legend>
            <div className="mt-2 flex flex-wrap gap-4">
              {field('x', 'Left (X)')}
              {field('y', 'Top (Y)')}
              {field('width', 'Width')}
              {field('height', 'Height')}
            </div>
          </fieldset>
          <fieldset className="mt-4">
            <legend className="font-medium">Or use a centred shape</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {RATIOS.map(([label, w, h]) => (
                <button
                  key={label}
                  type="button"
                  className={btnSecondary}
                  onClick={() => applyRatio(w, h)}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                className={btnSecondary}
                onClick={() =>
                  setRect({
                    x: '0',
                    y: '0',
                    width: String(size.width),
                    height: String(size.height),
                  })
                }
              >
                Reset
              </button>
            </div>
          </fieldset>
          <div className="mt-4 space-y-4">
            <FormatField value={format} onChange={setFormat} allowSame />
            <QualityField value={quality} onChange={setQuality} />
          </div>
          {busy && <Status>Working…</Status>}
          <button type="button" className={`${btnPrimary} mt-4`} disabled={busy} onClick={run}>
            Crop image
          </button>
        </>
      )}
    </div>
  )
}
