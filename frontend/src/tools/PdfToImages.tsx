import { useRef, useState } from 'react'
import { baseName } from '../lib/download'
import { PdfError } from '../lib/pdf/errors'
import { zipFiles } from '../lib/zip'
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
  useSinglePdf,
  type ToolResult,
} from './shared'

export default function PdfToImages() {
  const pdf = useSinglePdf()
  const [dpi, setDpi] = useState(150)
  const [format, setFormat] = useState<'png' | 'jpeg'>('png')
  const [spec, setSpec] = useState('')
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ToolResult | null>(null)
  const abort = useRef<AbortController | null>(null)

  const run = async () => {
    if (!pdf.bytes || !pdf.file) return
    setError(null)
    abort.current = new AbortController()
    setProgress({ done: 0, total: 0 })
    try {
      // pdf.js is loaded only when this tool is used.
      const { renderPdfToImages } = await import('../lib/pdf/render')
      const images = await renderPdfToImages(pdf.bytes, {
        dpi,
        format,
        spec,
        signal: abort.current.signal,
        onProgress: (done, total) => setProgress({ done, total }),
      })
      const base = baseName(pdf.file.name)
      const first = images[0]
      if (images.length === 1 && first) {
        setResult({
          filename: `${base}-${first.name}`,
          bytes: first.bytes,
          mime: format === 'png' ? 'image/png' : 'image/jpeg',
          summary: `1 image, ${first.width}×${first.height} px.`,
        })
      } else {
        setResult({
          filename: `${base}-images.zip`,
          bytes: zipFiles(images.map((i) => ({ name: `${base}-${i.name}`, bytes: i.bytes }))),
          mime: 'application/zip',
          summary: `${images.length} images, packed in one ZIP file.`,
        })
      }
    } catch (e) {
      if (!(e instanceof PdfError && e.code === 'cancelled')) setError(messageOf(e))
    } finally {
      setProgress(null)
      abort.current = null
    }
  }

  if (result)
    return (
      <ResultPanel
        result={result}
        onReset={() => {
          setResult(null)
          pdf.reset()
          setSpec('')
        }}
      />
    )

  const busy = progress !== null
  return (
    <div>
      <FileDropzone
        accept="application/pdf,.pdf"
        label="Choose a PDF or drop it here"
        onFiles={pdf.load}
        disabled={busy || pdf.loading}
      />
      <ErrorBox message={pdf.error ?? error} />
      {pdf.file && (
        <>
          <FileInfo name={pdf.file.name} pages={pdf.pages} size={pdf.file.size} />
          <div className="mt-4 flex flex-wrap gap-6">
            <div>
              <label htmlFor="fmt" className="block font-medium">
                Format
              </label>
              <select
                id="fmt"
                className={`${inputCls} mt-1`}
                value={format}
                onChange={(e) => setFormat(e.target.value as 'png' | 'jpeg')}
              >
                <option value="png">PNG (lossless)</option>
                <option value="jpeg">JPEG (smaller, lossy)</option>
              </select>
            </div>
            <div>
              <label htmlFor="dpi" className="block font-medium">
                Resolution
              </label>
              <select
                id="dpi"
                className={`${inputCls} mt-1`}
                value={dpi}
                onChange={(e) => setDpi(Number(e.target.value))}
              >
                <option value={72}>72 DPI (screen)</option>
                <option value={150}>150 DPI</option>
                <option value={200}>200 DPI</option>
                <option value={300}>300 DPI (print)</option>
              </select>
            </div>
          </div>
          <div className="mt-4">
            <label htmlFor="spec" className="block font-medium">
              Pages (leave empty for all)
            </label>
            <input
              id="spec"
              className={`${inputCls} mt-1 w-full max-w-sm`}
              value={spec}
              onChange={(e) => setSpec(e.target.value)}
              placeholder="e.g. 1-3, 5"
            />
          </div>
          {busy && (
            <Status>
              Rendering page {progress.done} of {progress.total || pdf.pages}…
            </Status>
          )}
          <div className="mt-4 flex gap-3">
            <button type="button" className={btnPrimary} disabled={busy} onClick={run}>
              Convert to images
            </button>
            {busy && (
              <button type="button" className={btnSecondary} onClick={() => abort.current?.abort()}>
                Cancel
              </button>
            )}
          </div>
        </>
      )}
    </div>
  )
}
