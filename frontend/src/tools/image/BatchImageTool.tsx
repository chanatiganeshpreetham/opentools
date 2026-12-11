import { useEffect, useRef, useState, type ReactNode } from 'react'
import { downloadBytes } from '../../lib/download'
import { ImageError } from '../../lib/image/errors'
import { uniqueNames } from '../../lib/image/names'
import { formatBytes, LIMITS } from '../../lib/pdf/limits'
import { zipFiles } from '../../lib/zip'
import FileList, { move } from '../FileList'
import { btnPrimary, btnSecondary, ErrorBox, FileDropzone, messageOf, Status } from '../shared'

export const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif'

export interface BatchOutput {
  bytes: Uint8Array
  filename: string
  mime: string
  note?: string
}

interface Item {
  id: string
  file: File
  thumb: string
}
interface Row {
  id: string
  name: string
  inSize: number
  out?: BatchOutput
  error?: string
}

/**
 * Shared UI for tools that transform one or many images locally: add files, set options, run, then
 * download each result or all as a ZIP. Files are processed one at a time; a failing file does not stop
 * the others.
 */
export default function BatchImageTool(props: {
  options: ReactNode
  actionLabel: string
  zipName: string
  /** Return a message to block running (invalid options), or null. */
  precheck?: () => string | null
  process: (file: File, signal: AbortSignal) => Promise<BatchOutput>
}) {
  const [items, setItems] = useState<Item[]>([])
  const [skipped, setSkipped] = useState<string | null>(null)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const abort = useRef<AbortController | null>(null)
  const live = useRef<Item[]>([])
  useEffect(() => {
    live.current = items
  }, [items])
  useEffect(() => () => live.current.forEach((i) => URL.revokeObjectURL(i.thumb)), [])

  const add = (files: File[]) => {
    setSkipped(null)
    setRows(null)
    const problems: string[] = []
    const ok: Item[] = []
    let total = items.reduce((n, i) => n + i.file.size, 0)
    for (const f of files) {
      if (items.length + ok.length >= LIMITS.maxFiles) {
        problems.push(`Stopped at ${LIMITS.maxFiles} images.`)
        break
      }
      if (f.size > LIMITS.maxFileBytes || total + f.size > LIMITS.maxTotalBytes) {
        problems.push(`"${f.name}" is too large for the browser (${formatBytes(f.size)}).`)
        continue
      }
      total += f.size
      ok.push({ id: crypto.randomUUID(), file: f, thumb: URL.createObjectURL(f) })
    }
    setItems((c) => [...c, ...ok])
    if (problems.length) setSkipped((p) => [p, ...problems].filter(Boolean).join(' '))
  }

  const reject = (files: File[]) =>
    setSkipped((p) =>
      [
        p,
        `Not an image this tool supports (JPEG, PNG, WebP, GIF): ${files.map((f) => `"${f.name}"`).join(', ')}.`,
      ]
        .filter(Boolean)
        .join(' '),
    )

  const remove = (i: number) =>
    setItems((c) => {
      const gone = c[i]
      if (gone) URL.revokeObjectURL(gone.thumb)
      return c.filter((_, k) => k !== i)
    })

  const run = async () => {
    const blocked = props.precheck?.()
    if (blocked) return setError(blocked)
    setError(null)
    const ctrl = new AbortController()
    abort.current = ctrl
    const out: Row[] = []
    setProgress({ done: 0, total: items.length })
    await new Promise((r) => setTimeout(r, 0))
    try {
      for (const [k, it] of items.entries()) {
        if (ctrl.signal.aborted) break
        try {
          const o = await props.process(it.file, ctrl.signal)
          out.push({ id: it.id, name: it.file.name, inSize: it.file.size, out: o })
        } catch (e) {
          if (e instanceof ImageError && e.code === 'cancelled') break
          out.push({ id: it.id, name: it.file.name, inSize: it.file.size, error: messageOf(e) })
        }
        setProgress({ done: k + 1, total: items.length })
      }
    } finally {
      setProgress(null)
      abort.current = null
      setRows(out)
      if (ctrl.signal.aborted) setError('Cancelled. Results for finished images are shown below.')
    }
  }

  const reset = () => {
    items.forEach((i) => URL.revokeObjectURL(i.thumb))
    setItems([])
    setRows(null)
    setError(null)
    setSkipped(null)
  }

  const busy = progress !== null

  if (rows) {
    const good = rows.filter((r) => r.out)
    const names = uniqueNames(good.map((r) => (r.out as BatchOutput).filename))
    const saveOne = (r: Row, name: string | undefined) => {
      if (r.out) downloadBytes(r.out.bytes, name ?? r.out.filename, r.out.mime)
    }
    const downloadAll = () =>
      downloadBytes(
        zipFiles(
          good.map((r, i) => ({ name: names[i] as string, bytes: (r.out as BatchOutput).bytes })),
        ),
        props.zipName,
        'application/zip',
      )
    return (
      <section aria-label="Results">
        <ErrorBox message={error} />
        <p role="status" className="mt-4 font-medium text-green-900">
          {good.length} of {rows.length} image{rows.length === 1 ? '' : 's'} processed.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[32rem] border-collapse text-left text-sm">
            <caption className="sr-only">Processing results</caption>
            <thead>
              <tr className="border-b border-slate-400">
                <th scope="col" className="py-1 pr-3">
                  File
                </th>
                <th scope="col" className="py-1 pr-3">
                  Before
                </th>
                <th scope="col" className="py-1 pr-3">
                  After
                </th>
                <th scope="col" className="py-1">
                  Download
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-slate-200 align-top">
                  <th scope="row" className="py-2 pr-3 font-medium break-all">
                    {r.name}
                  </th>
                  <td className="py-2 pr-3">{formatBytes(r.inSize)}</td>
                  {r.out ? (
                    <>
                      <td className="py-2 pr-3">
                        {formatBytes(r.out.bytes.length)}
                        {r.out.note && <span className="block text-slate-700">{r.out.note}</span>}
                      </td>
                      <td className="py-2">
                        <button
                          type="button"
                          className={btnSecondary}
                          aria-label={`Download ${names[good.indexOf(r)] ?? r.out.filename}`}
                          onClick={() => saveOne(r, names[good.indexOf(r)])}
                        >
                          Download
                        </button>
                      </td>
                    </>
                  ) : (
                    <td colSpan={2} className="py-2 text-red-900">
                      <span role="alert">{r.error}</span>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-4 flex flex-wrap gap-3">
          {good.length > 1 && (
            <button type="button" className={btnPrimary} onClick={downloadAll}>
              Download all as ZIP
            </button>
          )}
          <button type="button" className={btnSecondary} onClick={reset}>
            Process more images
          </button>
        </div>
      </section>
    )
  }

  return (
    <div>
      <FileDropzone
        accept={IMAGE_ACCEPT}
        multiple
        label="Choose images or drop them here"
        hint="JPEG, PNG, WebP or GIF. Add several to process them in one go."
        onFiles={add}
        onRejected={reject}
        disabled={busy}
      />
      <ErrorBox message={skipped ?? error} />
      <FileList
        items={items.map((i) => ({
          id: i.id,
          name: i.file.name,
          detail: formatBytes(i.file.size),
          thumb: i.thumb,
        }))}
        onMove={(f, t) => setItems((c) => move(c, f, t))}
        onRemove={remove}
        disabled={busy}
      />
      {items.length > 0 && <div className="mt-6">{props.options}</div>}
      {busy && (
        <Status>
          Processing image {Math.min(progress.done + 1, progress.total)} of {progress.total}…
        </Status>
      )}
      <div className="mt-4 flex gap-3">
        <button
          type="button"
          className={btnPrimary}
          disabled={items.length === 0 || busy}
          onClick={run}
        >
          {props.actionLabel}
        </button>
        {busy && (
          <button type="button" className={btnSecondary} onClick={() => abort.current?.abort()}>
            Cancel
          </button>
        )}
      </div>
    </div>
  )
}
