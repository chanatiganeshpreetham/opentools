import { useState } from 'react'
import { baseName } from '../lib/download'
import { formatBytes, LIMITS } from '../lib/pdf/limits'
import { getPageCount, mergePdfs } from '../lib/pdf/ops'
import FileList, { move } from './FileList'
import {
  btnPrimary,
  ErrorBox,
  FileDropzone,
  messageOf,
  ResultPanel,
  Status,
  useJob,
  type ToolResult,
} from './shared'

interface Item {
  id: string
  name: string
  size: number
  pages: number
  bytes: Uint8Array
}

export default function MergePdf() {
  const [items, setItems] = useState<Item[]>([])
  const [skipped, setSkipped] = useState<string | null>(null)
  const [result, setResult] = useState<ToolResult | null>(null)
  const job = useJob()

  const add = async (files: File[]) => {
    setResult(null)
    setSkipped(null)
    const problems: string[] = []
    const added: Item[] = []
    let total = items.reduce((n, i) => n + i.size, 0)
    for (const f of files) {
      if (items.length + added.length >= LIMITS.maxFiles) {
        problems.push(`Stopped at ${LIMITS.maxFiles} files.`)
        break
      }
      if (f.size > LIMITS.maxFileBytes || total + f.size > LIMITS.maxTotalBytes) {
        problems.push(`"${f.name}" is too large for the browser (${formatBytes(f.size)}).`)
        continue
      }
      try {
        const bytes = new Uint8Array(await f.arrayBuffer())
        const pages = await getPageCount(bytes)
        total += f.size
        added.push({ id: crypto.randomUUID(), name: f.name, size: f.size, pages, bytes })
      } catch (e) {
        problems.push(`"${f.name}": ${messageOf(e)}`)
      }
    }
    setItems((cur) => [...cur, ...added])
    if (problems.length) setSkipped(problems.join(' '))
  }

  const merge = () =>
    job.run(async () => {
      const bytes = await mergePdfs(items.map((i) => i.bytes))
      const pages = items.reduce((n, i) => n + i.pages, 0)
      setResult({
        filename: `${baseName(items[0]?.name ?? 'merged')}-merged.pdf`,
        bytes,
        mime: 'application/pdf',
        summary: `${items.length} files merged into ${pages} pages.`,
      })
    })

  if (result)
    return (
      <ResultPanel
        result={result}
        onReset={() => {
          setResult(null)
          setItems([])
        }}
      />
    )

  return (
    <div>
      <FileDropzone
        accept="application/pdf,.pdf"
        multiple
        label="Choose PDF files or drop them here"
        hint="Add two or more. You can reorder them below."
        onFiles={add}
        disabled={job.busy}
      />
      <ErrorBox message={skipped ?? job.error} />
      <FileList
        items={items.map((i) => ({
          id: i.id,
          name: i.name,
          detail: `${i.pages} page${i.pages === 1 ? '' : 's'}, ${formatBytes(i.size)}`,
        }))}
        onMove={(f, t) => setItems((c) => move(c, f, t))}
        onRemove={(i) => setItems((c) => c.filter((_, k) => k !== i))}
        disabled={job.busy}
      />
      {job.busy && <Status>Working…</Status>}
      <button
        type="button"
        className={`${btnPrimary} mt-4`}
        disabled={items.length < 2 || job.busy}
        onClick={merge}
      >
        Merge {items.length > 1 ? `${items.length} PDFs` : 'PDFs'}
      </button>
      {items.length === 1 && (
        <p className="mt-2 text-sm text-slate-700">Add at least one more PDF.</p>
      )}
    </div>
  )
}
