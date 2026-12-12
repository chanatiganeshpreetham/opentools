import { useState } from 'react'
import { baseName } from '../lib/download'
import { addWatermark, DEFAULT_WATERMARK } from '../lib/pdf/watermark'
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

export default function WatermarkPdf() {
  const pdf = useSinglePdf()
  const job = useJob()
  const [text, setText] = useState(DEFAULT_WATERMARK.text)
  const [angle, setAngle] = useState<0 | 45 | -45>(45)
  const [opacity, setOpacity] = useState(String(DEFAULT_WATERMARK.opacity))
  const [size, setSize] = useState(String(DEFAULT_WATERMARK.size))
  const [gray, setGray] = useState('0.5')
  const [spec, setSpec] = useState('')
  const [result, setResult] = useState<ToolResult | null>(null)

  const run = () =>
    job.run(async () => {
      if (!pdf.bytes || !pdf.file) return
      const r = await addWatermark(pdf.bytes, {
        text,
        angle,
        opacity: Number(opacity),
        size: Number(size),
        gray: Number(gray),
        spec,
      })
      setResult({
        filename: `${baseName(pdf.file.name)}-watermarked.pdf`,
        bytes: r.bytes,
        mime: 'application/pdf',
        summary: `Stamped ${r.marked} page(s).${r.tooWide.length ? ` On page ${r.tooWide.join(', ')} the text is wider than the page, so part of it is cut off; use a smaller size.` : ''} The stamp is real text added on top of the page, not a barrier: anyone can remove it with a PDF editor.`,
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

  const num = (id: string, label: string, v: string, set: (s: string) => void, w = 'w-28') => (
    <div>
      <label htmlFor={id} className="block font-medium">
        {label}
      </label>
      <input
        id={id}
        className={`${inputCls} mt-1 ${w}`}
        value={v}
        inputMode="decimal"
        onChange={(e) => set(e.target.value)}
      />
    </div>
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
          <div className="mt-4">
            <label htmlFor="wm-text" className="block font-medium">
              Text to stamp
            </label>
            <input
              id="wm-text"
              className={`${inputCls} mt-1 w-full max-w-sm`}
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={60}
              aria-describedby="wm-help"
            />
            <p id="wm-help" className="mt-1 text-sm text-slate-700">
              Letters, digits and punctuation of the standard Western European set (Helvetica,
              WinAnsi). Other scripts such as Chinese, Arabic or Cyrillic cannot be drawn with the
              built-in font and are refused.
            </p>
          </div>
          <div className="mt-4 flex flex-wrap items-end gap-4">
            <div>
              <label htmlFor="wm-angle" className="block font-medium">
                Direction
              </label>
              <select
                id="wm-angle"
                className={`${inputCls} mt-1`}
                value={angle}
                onChange={(e) => setAngle(Number(e.target.value) as 0 | 45 | -45)}
              >
                <option value={45}>Diagonal, rising</option>
                <option value={-45}>Diagonal, falling</option>
                <option value={0}>Horizontal</option>
              </select>
            </div>
            {num('wm-opacity', 'Opacity (5-100 %)', opacity, setOpacity)}
            {num('wm-size', 'Size (points)', size, setSize)}
            {num('wm-gray', 'Shade (0 black, 1 white)', gray, setGray, 'w-36')}
          </div>
          <div className="mt-4">
            <label htmlFor="wm-pages" className="block font-medium">
              Pages (leave empty for all)
            </label>
            <input
              id="wm-pages"
              className={`${inputCls} mt-1 w-full max-w-sm`}
              value={spec}
              onChange={(e) => setSpec(e.target.value)}
              placeholder="e.g. 1-3, 5"
            />
          </div>
          {job.busy && <Status>Working…</Status>}
          <button
            type="button"
            className={`${btnPrimary} mt-4`}
            disabled={job.busy || text.trim() === ''}
            onClick={run}
          >
            Add watermark
          </button>
        </>
      )}
    </div>
  )
}
