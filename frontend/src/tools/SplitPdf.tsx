import { useState } from 'react'
import { baseName } from '../lib/download'
import { splitPdf, type SplitMode } from '../lib/pdf/ops'
import { zipFiles } from '../lib/zip'
import {
  btnPrimary,
  ErrorBox,
  FileDropzone,
  FileInfo,
  inputCls,
  ResultPanel,
  Status,
  useJob,
  useSinglePdf,
  type ToolResult,
} from './shared'

const MODES = [
  ['ranges', 'One PDF per range (1-3,5 gives two files)'],
  ['selected', 'One PDF with the listed pages'],
  ['each', 'Every page as its own PDF'],
] as const

export default function SplitPdf() {
  const pdf = useSinglePdf()
  const job = useJob()
  const [mode, setMode] = useState<SplitMode>('ranges')
  const [spec, setSpec] = useState('')
  const [result, setResult] = useState<ToolResult | null>(null)

  const run = () =>
    job.run(async () => {
      if (!pdf.bytes || !pdf.file) return
      const parts = await splitPdf(pdf.bytes, mode, spec)
      const base = baseName(pdf.file.name)
      const first = parts[0]
      if (parts.length === 1 && first) {
        setResult({
          filename: `${base}-${first.name}`,
          bytes: first.bytes,
          mime: 'application/pdf',
          summary: '1 PDF created.',
        })
      } else {
        setResult({
          filename: `${base}-split.zip`,
          bytes: zipFiles(parts.map((p) => ({ name: `${base}-${p.name}`, bytes: p.bytes }))),
          mime: 'application/zip',
          summary: `${parts.length} PDFs created, packed in one ZIP file.`,
        })
      }
    })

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

  return (
    <div>
      <FileDropzone
        accept="application/pdf,.pdf"
        label="Choose a PDF or drop it here"
        onFiles={pdf.load}
        disabled={job.busy || pdf.loading}
      />
      <ErrorBox message={pdf.error ?? job.error} />
      {pdf.file && (
        <>
          <FileInfo name={pdf.file.name} pages={pdf.pages} size={pdf.file.size} />
          <fieldset className="mt-4">
            <legend className="font-medium">How to split</legend>
            {MODES.map(([v, label]) => (
              <label key={v} className="mt-1 flex items-center gap-2">
                <input
                  type="radio"
                  name="mode"
                  value={v}
                  checked={mode === v}
                  onChange={() => setMode(v)}
                />
                {label}
              </label>
            ))}
          </fieldset>
          {mode !== 'each' && (
            <div className="mt-4">
              <label htmlFor="spec" className="block font-medium">
                Pages
              </label>
              <input
                id="spec"
                className={`${inputCls} mt-1 w-full max-w-sm`}
                value={spec}
                onChange={(e) => setSpec(e.target.value)}
                placeholder="e.g. 1-3, 5, 8-"
                aria-describedby="spec-help"
              />
              <p id="spec-help" className="mt-1 text-sm text-slate-700">
                Page numbers start at 1. “8-” means page 8 to the end.
              </p>
            </div>
          )}
          {job.busy && <Status>Working…</Status>}
          <button
            type="button"
            className={`${btnPrimary} mt-4`}
            disabled={job.busy || (mode !== 'each' && !spec.trim())}
            onClick={run}
          >
            Split PDF
          </button>
        </>
      )}
    </div>
  )
}
