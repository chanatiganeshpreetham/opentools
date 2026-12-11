import { useState } from 'react'
import { assertPixelBudget } from '../../lib/image/header'
import { stripMetadata } from '../../lib/image/metadata'
import { EXT, MIME, outputName } from '../../lib/image/names'
import BatchImageTool from './BatchImageTool'

export default function RemoveMetadata() {
  const [keepOrientation, setKeepOrientation] = useState(true)

  return (
    <BatchImageTool
      actionLabel="Remove metadata"
      zipName="clean-images.zip"
      options={
        <div className="space-y-4">
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              className="mt-1"
              checked={keepOrientation}
              onChange={(e) => setKeepOrientation(e.target.checked)}
            />
            <span>
              Keep the rotation flag (recommended)
              <span className="block text-sm text-slate-700">
                Phone photos are often stored sideways with a flag that tells viewers to rotate
                them. Removing the flag would make those photos appear rotated. Nothing else from
                EXIF is kept.
              </span>
            </span>
          </label>
          <p className="text-sm text-slate-700">
            JPEG, PNG and WebP only. The picture itself is not re-encoded, so there is no quality
            loss. Removed: EXIF (camera, date, GPS location), XMP, IPTC, comments, text chunks and
            embedded thumbnails. Kept: the colour profile, so colours look the same.
          </p>
        </div>
      }
      process={async (file) => {
        const bytes = new Uint8Array(await file.arrayBuffer())
        assertPixelBudget(bytes, file.name)
        const r = stripMetadata(bytes, { keepOrientation })
        const notes: string[] = []
        if (r.removed.length)
          notes.push(
            `Removed ${r.removed.join(', ')}${r.hadGps ? ' (including GPS location)' : ''}.`,
          )
        else notes.push('No metadata found; file unchanged.')
        if (r.orientationKept !== 1) notes.push('Rotation flag kept.')
        return {
          bytes: r.bytes,
          filename: outputName(file.name, '-clean', EXT[r.format] as string),
          mime: MIME[r.format] as string,
          note: notes.join(' '),
        }
      }}
    />
  )
}
