import { useEffect, useRef, useState } from 'react'
import { imagesToPdf, type PageSizeOption } from '../lib/pdf/images'
import { prepareImage } from '../lib/pdf/imagePrep'
import { formatBytes, LIMITS } from '../lib/pdf/limits'
import FileList, { move } from './FileList'
import {
  btnPrimary,
  ErrorBox,
  FileDropzone,
  inputCls,
  ResultPanel,
  Status,
  useJob,
  type ToolResult,
} from './shared'

interface Item {
  id: string
  file: File
  thumb: string
}

export default function ImagesToPdf() {
  const [items, setItems] = useState<Item[]>([])
  const [size, setSize] = useState<PageSizeOption>('a4')
  const [skipped, setSkipped] = useState<string | null>(null)
  const [result, setResult] = useState<ToolResult | null>(null)
  const job = useJob()
  const live = useRef<Item[]>([])
  useEffect(() => {
    live.current = items
  }, [items])

  // Revoke any remaining thumbnail URLs when the tool unmounts.
  useEffect(() => () => live.current.forEach((i) => URL.revokeObjectURL(i.thumb)), [])

  const add = (files: File[]) => {
    setSkipped(null)
    const problems: string[] = []
    const ok: Item[] = []
    for (const f of files) {
      if (items.length + ok.length >= LIMITS.maxFiles) {
        problems.push(`Stopped at ${LIMITS.maxFiles} images.`)
        break
      }
      if (!/^image\/(jpeg|png|webp)$/.test(f.type) && !/\.(jpe?g|png|webp)$/i.test(f.name)) {
        problems.push(`"${f.name}" is not JPEG, PNG or WebP.`)
        continue
      }
      if (f.size > LIMITS.maxFileBytes) {
        problems.push(`"${f.name}" is too large (${formatBytes(f.size)}).`)
        continue
      }
      ok.push({ id: crypto.randomUUID(), file: f, thumb: URL.createObjectURL(f) })
    }
    setItems((c) => [...c, ...ok])
    if (problems.length) setSkipped(problems.join(' '))
  }

  const remove = (i: number) =>
    setItems((c) => {
      const gone = c[i]
      if (gone) URL.revokeObjectURL(gone.thumb)
      return c.filter((_, k) => k !== i)
    })

  const build = () =>
    job.run(async () => {
      const prepared: Uint8Array[] = []
      for (const it of items) prepared.push(await prepareImage(it.file))
      const bytes = await imagesToPdf(prepared, size)
      const n = items.length
      setResult({
        filename: 'images.pdf',
        bytes,
        mime: 'application/pdf',
        summary: `${n} image${n === 1 ? '' : 's'} placed on ${n} page${n === 1 ? '' : 's'}.`,
      })
    })

  if (result)
    return (
      <ResultPanel
        result={result}
        onReset={() => {
          setResult(null)
          items.forEach((i) => URL.revokeObjectURL(i.thumb))
          setItems([])
        }}
      />
    )

  return (
    <div>
      <FileDropzone
        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
        multiple
        label="Choose images or drop them here"
        hint="JPEG, PNG or WebP. Each image becomes one page."
        onFiles={add}
        disabled={job.busy}
      />
      <ErrorBox message={skipped ?? job.error} />
      <FileList
        items={items.map((i) => ({
          id: i.id,
          name: i.file.name,
          detail: formatBytes(i.file.size),
          thumb: i.thumb,
        }))}
        onMove={(f, t) => setItems((c) => move(c, f, t))}
        onRemove={remove}
        disabled={job.busy}
      />
      {items.length > 0 && (
        <div className="mt-4">
          <label htmlFor="size" className="block font-medium">
            Page size
          </label>
          <select
            id="size"
            className={`${inputCls} mt-1`}
            value={size}
            onChange={(e) => setSize(e.target.value as PageSizeOption)}
          >
            <option value="a4">A4 with margins (landscape for wide images)</option>
            <option value="letter">US Letter with margins</option>
            <option value="match">Match each image (no margins)</option>
          </select>
          <p className="mt-2 text-sm text-slate-700">
            PNG and upright JPEG files are embedded without re-encoding. WebP images and JPEG photos
            with a rotation flag are converted first (WebP to PNG, rotated JPEG to JPEG at high
            quality).
          </p>
        </div>
      )}
      {job.busy && <Status>Working…</Status>}
      <button
        type="button"
        className={`${btnPrimary} mt-4`}
        disabled={items.length === 0 || job.busy}
        onClick={build}
      >
        Create PDF
      </button>
    </div>
  )
}
