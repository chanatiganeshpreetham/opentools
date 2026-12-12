import { useState } from 'react'
import { baseName } from '../lib/download'
import { splitPdf, type SplitMode } from '../lib/pdf/ops'
import { splitBySize } from '../lib/pdf/sizeSplit'
import { formatBytes } from '../lib/pdf/limits'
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
  ['size', 'Parts no larger than a size (for example for an email limit)'],
] as const

export default function SplitPdf() {
  const pdf = useSinglePdf()
  const job = useJob()
  const [mode, setMode] = useState<SplitMode | 'size'>('ranges')
  const [mb, setMb] = useState('10')
  const [spec, setSpec] = useState('')
  const [result, setResult] = useState<ToolResult | null>(null)

  const run = () =>
    job.run(async () => {
      if (!pdf.bytes || !pdf.file) return
      let parts
      let extra = ''
      if (mode === 'size') {
        const r = await splitBySize(pdf.bytes, Number(mb) * 1024 * 1024)
        parts = r.parts
        if (r.oversize.length)
          extra = ` Page ${r.oversize.join(', ')} alone is larger than the limit, so it is in its own part and that part is over the limit.`
        extra += ` Largest part: ${formatBytes(Math.max(...parts.map((p) => p.bytes.length)))}. Parts can add up to more than the original because shared fonts and images are copied into each part.`
      } else parts = await splitPdf(pdf.bytes, mode, spec)
      const base = baseName(pdf.file.name)
      const first = parts[0]
      if (parts.length === 1 && first) {
        setResult({
          filename: `${base}-${first.name}`,
          bytes: first.bytes,
          mime: 'application/pdf',
          summary: `1 PDF created.${extra}`,
        })
      } else {
        setResult({
          filename: `${base}-split.zip`,
          bytes: zipFiles(parts.map((p) => ({ name: `${base}-${p.name}`, bytes: p.bytes }))),
          mime: 'application/zip',
          summary: `${parts.length} PDFs created, packed in one ZIP file.${extra}`,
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
          {mode === 'size' && (
            <div className="mt-4">
              <label htmlFor="mb" className="block font-medium">
                Largest part (MB)
              </label>
              <input
                id="mb"
                className={`${inputCls} mt-1 w-32`}
                value={mb}
                onChange={(e) => setMb(e.target.value)}
                inputMode="decimal"
              />
            </div>
          )}
          {mode !== 'each' && mode !== 'size' && (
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
            disabled={job.busy || (mode !== 'each' && mode !== 'size' && !spec.trim())}
            onClick={run}
          >
            Split PDF
          </button>
        </>
      )}
    </div>
  )
}
