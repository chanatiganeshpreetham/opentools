import { useEffect, useRef, useState } from 'react'
import { describe, gpsDecimal, readExif, type ExifResult } from '../../lib/image/exif'
import { isSupportedInput } from '../../lib/image/header'
import { formatBytes, LIMITS } from '../../lib/pdf/limits'
import { ErrorBox, FileDropzone, messageOf } from '../shared'
import { IMAGE_ACCEPT } from './BatchImageTool'

export default function ExifViewer() {
  const [name, setName] = useState('')
  const [res, setRes] = useState<ExifResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [size, setSize] = useState(0)
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (res) ref.current?.focus()
  }, [res])

  const pick = async (files: File[]) => {
    setError(null)
    setRes(null)
    const f = files[0]
    if (!f) return
    if (f.size > LIMITS.maxFileBytes)
      return setError(
        `"${f.name}" is ${formatBytes(f.size)}. The browser limit is ${formatBytes(LIMITS.maxFileBytes)}.`,
      )
    try {
      const bytes = new Uint8Array(await f.arrayBuffer())
      if (!isSupportedInput(bytes))
        return setError(`"${f.name}" is not a JPEG, PNG, WebP or GIF image.`)
      setName(f.name)
      setSize(f.size)
      setRes(readExif(bytes))
    } catch (e) {
      setError(messageOf(e))
    }
  }
  const gps = res ? gpsDecimal(res) : null
  return (
    <div>
      <FileDropzone accept={IMAGE_ACCEPT} label="Choose a photo or drop it here" onFiles={pick} />
      <ErrorBox message={error} />
      {res && (
        <section className="mt-6" aria-labelledby="exif-h">
          <h2 id="exif-h" ref={ref} tabIndex={-1} className="font-medium">
            {name} ({formatBytes(size)})
          </h2>
          {res.tags.length === 0 ? (
            <p className="mt-2" data-testid="exif-none">
              No EXIF metadata found in this file.
            </p>
          ) : (
            <>
              {res.hasGps && (
                <p className="mt-2 rounded border border-amber-700 bg-amber-50 p-3" role="note">
                  This photo contains a GPS location
                  {gps ? `: ${gps.lat.toFixed(6)}, ${gps.lon.toFixed(6)}` : ''}. Anyone you send the
                  file to can read it. Use Remove image metadata before sharing. No map is loaded,
                  so nothing about this file leaves your device.
                </p>
              )}
              {res.truncated && (
                <p className="mt-2 text-sm">
                  The metadata block is damaged or cut off; the fields below are what could be read.
                </p>
              )}
              <table className="mt-3 w-full text-left text-sm">
                <caption className="sr-only">EXIF metadata</caption>
                <thead>
                  <tr className="border-b border-slate-400">
                    <th scope="col" className="py-1 pr-3">
                      Field
                    </th>
                    <th scope="col">Value</th>
                  </tr>
                </thead>
                <tbody>
                  {res.tags.map((t) => (
                    <tr key={`${t.ifd}-${t.tag}`} className="border-b border-slate-200 align-top">
                      <th scope="row" className="py-1 pr-3 font-normal text-slate-700">
                        {t.name}
                      </th>
                      <td className="break-all font-mono" data-testid={`exif-${t.ifd}-${t.tag}`}>
                        {describe(t)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </section>
      )}
      <p className="mt-4 text-sm text-slate-700">
        Shows the text fields of EXIF data (camera, settings, date, GPS) in JPEG, PNG and WebP
        files. Opaque fields such as maker notes and embedded thumbnails are not shown. The file is
        read in your browser and is not uploaded.
      </p>
    </div>
  )
}
