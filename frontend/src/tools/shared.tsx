import { useCallback, useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { downloadBytes } from '../lib/download'
import { DevError } from '../lib/dev/errors'
import { ImageError } from '../lib/image/errors'
import { UploadIcon } from '../components/Icons'
import NextStep from '../components/NextStep'
import { PdfError } from '../lib/pdf/errors'
import { formatBytes, LIMITS } from '../lib/pdf/limits'

export const btnPrimary =
  'min-h-11 rounded-md bg-blue-800 px-5 py-2 font-medium text-[#ffffff] hover:bg-blue-900 active:bg-blue-900 disabled:cursor-not-allowed disabled:bg-slate-400'
export const btnSecondary =
  'min-h-11 rounded-md border border-slate-500 bg-white px-4 py-1.5 text-sm font-medium hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50'
export const inputCls = 'min-h-11 rounded-md border border-slate-500 bg-white px-3 py-2'

/** True on phones and tablets, where there is no dragging files in from a desktop. */
function isTouchDevice(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches
  } catch {
    return false
  }
}

/** Primary button text from what the tool accepts: "Select PDF files", "Select images", ... */
export function pickButtonText(accept: string, multiple?: boolean): string {
  const a = accept.toLowerCase()
  if (a.includes('pdf')) return multiple ? 'Select PDF files' : 'Select PDF'
  if (a.includes('image/') && !a.includes('.csv') && !a.includes('.xlsx'))
    return multiple ? 'Select images' : 'Select image'
  return multiple ? 'Select files' : 'Select file'
}

/** "Choose a PDF or drop it here" becomes "Tap to choose a PDF" on touch screens. */
export function touchLabel(label: string): string {
  const cut = label.replace(/,?\s+or drop (it|them|one|files) here\.?$/i, '')
  return cut.replace(/^Choose\b/, 'Tap to choose')
}

export function messageOf(e: unknown): string {
  if (e instanceof PdfError || e instanceof ImageError || e instanceof DevError) return e.message
  if (e instanceof DOMException && e.name === 'AbortError') return 'Cancelled.'
  return 'Something went wrong. Please try another file.'
}

/** Keyboard-accessible file picker with drag-and-drop. The real <input type="file"> stays focusable. */
export function FileDropzone(props: {
  accept: string
  multiple?: boolean
  label: string
  hint?: string
  onFiles: (files: File[]) => void
  /** Called with files that do not match `accept`, so the tool can tell the user. */
  onRejected?: (files: File[]) => void
  disabled?: boolean
}) {
  const [over, setOver] = useState(false)
  const [touch] = useState(isTouchDevice)
  const [announce, setAnnounce] = useState('')
  const [rejectedNote, setRejectedNote] = useState('')
  const accepted = props.accept.split(',').map((a) => a.trim().toLowerCase())
  const matches = (f: File) =>
    accepted.some((a) => (a.startsWith('.') ? f.name.toLowerCase().endsWith(a) : f.type === a))
  const handle = (list: FileList | null) => {
    if (!list) return
    const all = Array.from(list)
    const ok = all.filter((f) => matches(f) || f.type === '')
    const bad = all.filter((f) => !ok.includes(f))
    setRejectedNote(
      bad.length && !props.onRejected
        ? `Not accepted: ${bad.map((f) => f.name).join(', ')}. Accepted formats: ${props.accept}.`
        : '',
    )
    if (bad.length) props.onRejected?.(bad)
    if (ok.length) {
      setAnnounce(`${ok.length} ${ok.length === 1 ? 'file' : 'files'} added.`)
      props.onFiles(ok)
    }
  }
  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setOver(false)
    if (!props.disabled) handle(e.dataTransfer.files)
  }
  return (
    <div>
      <label
        data-dropzone
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={`block rounded-lg border-2 border-dashed p-6 text-center focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-blue-700 sm:p-8 ${props.disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'} ${over ? 'border-blue-700 bg-blue-50' : 'border-slate-500 bg-white hover:bg-slate-50'}`}
      >
        <span className="mx-auto mb-2 block w-fit text-blue-700">
          <UploadIcon />
        </span>
        <span className="font-medium">{touch ? touchLabel(props.label) : props.label}</span>
        <span className="mt-1 block text-sm text-slate-700">{props.hint}</span>
        <span
          aria-hidden="true"
          className="mt-3 inline-flex min-h-12 items-center rounded-md bg-blue-800 px-6 text-base font-medium text-[#ffffff]"
        >
          {over ? 'Drop to add' : pickButtonText(props.accept, props.multiple)}
        </span>
        <input
          type="file"
          className="sr-only"
          accept={props.accept}
          multiple={props.multiple}
          disabled={props.disabled}
          onChange={(e) => {
            handle(e.target.files)
            e.target.value = '' // allow choosing the same file again
          }}
        />
      </label>
      <span aria-live="polite" className="sr-only">
        {announce}
      </span>
      {rejectedNote && (
        <p aria-live="polite" className="mt-2 text-sm text-red-900">
          {rejectedNote}
        </p>
      )}
    </div>
  )
}

export function ErrorBox({ message }: { message: string | null }) {
  return (
    <div role="alert" aria-live="assertive">
      {message && (
        <div className="mt-4 rounded-lg border border-red-700 bg-red-50 p-3 text-red-900">
          <p className="font-medium">{message}</p>
          <p className="mt-1 text-sm">
            Nothing on your device was changed. Try again, or choose a different file.
          </p>
        </div>
      )}
    </div>
  )
}

export function Status({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="mt-4 flex items-center gap-2 text-slate-800">
      <span className="ot-spinner" aria-hidden="true" />
      <span>{children}</span>
    </p>
  )
}

export interface ToolResult {
  filename: string
  bytes: Uint8Array
  mime: string
  summary: string
}

/** After "start over", move focus to the file picker so keyboard users can continue. */
function useFocusDropzoneAfter(action: () => void) {
  const pending = useRef(false)
  useEffect(
    () => () => {
      if (pending.current) {
        pending.current = false
        setTimeout(() => document.querySelector<HTMLInputElement>('input[type=file]')?.focus(), 0)
      }
    },
    [],
  )
  return () => {
    pending.current = true
    action()
  }
}

export function ResultPanel({ result, onReset }: { result: ToolResult; onReset: () => void }) {
  const reset = useFocusDropzoneAfter(onReset)
  const [pages, setPages] = useState<number | null>(null)
  // Page count of a PDF result, read from the output itself (cheap, local). Silent if it cannot be read.
  useEffect(() => {
    let alive = true
    if (result.mime === 'application/pdf') {
      import('../lib/pdf/ops')
        .then((m) => m.getPageCount(result.bytes))
        .then(
          (n) => alive && setPages(n),
          () => alive && setPages(null),
        )
    }
    return () => {
      alive = false
    }
  }, [result.bytes, result.mime])
  return (
    <section
      aria-label="Result"
      className="mt-6 rounded-lg border border-green-800 bg-green-50 p-4"
    >
      <p className="font-medium text-green-900">Done. {result.summary}</p>
      {pages !== null && (
        <p className="mt-1 text-sm text-green-900">
          The new file has {pages} page{pages === 1 ? '' : 's'} and is{' '}
          {formatBytes(result.bytes.length)}.
        </p>
      )}
      <div className="sticky bottom-0 -mx-4 mt-3 -mb-4 flex flex-wrap gap-3 rounded-b-lg border-t border-green-800 bg-green-50 px-4 py-3 sm:static sm:mx-0 sm:mb-0 sm:border-0 sm:bg-transparent sm:px-0 sm:py-0">
        <button
          type="button"
          className={btnPrimary}
          onClick={() => downloadBytes(result.bytes, result.filename, result.mime)}
        >
          Download {result.filename} ({formatBytes(result.bytes.length)})
        </button>
        <button type="button" className={btnSecondary} onClick={reset}>
          Process another file
        </button>
      </div>
      <NextStep />
    </section>
  )
}

/** Shared state for tools that work on exactly one PDF. */
export function useSinglePdf() {
  const [file, setFile] = useState<File | null>(null)
  const [bytes, setBytes] = useState<Uint8Array | null>(null)
  const [pages, setPages] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const load = useCallback(async (files: File[]) => {
    setError(null)
    const f = files[0]
    if (!f) return setError('Choose a PDF file.')
    if (f.size > LIMITS.maxFileBytes)
      return setError(
        `"${f.name}" is ${formatBytes(f.size)}. The browser limit is ${formatBytes(LIMITS.maxFileBytes)}.`,
      )
    setLoading(true)
    try {
      const b = new Uint8Array(await f.arrayBuffer())
      // Loaded on demand: a static import would put pdf-lib (about 250 KB gzip) into every tool, PDF or not.
      const { getPageCount } = await import('../lib/pdf/ops')
      const n = await getPageCount(b)
      setFile(f)
      setBytes(b)
      setPages(n)
    } catch (e) {
      setFile(null)
      setBytes(null)
      setError(messageOf(e))
    } finally {
      setLoading(false)
    }
  }, [])

  const reset = useCallback(() => {
    setFile(null)
    setBytes(null)
    setPages(0)
    setError(null)
  }, [])

  return { file, bytes, pages, error, loading, load, reset }
}

/** Run an async job with busy/error handling; yields first so "Working…" paints before heavy work. */
export function useJob() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    setError(null)
    setBusy(true)
    await new Promise((r) => setTimeout(r, 0))
    try {
      return await fn()
    } catch (e) {
      setError(messageOf(e))
      return undefined
    } finally {
      setBusy(false)
    }
  }, [])
  return { busy, error, run }
}

export function FileInfo({ name, pages, size }: { name: string; pages?: number; size: number }) {
  return (
    <p className="mt-4 rounded-lg border border-slate-300 bg-white p-3 text-sm">
      <span className="font-medium break-all">{name}</span> — {formatBytes(size)}
      {pages !== undefined && `, ${pages} page${pages === 1 ? '' : 's'}`}
    </p>
  )
}
