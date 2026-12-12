import { useState } from 'react'
import { baseName } from '../lib/download'
import { parsePageSpec } from '../lib/pdf/ranges'
import { cropPdf, type Unit } from '../lib/pdf/sizeSplit'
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

const SIDES = ['top', 'right', 'bottom', 'left'] as const

export default function CropPdf() {
  const pdf = useSinglePdf()
  const job = useJob()
  const [unit, setUnit] = useState<Unit>('mm')
  const [m, setM] = useState<Record<(typeof SIDES)[number], string>>({
    top: '10',
    right: '10',
    bottom: '10',
    left: '10',
  })
  const [spec, setSpec] = useState('')
  const [result, setResult] = useState<ToolResult | null>(null)

  const run = () =>
    job.run(async () => {
      if (!pdf.bytes || !pdf.file || !pdf.pages) return
      const num = (s: string) => (s.trim() === '' ? NaN : Number(s))
      const pages = spec.trim() ? parsePageSpec(spec, pdf.pages) : undefined
      const bytes = await cropPdf(
        pdf.bytes,
        { top: num(m.top), right: num(m.right), bottom: num(m.bottom), left: num(m.left) },
        unit,
        pages,
      )
      setResult({
        filename: `${baseName(pdf.file.name)}-cropped.pdf`,
        bytes,
        mime: 'application/pdf',
        summary: `${pages ? `${pages.length} page(s)` : 'All pages'} cropped. The visible area changed; the cut-off content is still inside the file (see the note below).`,
      })
    })

  if (result)
    return (
      <ResultPanel
        result={result}
        onReset={() => {
          setResult(null)
          pdf.reset()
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
            <legend className="font-medium">Margins to remove, as you see the page</legend>
            <div className="mt-1 flex flex-wrap items-end gap-4">
              {SIDES.map((s) => (
                <div key={s}>
                  <label htmlFor={`m-${s}`} className="block capitalize">
                    {s}
                  </label>
                  <input
                    id={`m-${s}`}
                    className={`${inputCls} mt-1 w-24`}
                    value={m[s]}
                    inputMode="decimal"
                    onChange={(e) => setM({ ...m, [s]: e.target.value })}
                  />
                </div>
              ))}
              <div>
                <label htmlFor="unit" className="block">
                  Unit
                </label>
                <select
                  id="unit"
                  className={`${inputCls} mt-1`}
                  value={unit}
                  onChange={(e) => setUnit(e.target.value as Unit)}
                >
                  <option value="mm">millimetres</option>
                  <option value="in">inches</option>
                  <option value="pt">points (1/72 inch)</option>
                </select>
              </div>
            </div>
          </fieldset>
          <div className="mt-4">
            <label htmlFor="cpages" className="block font-medium">
              Pages (leave empty for all)
            </label>
            <input
              id="cpages"
              className={`${inputCls} mt-1 w-full max-w-sm`}
              value={spec}
              onChange={(e) => setSpec(e.target.value)}
              placeholder="e.g. 1-3, 5"
            />
          </div>
          {job.busy && <Status>Working…</Status>}
          <button type="button" className={`${btnPrimary} mt-4`} disabled={job.busy} onClick={run}>
            Crop PDF
          </button>
          <p className="mt-4 text-sm text-slate-700">
            Cropping sets the visible area of each page. It does not delete what is outside it: the
            text and images are still in the file and can be recovered by someone who removes the
            crop. To hide information, do not rely on cropping.
          </p>
        </>
      )}
    </div>
  )
}
