import { useState } from 'react'
import { baseName } from '../../lib/download'
import { encodePixels, loadPixels } from '../../lib/image/canvas'
import { ImageError } from '../../lib/image/errors'
import { EXT } from '../../lib/image/names'
import { orientAll, type Orient } from '../../lib/image/orient'
import { formatBytes, LIMITS } from '../../lib/pdf/limits'
import {
  btnPrimary,
  btnSecondary,
  ErrorBox,
  FileDropzone,
  messageOf,
  ResultPanel,
  Status,
  type ToolResult,
} from '../shared'
import { IMAGE_ACCEPT } from './BatchImageTool'
import { FormatField, QualityField, type FormatChoice } from './options'

const LABEL: Record<Orient, string> = {
  rotate90: 'Rotate 90° clockwise',
  rotate270: 'Rotate 90° counter-clockwise',
  rotate180: 'Rotate 180°',
  flipH: 'Flip left-right',
  flipV: 'Flip top-bottom',
}
const ORDER: Orient[] = ['rotate90', 'rotate270', 'rotate180', 'flipH', 'flipV']

export default function RotateImage() {
  const [file, setFile] = useState<File | null>(null)
  const [ops, setOps] = useState<Orient[]>([])
  const [format, setFormat] = useState<FormatChoice>('same')
  const [quality, setQuality] = useState(92)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ToolResult | null>(null)

  const choose = (files: File[]) => {
    setError(null)
    const f = files[0]
    if (!f) return
    if (f.size > LIMITS.maxFileBytes)
      return setError(
        `"${f.name}" is ${formatBytes(f.size)}. The browser limit is ${formatBytes(LIMITS.maxFileBytes)}.`,
      )
    setFile(f)
    setOps([])
  }

  const run = async () => {
    if (!file) return
    setError(null)
    setBusy(true)
    await new Promise((r) => setTimeout(r, 0))
    try {
      const px = await loadPixels(file)
      const head = new Uint8Array(await file.slice(0, 16).arrayBuffer())
      const out: 'png' | 'jpeg' | 'webp' =
        format === 'same' ? (head[0] === 0xff ? 'jpeg' : head[0] === 0x52 ? 'webp' : 'png') : format
      const turned = orientAll(px, ops)
      const enc = await encodePixels(turned, out, quality / 100)
      setResult({
        filename: `${baseName(file.name)}-rotated.${EXT[out]}`,
        bytes: enc.bytes,
        mime: enc.mime,
        summary: `${turned.width}×${turned.height} px (from ${px.width}×${px.height}).${out === 'png' ? '' : ' JPEG and WebP are saved again, which is lossy; choose PNG to keep every pixel exactly.'}`,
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
          setOps([])
        }}
      />
    )

  return (
    <div>
      <FileDropzone
        accept={IMAGE_ACCEPT}
        label="Choose an image or drop it here"
        onFiles={choose}
        disabled={busy}
      />
      <ErrorBox message={error} />
      {file && (
        <>
          <p className="mt-4">
            <strong>{file.name}</strong> ({formatBytes(file.size)})
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            {ORDER.map((o) => (
              <button
                key={o}
                type="button"
                className={btnSecondary}
                onClick={() => setOps([...ops, o])}
              >
                {LABEL[o]}
              </button>
            ))}
            <button
              type="button"
              className={btnSecondary}
              onClick={() => setOps([])}
              disabled={ops.length === 0}
            >
              Clear steps
            </button>
          </div>
          <p className="mt-3" data-testid="steps">
            {ops.length === 0
              ? 'No steps yet. Pick one or more above; they are applied in order.'
              : `Steps: ${ops.map((o) => LABEL[o]).join(', then ')}.`}
          </p>
          <div className="mt-4 flex flex-wrap gap-6">
            <FormatField value={format} onChange={setFormat} allowSame />
            {format !== 'png' && <QualityField value={quality} onChange={setQuality} />}
          </div>
          {busy && <Status>Working…</Status>}
          <button
            type="button"
            className={`${btnPrimary} mt-4`}
            disabled={busy || ops.length === 0}
            onClick={run}
          >
            Apply
          </button>
          <p className="mt-4 text-sm text-slate-700">
            Photo orientation stored in the file (EXIF) is applied first, so the result is upright
            and carries no EXIF data. Animated images keep only the first frame.
          </p>
        </>
      )}
    </div>
  )
}
