import { useState } from 'react'
import { baseName } from '../lib/download'
import {
  addPageNumbers,
  DEFAULT_PAGE_NUMBER_OPTIONS,
  labelFor,
  type Horizontal,
  type NumberFormat,
  type Vertical,
} from '../lib/pdf/pageNumbers'
import { Select } from './dev/parts'
import {
  btnPrimary,
  btnSecondary,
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

export default function AddPageNumbers() {
  const pdf = useSinglePdf()
  const job = useJob()
  const [format, setFormat] = useState<NumberFormat>('n')
  const [vertical, setVertical] = useState<Vertical>('bottom')
  const [horizontal, setHorizontal] = useState<Horizontal>('center')
  const [startAt, setStartAt] = useState('1')
  const [spec, setSpec] = useState('')
  const [size, setSize] = useState('10')
  const [result, setResult] = useState<ToolResult | null>(null)

  const reset = () => {
    setResult(null)
    pdf.reset()
    setSpec('')
  }

  const run = () =>
    job.run(async () => {
      if (!pdf.bytes || !pdf.file) return
      const r = await addPageNumbers(pdf.bytes, {
        ...DEFAULT_PAGE_NUMBER_OPTIONS,
        format,
        vertical,
        horizontal,
        spec,
        startAt: /^\d+$/.test(startAt.trim()) ? Number(startAt) : Number.NaN,
        size: Number(size),
      })
      setResult({
        filename: `${baseName(pdf.file.name)}-numbered.pdf`,
        bytes: r.bytes,
        mime: 'application/pdf',
        summary: `${r.numbered} page${r.numbered === 1 ? '' : 's'} numbered (${labelFor(format, r.first, r.last)} to ${labelFor(format, r.last, r.last)}).`,
      })
    })

  if (result) return <ResultPanel result={result} onReset={reset} />

  return (
    <div>
      <FileDropzone
        accept="application/pdf,.pdf"
        label="Choose a PDF or drop it here"
        hint="Processed in your browser. Nothing is uploaded."
        onFiles={pdf.load}
        disabled={job.busy || pdf.loading}
      />
      <ErrorBox message={pdf.error ?? job.error} />
      {pdf.file && (
        <div className="space-y-4">
          <FileInfo name={pdf.file.name} pages={pdf.pages} size={pdf.file.size} />
          <div className="flex flex-wrap items-end gap-6">
            <Select
              label="Format"
              value={format}
              onChange={setFormat}
              options={[
                ['n', '1'],
                ['page-n', 'Page 1'],
                ['n-of-total', '1 of 10'],
                ['page-n-of-total', 'Page 1 of 10'],
              ]}
            />
            <Select
              label="Vertical position"
              value={vertical}
              onChange={setVertical}
              options={[
                ['bottom', 'Bottom'],
                ['top', 'Top'],
              ]}
            />
            <Select
              label="Horizontal position"
              value={horizontal}
              onChange={setHorizontal}
              options={[
                ['left', 'Left'],
                ['center', 'Center'],
                ['right', 'Right'],
              ]}
            />
          </div>
          <div className="flex flex-wrap items-end gap-6">
            <div>
              <label htmlFor="start" className="block font-medium">
                First number
              </label>
              <input
                id="start"
                inputMode="numeric"
                className={`${inputCls} mt-1 w-28`}
                value={startAt}
                onChange={(e) => setStartAt(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="size" className="block font-medium">
                Font size (points)
              </label>
              <input
                id="size"
                inputMode="numeric"
                className={`${inputCls} mt-1 w-28`}
                value={size}
                onChange={(e) => setSize(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="spec" className="block font-medium">
                Pages to number (empty for all)
              </label>
              <input
                id="spec"
                className={`${inputCls} mt-1`}
                value={spec}
                onChange={(e) => setSpec(e.target.value)}
                placeholder="e.g. 2- to skip a cover"
              />
            </div>
          </div>
          <div className="flex gap-3">
            <button
              type="button"
              className={btnPrimary}
              onClick={() => void run()}
              disabled={job.busy}
            >
              Add page numbers
            </button>
            <button type="button" className={btnSecondary} onClick={reset}>
              Choose another file
            </button>
          </div>
          {job.busy && <Status>Working...</Status>}
        </div>
      )}
      <p className="mt-4 text-sm text-slate-700">
        Numbers are drawn in black Helvetica, 36 points from the edge, and appear upright on rotated
        pages. They are added on top of the page and can cover existing content near the edge. The
        "of" total is the last number shown, so it counts only the pages you number.
        Password-protected PDFs are not supported; use Unlock PDF first.
      </p>
    </div>
  )
}
