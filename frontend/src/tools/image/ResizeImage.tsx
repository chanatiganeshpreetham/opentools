import { useState } from 'react'
import { computeResize, type ResizeSpec } from '../../lib/image/dims'
import { ImageError } from '../../lib/image/errors'
import { EXT, outputName } from '../../lib/image/names'
import { transformImage } from '../../lib/image/process'
import { inputCls } from '../shared'
import BatchImageTool from './BatchImageTool'
import { FormatField, numberOrUndefined, QualityField, type FormatChoice } from './options'

type Mode = 'exact' | 'percent' | 'fit'

export default function ResizeImage() {
  const [mode, setMode] = useState<Mode>('exact')
  const [width, setWidth] = useState('')
  const [height, setHeight] = useState('')
  const [keepAspect, setKeepAspect] = useState(true)
  const [percent, setPercent] = useState('50')
  const [maxW, setMaxW] = useState('')
  const [maxH, setMaxH] = useState('')
  const [upscale, setUpscale] = useState(false)
  const [format, setFormat] = useState<FormatChoice>('same')
  const [quality, setQuality] = useState(90)

  const spec = (): ResizeSpec =>
    mode === 'exact'
      ? { mode, width: numberOrUndefined(width), height: numberOrUndefined(height), keepAspect }
      : mode === 'percent'
        ? { mode, percent: numberOrUndefined(percent) ?? NaN }
        : {
            mode,
            maxWidth: numberOrUndefined(maxW),
            maxHeight: numberOrUndefined(maxH),
            allowUpscale: upscale,
          }

  const num = (id: string, label: string, v: string, set: (s: string) => void, ph = '') => (
    <div>
      <label htmlFor={id} className="block font-medium">
        {label}
      </label>
      <input
        id={id}
        type="number"
        min={1}
        inputMode="numeric"
        className={`${inputCls} mt-1 w-36`}
        value={v}
        onChange={(e) => set(e.target.value)}
        placeholder={ph}
      />
    </div>
  )

  return (
    <BatchImageTool
      actionLabel="Resize images"
      zipName="resized-images.zip"
      options={
        <div className="space-y-4">
          <fieldset>
            <legend className="font-medium">Resize by</legend>
            {(
              [
                ['exact', 'Exact size in pixels'],
                ['percent', 'Percentage of the original'],
                ['fit', 'Fit inside a maximum size'],
              ] as const
            ).map(([v, label]) => (
              <label key={v} className="mt-1 flex items-center gap-2">
                <input type="radio" name="rmode" checked={mode === v} onChange={() => setMode(v)} />
                {label}
              </label>
            ))}
          </fieldset>
          {mode === 'exact' && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-4">
                {num('rw', 'Width (px)', width, setWidth)}
                {num('rh', 'Height (px)', height, setHeight)}
              </div>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={keepAspect}
                  onChange={(e) => setKeepAspect(e.target.checked)}
                />
                Keep the aspect ratio (fill in one side, or both to fit inside that box)
              </label>
            </div>
          )}
          {mode === 'percent' && num('rp', 'Percent', percent, setPercent, '50')}
          {mode === 'fit' && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-4">
                {num('mw', 'Maximum width (px)', maxW, setMaxW)}
                {num('mh', 'Maximum height (px)', maxH, setMaxH)}
              </div>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={upscale}
                  onChange={(e) => setUpscale(e.target.checked)}
                />
                Allow enlarging small images
              </label>
            </div>
          )}
          <FormatField value={format} onChange={setFormat} allowSame />
          <QualityField value={quality} onChange={setQuality} />
          <p className="text-sm text-slate-700">
            Resizing re-encodes the image. Metadata such as EXIF is not kept. Transparent areas turn
            white if the output is JPEG. Animated GIFs keep only their first frame.
          </p>
        </div>
      }
      precheck={() => {
        try {
          computeResize({ width: 1000, height: 1000 }, spec())
          return null
        } catch (e) {
          return e instanceof ImageError && e.code === 'range' ? e.message : null
        }
      }}
      process={async (file, signal) => {
        const r = await transformImage(file, {
          format,
          quality: quality / 100,
          resize: spec(),
          signal,
        })
        return {
          bytes: r.bytes,
          filename: outputName(file.name, `-${r.width}x${r.height}`, EXT[r.format] as string),
          mime: r.mime,
          note: `${r.srcWidth}×${r.srcHeight} → ${r.width}×${r.height} px`,
        }
      }}
    />
  )
}
