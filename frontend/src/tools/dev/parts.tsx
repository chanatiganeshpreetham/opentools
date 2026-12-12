import { useId, useState, type ReactNode } from 'react'
import { downloadBytes } from '../../lib/download'
import { MAX_TEXT_CHARS } from '../../lib/dev/errors'
import { btnSecondary, ErrorBox, inputCls, messageOf } from '../shared'

export type Attempt<T> = { ok: true; value: T } | { ok: false; message: string }

/** Run a pure conversion and turn a DevError into a message instead of throwing during render. */
export function attempt<T>(fn: () => T): Attempt<T> {
  try {
    return { ok: true, value: fn() }
  } catch (e) {
    return { ok: false, message: messageOf(e) }
  }
}

export function Field(props: {
  label: string
  value: string
  onChange: (v: string) => void
  rows?: number
  placeholder?: string
  help?: string
  onFile?: boolean
  accept?: string
}) {
  const id = useId()
  const [fileError, setFileError] = useState<string | null>(null)
  const load = async (f: File | undefined) => {
    setFileError(null)
    if (!f) return
    if (f.size > MAX_TEXT_CHARS * 2) {
      setFileError(
        `"${f.name}" is too large for the browser (limit about ${MAX_TEXT_CHARS / 1_000_000} MB of text).`,
      )
      return
    }
    props.onChange(await f.text())
  }
  return (
    <div>
      <label htmlFor={id} className="block font-medium">
        {props.label}
      </label>
      <textarea
        id={id}
        className={`${inputCls} mt-1 w-full font-mono text-sm`}
        rows={props.rows ?? 10}
        value={props.value}
        placeholder={props.placeholder}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        aria-describedby={props.help ? `${id}-help` : undefined}
        onChange={(e) => props.onChange(e.target.value)}
      />
      {props.help && (
        <p id={`${id}-help`} className="text-sm text-slate-700">
          {props.help}
        </p>
      )}
      {props.onFile && (
        <div className="mt-1">
          <label className="text-sm">
            <span className="mr-2">Or load a file:</span>
            <input
              type="file"
              accept={props.accept}
              onChange={(e) => {
                void load(e.target.files?.[0])
                e.target.value = ''
              }}
            />
          </label>
          <ErrorBox message={fileError} />
        </div>
      )}
    </div>
  )
}

/** Outputs longer than this are previewed (first part only) because a huge textarea freezes the tab. */
export const PREVIEW_THRESHOLD = 300_000
export const PREVIEW_CHARS = 100_000

/** The first PREVIEW_CHARS characters, cut at a line break when there is one nearby. */
export function previewOf(value: string): { text: string; truncated: boolean } {
  if (value.length <= PREVIEW_THRESHOLD) return { text: value, truncated: false }
  const cut = value.lastIndexOf('\n', PREVIEW_CHARS)
  return { text: value.slice(0, cut > PREVIEW_CHARS / 2 ? cut : PREVIEW_CHARS), truncated: true }
}

export function Output(props: {
  label: string
  value: string
  filename: string
  mime?: string
  rows?: number
  bytes?: Uint8Array
}) {
  const id = useId()
  const [note, setNote] = useState('')
  const preview = previewOf(props.value)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(props.value)
      setNote('Copied.')
    } catch {
      setNote('Copy is not available here. Select the text and copy it yourself.')
    }
  }
  return (
    <div>
      <label htmlFor={id} className="block font-medium">
        {props.label}
      </label>
      <textarea
        id={id}
        readOnly
        className={`${inputCls} mt-1 w-full bg-slate-50 font-mono text-sm`}
        rows={props.rows ?? 10}
        value={preview.text}
        spellCheck={false}
      />
      {preview.truncated && (
        <p className="mt-1 text-sm text-amber-950" data-testid="output-truncated">
          The result is large ({props.value.length.toLocaleString('en-US')} characters), so only the
          first {preview.text.length.toLocaleString('en-US')} are shown here. Copy and Download use
          the full result.
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <button type="button" className={btnSecondary} disabled={!props.value} onClick={copy}>
          Copy
        </button>
        <button
          type="button"
          className={btnSecondary}
          disabled={!props.value && !props.bytes}
          onClick={() =>
            downloadBytes(
              props.bytes ?? new TextEncoder().encode(props.value),
              props.filename,
              props.mime ?? 'text/plain;charset=utf-8',
            )
          }
        >
          Download {props.filename}
        </button>
        <span role="status" className="text-sm text-slate-700">
          {note}
        </span>
      </div>
    </div>
  )
}

export function Warnings({ list }: { list: string[] }) {
  if (list.length === 0) return null
  return (
    <ul className="mt-3 list-disc rounded border border-amber-600 bg-amber-50 py-2 pr-3 pl-8 text-sm text-amber-950">
      {list.map((w) => (
        <li key={w}>{w}</li>
      ))}
    </ul>
  )
}

export function Select<T extends string | number>(props: {
  label: string
  value: T
  onChange: (v: T) => void
  options: [T, string][]
}) {
  const id = useId()
  return (
    <div className="max-w-full min-w-0">
      <label htmlFor={id} className="block font-medium">
        {props.label}
      </label>
      <select
        id={id}
        className={`${inputCls} mt-1 max-w-full`}
        value={String(props.value)}
        onChange={(e) => {
          const hit = props.options.find(([v]) => String(v) === e.target.value)
          if (hit) props.onChange(hit[0])
        }}
      >
        {props.options.map(([v, l]) => (
          <option key={String(v)} value={String(v)}>
            {l}
          </option>
        ))}
      </select>
    </div>
  )
}

export function Check(props: {
  label: ReactNode
  checked: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <label className="flex items-center gap-2">
      <input
        type="checkbox"
        checked={props.checked}
        onChange={(e) => props.onChange(e.target.checked)}
      />
      {props.label}
    </label>
  )
}

export function Valid({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="mt-3 font-medium text-green-900">
      {children}
    </p>
  )
}
