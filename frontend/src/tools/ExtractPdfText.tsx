import { useRef, useState } from 'react'
import { baseName } from '../lib/download'
import type { ExtractResult } from '../lib/pdf/extractText'
import { Check, Output, Valid, Warnings } from './dev/parts'
import {
  btnPrimary,
  btnSecondary,
  ErrorBox,
  FileDropzone,
  FileInfo,
  inputCls,
  messageOf,
  Status,
  useSinglePdf,
} from './shared'

export default function ExtractPdfText() {
  const pdf = useSinglePdf()
  const [spec, setSpec] = useState('')
  const [markers, setMarkers] = useState(true)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ExtractResult | null>(null)
  const abort = useRef<AbortController | null>(null)

  const reset = () => {
    abort.current?.abort()
    pdf.reset()
    setResult(null)
    setError(null)
    setSpec('')
    setProgress(null)
    setBusy(false)
  }

  const run = async () => {
    if (!pdf.bytes) return
    setError(null)
    setResult(null)
    setBusy(true)
    abort.current = new AbortController()
    try {
      const { extractPdfText } = await import('../lib/pdf/extractTextBrowser')
      setResult(
        await extractPdfText(pdf.bytes, {
          spec,
          markers,
          signal: abort.current.signal,
          onProgress: (done, total) => setProgress({ done, total }),
        }),
      )
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  return (
    <div>
      {!pdf.file && (
        <FileDropzone
          accept="application/pdf,.pdf"
          label="Choose a PDF or drop it here"
          hint="Processed in your browser. Nothing is uploaded."
          onFiles={pdf.load}
          disabled={busy || pdf.loading}
        />
      )}
      <ErrorBox message={pdf.error ?? error} />
      {pdf.file && (
        <div className="space-y-4">
          <FileInfo name={pdf.file.name} pages={pdf.pages} size={pdf.file.size} />
          <div>
            <label htmlFor="spec" className="block font-medium">
              Pages (leave empty for all pages)
            </label>
            <input
              id="spec"
              className={`${inputCls} mt-1`}
              value={spec}
              onChange={(e) => setSpec(e.target.value)}
              placeholder="e.g. 1-3, 5"
            />
          </div>
          <Check
            label="Add a “--- Page N ---” line before each page"
            checked={markers}
            onChange={setMarkers}
          />
          <div className="flex gap-3">
            <button type="button" className={btnPrimary} onClick={() => void run()} disabled={busy}>
              Extract text
            </button>
            <button type="button" className={btnSecondary} onClick={reset}>
              Choose another file
            </button>
          </div>
        </div>
      )}
      {busy && (
        <Status>
          Reading pages{progress ? ` (${progress.done} of ${progress.total})` : '...'}
        </Status>
      )}
      {result && pdf.file && (
        <div className="mt-4">
          <Warnings list={result.warnings} />
          {result.status === 'ok' && (
            <>
              <Valid>
                Extracted {result.text.length.toLocaleString('en-US')} characters from{' '}
                {result.pages.length} page{result.pages.length === 1 ? '' : 's'}.
              </Valid>
              <Output
                label="Extracted text"
                value={result.text}
                filename={`${baseName(pdf.file.name)}.txt`}
                mime="text/plain;charset=utf-8"
              />
            </>
          )}
        </div>
      )}
      <p className="mt-4 text-sm text-slate-700">
        Only text that is stored in the PDF can be extracted. Scanned pages are pictures, so they
        give nothing (there is no OCR). Text comes out in the order the PDF stores it, which is not
        always the reading order, especially for columns, tables and forms. Hyphenated line ends and
        columns are not repaired. Password-protected PDFs are not supported; use Unlock PDF first.
      </p>
    </div>
  )
}
