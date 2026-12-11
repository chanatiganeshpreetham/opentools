import { useState } from 'react'
import { EXT, outputName } from '../../lib/image/names'
import { transformImage, type OutFormat } from '../../lib/image/process'
import BatchImageTool from './BatchImageTool'
import { FormatField, QualityField, type FormatChoice } from './options'

export default function ConvertImage() {
  const [format, setFormat] = useState<FormatChoice>('png')
  const [quality, setQuality] = useState(92)

  return (
    <BatchImageTool
      actionLabel="Convert images"
      zipName="converted-images.zip"
      options={
        <div className="space-y-4">
          <FormatField value={format} onChange={setFormat} label="Convert to" />
          <QualityField value={quality} onChange={setQuality} />
          <p className="text-sm text-slate-700">
            JPEG has no transparency, so transparent areas become white. Converting a JPEG to PNG
            does not restore quality that JPEG already lost. Animated GIFs keep only their first
            frame. Metadata such as EXIF is not kept. Your browser must support the output format;
            if it cannot create WebP you will see a message.
          </p>
        </div>
      }
      process={async (file, signal) => {
        const target = (format === 'same' ? 'png' : format) as OutFormat
        const r = await transformImage(file, { format: target, quality: quality / 100, signal })
        return {
          bytes: r.bytes,
          filename: outputName(file.name, '', EXT[r.format] as string),
          mime: r.mime,
          note: `${r.srcFormat.toUpperCase()} → ${r.format.toUpperCase()}, ${r.width}×${r.height} px`,
        }
      }}
    />
  )
}
