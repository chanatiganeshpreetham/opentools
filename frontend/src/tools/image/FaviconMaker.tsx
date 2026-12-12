import { useState } from 'react'
import { baseName } from '../../lib/download'
import { ImageError } from '../../lib/image/errors'
import { makeFaviconZip, HEAD_SNIPPET, type Fit } from '../../lib/image/favicon'
import { formatBytes, LIMITS } from '../../lib/pdf/limits'
import {
  btnPrimary,
  ErrorBox,
  FileDropzone,
  messageOf,
  ResultPanel,
  Status,
  type ToolResult,
} from '../shared'
import { IMAGE_ACCEPT } from './BatchImageTool'

export default function FaviconMaker() {
  const [file, setFile] = useState<File | null>(null)
  const [fit, setFit] = useState<Fit>('cover')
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
  }
  const run = async () => {
    if (!file) return
    setError(null)
    setBusy(true)
    await new Promise((r) => setTimeout(r, 0))
    try {
      const r = await makeFaviconZip(file, fit)
      setResult({
        filename: `${baseName(file.name)}-favicons.zip`,
        bytes: r.zip,
        mime: 'application/zip',
        summary: `favicon.ico (16, 32 and 48 px) and PNG icons (16, 32, 180, 192 and 512 px) made from a ${r.sourceSize[0]}×${r.sourceSize[1]} px picture, with the HTML to paste into your page head.`,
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
        }}
      />
    )
  return (
    <div>
      <FileDropzone
        accept={IMAGE_ACCEPT}
        label="Choose a logo or picture, or drop it here"
        onFiles={choose}
        disabled={busy}
      />
      <ErrorBox message={error} />
      {file && (
        <>
          <p className="mt-4">
            <strong>{file.name}</strong> ({formatBytes(file.size)})
          </p>
          <fieldset className="mt-4">
            <legend className="font-medium">If the picture is not square</legend>
            <label className="mt-1 flex items-center gap-2">
              <input
                type="radio"
                name="fit"
                checked={fit === 'cover'}
                onChange={() => setFit('cover')}
              />
              Crop the centre to a square
            </label>
            <label className="mt-1 flex items-center gap-2">
              <input
                type="radio"
                name="fit"
                checked={fit === 'contain'}
                onChange={() => setFit('contain')}
              />
              Keep everything and add transparent space
            </label>
          </fieldset>
          {busy && <Status>Working…</Status>}
          <button type="button" className={`${btnPrimary} mt-4`} disabled={busy} onClick={run}>
            Create favicons
          </button>
        </>
      )}
      <p className="mt-4 text-sm text-slate-700">
        A square picture of at least 512 px gives the best result. Scaling is done by your browser,
        so tiny sizes of detailed logos may look soft: check them at 16 px before using them. Paste
        this into your page head after uploading the files to your site:
      </p>
      <pre className="mt-2 overflow-x-auto rounded border border-slate-300 bg-slate-50 p-3 text-sm">
        {HEAD_SNIPPET}
      </pre>
    </div>
  )
}
