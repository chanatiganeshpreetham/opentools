import { useState } from 'react'
import { api, ApiError } from '../api/client'
import { baseName } from '../lib/download'
import { formatBytes } from '../lib/pdf/limits'
import {
  btnPrimary,
  btnSecondary,
  ErrorBox,
  FileDropzone,
  FileInfo,
  ResultPanel,
  Status,
  type ToolResult,
} from './shared'

const MAX_MB = 50

export default function OptimizePdf() {
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ToolResult | null>(null)
  const [ctrl, setCtrl] = useState<AbortController | null>(null)

  const choose = (files: File[]) => {
    setError(null)
    const f = files[0]
    if (!f) return
    if (f.size > MAX_MB * 1024 * 1024)
      return setError(
        `"${f.name}" is ${formatBytes(f.size)}. The limit for this tool is ${MAX_MB} MB.`,
      )
    setFile(f)
  }

  const run = async () => {
    if (!file) return
    const c = new AbortController()
    setCtrl(c)
    setBusy(true)
    setError(null)
    try {
      const r = await api.optimizePdf(new Uint8Array(await file.arrayBuffer()), c.signal)
      const pct = Math.round((1 - r.optimizedSize / r.originalSize) * 100)
      setResult({
        filename: `${baseName(file.name)}-optimized.pdf`,
        bytes: r.bytes,
        mime: 'application/pdf',
        summary: r.reduced
          ? `Size went from ${formatBytes(r.originalSize)} to ${formatBytes(r.optimizedSize)} (${pct}% smaller). Images were not recompressed.`
          : 'No size reduction was possible without recompressing images, so the file is unchanged.',
      })
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') setError('Cancelled.')
      else setError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
      setCtrl(null)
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
      <p className="rounded border border-amber-700 bg-amber-50 p-3 text-amber-900">
        <strong>Server tool.</strong> This file is uploaded to the server, processed in an isolated
        process and deleted immediately afterwards. It is not sent to any other service.
      </p>
      <div className="mt-4">
        <FileDropzone
          accept="application/pdf,.pdf"
          label="Choose a PDF or drop it here"
          hint={`Up to ${MAX_MB} MB. Nothing is uploaded until you press the button.`}
          onFiles={choose}
          disabled={busy}
        />
      </div>
      <ErrorBox message={error} />
      {file && (
        <>
          <FileInfo name={file.name} size={file.size} />
          {busy && <Status>Uploading and optimizing…</Status>}
          <div className="mt-4 flex gap-3">
            <button type="button" className={btnPrimary} disabled={busy} onClick={run}>
              Upload and optimize
            </button>
            {busy && (
              <button type="button" className={btnSecondary} onClick={() => ctrl?.abort()}>
                Cancel
              </button>
            )}
          </div>
        </>
      )}
      <p className="mt-6 text-sm text-slate-700">
        This is lossless structural optimization: it recompresses page content streams and removes
        duplicate or unused objects. It does not shrink images, so scanned or photo-heavy PDFs may
        not get smaller.
      </p>
    </div>
  )
}
