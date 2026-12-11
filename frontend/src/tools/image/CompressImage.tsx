import { useState } from 'react'
import { EXT, outputName } from '../../lib/image/names'
import { transformImage } from '../../lib/image/process'
import { inputCls } from '../shared'
import BatchImageTool from './BatchImageTool'
import { FormatField, numberOrUndefined, QualityField, type FormatChoice } from './options'

export default function CompressImage() {
  const [quality, setQuality] = useState(75)
  const [format, setFormat] = useState<FormatChoice>('same')
  const [maxSide, setMaxSide] = useState('')

  return (
    <BatchImageTool
      actionLabel="Compress images"
      zipName="compressed-images.zip"
      options={
        <div className="space-y-4">
          <FormatField value={format} onChange={setFormat} allowSame />
          <QualityField value={quality} onChange={setQuality} />
          <div>
            <label htmlFor="maxside" className="block font-medium">
              Shrink large images (optional)
            </label>
            <input
              id="maxside"
              type="number"
              min={1}
              inputMode="numeric"
              className={`${inputCls} mt-1 w-40`}
              value={maxSide}
              onChange={(e) => setMaxSide(e.target.value)}
              placeholder="e.g. 2000"
              aria-describedby="maxside-help"
            />
            <p id="maxside-help" className="text-sm text-slate-700">
              Longest side in pixels. Smaller images are never enlarged.
            </p>
          </div>
          <p className="text-sm text-slate-700">
            Compression is lossy for JPEG and WebP. PNG stays lossless, so PNG files may not get
            much smaller; choose WebP or JPEG for bigger savings. Metadata such as EXIF is not kept.
            If a result would be larger than the original, the original is kept.
          </p>
        </div>
      }
      precheck={() => {
        const m = numberOrUndefined(maxSide)
        return maxSide.trim() !== '' && (m === undefined || !Number.isInteger(m) || m < 1)
          ? 'Enter the longest side as a whole number of pixels, or leave it empty.'
          : null
      }}
      process={async (file, signal) => {
        const m = numberOrUndefined(maxSide)
        const r = await transformImage(file, {
          format,
          quality: quality / 100,
          resize: m ? { mode: 'fit', maxWidth: m, maxHeight: m, allowUpscale: false } : undefined,
          signal,
        })
        const unchangedFormat = r.srcFormat === r.format
        if (unchangedFormat && !m && r.bytes.length >= file.size) {
          return {
            bytes: new Uint8Array(await file.arrayBuffer()),
            filename: outputName(file.name, '-compressed', EXT[r.format] as string),
            mime: r.mime,
            note: 'Already well compressed; original kept.',
          }
        }
        return {
          bytes: r.bytes,
          filename: outputName(file.name, '-compressed', EXT[r.format] as string),
          mime: r.mime,
          note: `${r.width}×${r.height} px`,
        }
      }}
    />
  )
}
