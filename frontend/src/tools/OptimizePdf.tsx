import { useState } from 'react'
import { api, ApiError } from '../api/client'
import { baseName } from '../lib/download'
import { formatBytes } from '../lib/pdf/limits'
import ServerBanner from '../components/ServerBanner'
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
          ? `Before: ${formatBytes(r.originalSize)}. After: ${formatBytes(r.optimizedSize)} (${pct}% smaller). Image quality was not changed.`
          : `This PDF could not be made smaller without lowering image quality, so the file is unchanged (${formatBytes(r.originalSize)}).`,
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
      <ServerBanner
        id="optimize-server-h"
        heading="Your PDF is uploaded"
        details={
          <p>
            The file is processed on the OpenTools server in an isolated process and deleted right
            afterwards (always within 30 minutes). It is not sent to any other service. Nothing is
            uploaded until you press the button. Browser tools on this site never upload files.
          </p>
        }
      >
        It is sent to our server over an encrypted connection and deleted as soon as you download
        the result.
      </ServerBanner>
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
          {busy && <Status>Uploading and compressing…</Status>}
          <div className="mt-4 flex gap-3">
            <button type="button" className={btnPrimary} disabled={busy} onClick={run}>
              Upload and compress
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
        How it works: this removes wasteful structure inside the PDF and never touches image
        quality. PDFs saved from Word or other apps often shrink; scans and photo-heavy files may
        barely change. We show the size before and after.
      </p>
    </div>
  )
}
