import { useState } from 'react'
import { baseName } from '../lib/download'
import { deletePages, reorderPdf, rotatePdf, type Rotation } from '../lib/pdf/ops'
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

type Kind = 'rotate' | 'reorder' | 'delete'

function PageEditTool({ kind }: { kind: Kind }) {
  const pdf = useSinglePdf()
  const job = useJob()
  const [spec, setSpec] = useState('')
  const [angle, setAngle] = useState<Rotation>(90)
  const [result, setResult] = useState<ToolResult | null>(null)

  const run = () =>
    job.run(async () => {
      if (!pdf.bytes || !pdf.file) return
      const base = baseName(pdf.file.name)
      let bytes: Uint8Array
      let summary: string
      let suffix: string
      if (kind === 'rotate') {
        bytes = await rotatePdf(pdf.bytes, angle, spec)
        summary = `${spec.trim() ? 'Selected pages' : 'All pages'} rotated ${angle}° clockwise.`
        suffix = 'rotated'
      } else if (kind === 'reorder') {
        bytes = await reorderPdf(pdf.bytes, spec)
        summary = `Pages reordered (${pdf.pages} pages).`
        suffix = 'reordered'
      } else {
        bytes = await deletePages(pdf.bytes, spec)
        summary = 'Selected pages deleted.'
        suffix = 'edited'
      }
      setResult({ filename: `${base}-${suffix}.pdf`, bytes, mime: 'application/pdf', summary })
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

  const needsSpec = kind !== 'rotate'
  const label =
    kind === 'rotate'
      ? 'Pages to rotate (leave empty for all pages)'
      : kind === 'reorder'
        ? 'New page order'
        : 'Pages to delete'
  const placeholder = kind === 'reorder' ? 'e.g. 3,1,2 or 2-4,1' : 'e.g. 1-3, 5'
  const reverse = () =>
    setSpec(Array.from({ length: pdf.pages }, (_, i) => pdf.pages - i).join(','))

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
          {kind === 'rotate' && (
            <div className="mt-4">
              <label htmlFor="angle" className="block font-medium">
                Rotate clockwise by
              </label>
              <select
                id="angle"
                className={`${inputCls} mt-1`}
                value={angle}
                onChange={(e) => setAngle(Number(e.target.value) as Rotation)}
              >
                <option value={90}>90°</option>
                <option value={180}>180°</option>
                <option value={270}>270° (90° counter-clockwise)</option>
              </select>
            </div>
          )}
          <div className="mt-4">
            <label htmlFor="spec" className="block font-medium">
              {label}
            </label>
            <input
              id="spec"
              className={`${inputCls} mt-1 w-full max-w-sm`}
              value={spec}
              onChange={(e) => setSpec(e.target.value)}
              placeholder={placeholder}
              aria-describedby="spec-help"
            />
            <p id="spec-help" className="mt-1 text-sm text-slate-700">
              Page numbers start at 1.
              {kind === 'reorder' &&
                ` List all ${pdf.pages} pages exactly once, in the order you want.`}
            </p>
            {kind === 'reorder' && (
              <button type="button" className={`${btnSecondary} mt-2`} onClick={reverse}>
                Fill in reverse order
              </button>
            )}
          </div>
          {job.busy && <Status>Working…</Status>}
          <button
            type="button"
            className={`${btnPrimary} mt-4`}
            disabled={job.busy || (needsSpec && !spec.trim())}
            onClick={run}
          >
            {kind === 'rotate'
              ? 'Rotate PDF'
              : kind === 'reorder'
                ? 'Reorder pages'
                : 'Delete pages'}
          </button>
        </>
      )}
    </div>
  )
}

export const RotatePdf = () => <PageEditTool kind="rotate" />
export const ReorderPdf = () => <PageEditTool kind="reorder" />
export const DeletePdfPages = () => <PageEditTool kind="delete" />
