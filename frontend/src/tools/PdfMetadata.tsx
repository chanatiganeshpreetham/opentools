import { useEffect, useState } from 'react'
import { baseName } from '../lib/download'
import {
  EDITABLE_FIELDS,
  editMetadata,
  readMetadata,
  stripMetadata,
  type EditableField,
  type PdfMetadata as Meta,
} from '../lib/pdf/metadata'
import { Check } from './dev/parts'
import {
  btnPrimary,
  btnSecondary,
  ErrorBox,
  FileDropzone,
  FileInfo,
  inputCls,
  ResultPanel,
  useJob,
  useSinglePdf,
  type ToolResult,
} from './shared'

export default function PdfMetadata() {
  const pdf = useSinglePdf()
  const job = useJob()
  const [loaded, setLoaded] = useState<{ bytes: Uint8Array; meta: Meta } | null>(null)
  const [edits, setEdits] = useState<Partial<Record<EditableField, string>>>({})
  const meta = loaded && loaded.bytes === pdf.bytes ? loaded.meta : null
  const vals = meta ? { ...meta.fields, ...edits } : null
  const [removeXmp, setRemoveXmp] = useState(true)
  const [result, setResult] = useState<ToolResult | null>(null)

  useEffect(() => {
    let live = true
    const bytes = pdf.bytes
    if (!bytes) return
    void readMetadata(bytes).then((m) => {
      if (!live) return
      setEdits({})
      setLoaded({ bytes, meta: m })
    })
    return () => {
      live = false
    }
  }, [pdf.bytes])

  const reset = () => {
    setResult(null)
    setLoaded(null)
    setEdits({})
    pdf.reset()
  }
  const finish = (bytes: Uint8Array, suffix: string, summary: string) =>
    setResult({
      filename: `${baseName(pdf.file?.name ?? 'document')}-${suffix}.pdf`,
      bytes,
      mime: 'application/pdf',
      summary,
    })

  const save = () =>
    job.run(async () => {
      if (!pdf.bytes || !meta || !vals) return
      const changes: Partial<Record<EditableField, string>> = {}
      for (const k of EDITABLE_FIELDS) if (vals[k] !== meta.fields[k]) changes[k] = vals[k]
      const n = Object.keys(changes).length
      finish(
        await editMetadata(pdf.bytes, changes, { removeXmp: removeXmp && meta.hasXmp }),
        'edited',
        `${n} field${n === 1 ? '' : 's'} changed${removeXmp && meta.hasXmp ? '; XMP packet removed' : ''}.`,
      )
    })
  const strip = () =>
    job.run(async () => {
      if (!pdf.bytes) return
      const r = await stripMetadata(pdf.bytes)
      finish(
        r.bytes,
        'clean',
        r.removed.length
          ? `Removed: ${r.removed.join('; ')}.`
          : 'The file had no metadata to remove.',
      )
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
      {pdf.file && meta && vals && (
        <div className="mt-4 space-y-4">
          <FileInfo name={pdf.file.name} pages={pdf.pages} size={pdf.file.size} />
          <section aria-label="What the file contains">
            <h2 className="text-lg font-semibold">Found in this file</h2>
            <ul className="list-disc pl-5">
              <li>Document information: {meta.hasInfo ? 'yes' : 'none'}</li>
              <li>XMP metadata packet: {meta.hasXmp ? `yes (${meta.xmpBytes} bytes)` : 'none'}</li>
              <li>
                Created: {meta.creationDate || 'not set'}; modified: {meta.modDate || 'not set'}
              </li>
              {meta.custom.map((c) => (
                <li key={c.key}>
                  Custom field {c.key}: {c.value}
                </li>
              ))}
              {meta.hasPieceInfo && <li>Application-private data (PieceInfo): yes</li>}
              {meta.pagesWithExtra.length > 0 && (
                <li>Page-level metadata on pages: {meta.pagesWithExtra.join(', ')}</li>
              )}
            </ul>
          </section>
          <section aria-label="Edit fields" className="space-y-2">
            <h2 className="text-lg font-semibold">Edit fields</h2>
            {EDITABLE_FIELDS.map((k) => (
              <div key={k}>
                <label htmlFor={`f-${k}`} className="block font-medium">
                  {k}
                </label>
                <input
                  id={`f-${k}`}
                  className={`${inputCls} mt-1 w-full`}
                  value={vals[k]}
                  onChange={(e) => setEdits({ ...edits, [k]: e.target.value })}
                />
              </div>
            ))}
            {meta.hasXmp && (
              <Check
                label="Also remove the XMP packet (viewers may prefer it over the fields above)"
                checked={removeXmp}
                onChange={setRemoveXmp}
              />
            )}
            <button
              type="button"
              className={btnPrimary}
              disabled={job.busy}
              onClick={() => void save()}
            >
              Save changes
            </button>
          </section>
          <section aria-label="Remove all metadata">
            <h2 className="text-lg font-semibold">Remove all metadata</h2>
            <p>
              Removes the whole document information dictionary (including dates and custom fields),
              the XMP packet, application-private data and page-level metadata. It does not touch
              page content, so text inside the pages (including any name printed on them) stays.
            </p>
            <button
              type="button"
              className={`${btnSecondary} mt-2`}
              disabled={job.busy}
              onClick={() => void strip()}
            >
              Remove all metadata
            </button>
          </section>
        </div>
      )}
    </div>
  )
}
