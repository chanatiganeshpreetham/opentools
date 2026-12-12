import { useId, useState, type ReactNode } from 'react'
import { CheckIcon, CloudIcon } from '../components/Icons'
import { formatBytes } from '../lib/pdf/limits'
import { btnPrimary, btnSecondary } from './shared'

/** Stable error codes from the lock client (src/lib/pdf/lock.ts). Unknown codes fall back to server_error. */
export type LockCode =
  | 'wrong_password'
  | 'not_encrypted'
  | 'already_encrypted'
  | 'rate_limited'
  | 'busy'
  | 'client_busy'
  | 'file_too_large'
  | 'invalid_pdf'
  | 'network'
  | 'aborted'
  | 'server_error'
  | 'password_required'
  | 'too_many_attempts'
  | 'unsupported_encryption'

export interface LockMessage {
  /** One-line summary, shown in bold. */
  title: string
  /** What to do next. */
  next: string
  /** Optional pointer to the tool that fixes the problem. */
  link?: { href: string; label: string }
}

export type LockTool = 'protect' | 'unlock'

export function codeOf(e: unknown): LockCode | 'unknown' {
  if (e instanceof DOMException && e.name === 'AbortError') return 'aborted'
  if (
    e &&
    typeof e === 'object' &&
    'code' in e &&
    typeof (e as { code: unknown }).code === 'string'
  )
    return (e as { code: LockCode }).code
  return 'unknown'
}

/** Map a client error to plain-language guidance. Never includes the password. */
export function lockMessage(e: unknown, tool: LockTool): LockMessage {
  const code = codeOf(e)
  switch (code) {
    case 'wrong_password':
      return {
        title: 'That password did not open this PDF.',
        next: 'Check capitals and spaces, then try again. The file is still selected, so you only need to retype the password. We cannot guess, find or recover a forgotten password.',
      }
    case 'password_required':
      return {
        title: 'This PDF needs a password to open.',
        next: 'Enter the password above and try again.',
      }
    case 'not_encrypted':
      return {
        title: 'This PDF has no password, so there is nothing to remove.',
        next: 'You can use the file as it is. To add a password instead, use Protect PDF.',
        link: { href: '/tools/protect-pdf', label: 'Go to Protect PDF' },
      }
    case 'already_encrypted':
      return {
        title: 'This PDF already has a password.',
        next: 'Use Unlock PDF to remove it first (you need the current password), then protect the file again with a new one.',
        link: { href: '/tools/unlock-pdf', label: 'Go to Unlock PDF' },
      }
    case 'too_many_attempts':
    case 'rate_limited':
      return {
        title:
          'Too many attempts. Too many requests or wrong passwords were sent from your connection.',
        next: 'Please wait a while, then try again later. Your file is still selected. Retrying straight away will not help; the limit protects everyone from password guessing.',
      }
    case 'unsupported_encryption':
      return {
        title: 'This PDF uses certificate-based encryption, which this tool cannot open.',
        next: 'It is not protected by a password, so there is nothing to enter here. Use the software that issued the certificate to open it.',
      }
    case 'busy':
      return {
        title: 'The server is busy with other jobs.',
        next: 'Wait a minute and try again. Nothing was kept from this attempt.',
      }
    case 'client_busy':
      return {
        title: 'Another PDF job is still running in this tab.',
        next: 'Wait for it to finish or cancel it, then try again.',
      }
    case 'file_too_large':
      return {
        title: 'This file is larger than the limit for this tool.',
        next: 'Choose a smaller PDF. The limit is listed under Limits on this page.',
      }
    case 'invalid_pdf':
      return {
        title: 'This does not look like a readable PDF.',
        next: 'The file may be damaged or not a PDF. Try opening it in a PDF viewer first, or choose another file.',
      }
    case 'network':
      return {
        title: 'Could not reach the server.',
        next: 'Check your connection and try again. If the file was sent, it is deleted by the server within the retention window.',
      }
    case 'aborted':
      return { title: 'Cancelled.', next: 'Nothing was changed. You can start again when ready.' }
    default:
      return {
        title: 'The server could not process this file.',
        next:
          tool === 'protect'
            ? 'Try again in a moment. If it keeps failing, try a different PDF.'
            : 'Try again in a moment. If it keeps failing, check the password or try a different PDF.',
      }
  }
}

/** Output filename: sanitized base name plus a suffix, always ending .pdf. */
export function outputName(original: string, suffix: 'protected' | 'unlocked'): string {
  const base = original
    .replace(/\.pdf$/i, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 120)
  return `${base || 'document'}-${suffix}.pdf`
}

export const MAX_PASSWORD_BYTES = 127

export function passwordBytes(pw: string): number {
  return new TextEncoder().encode(pw).length
}

/** Prominent server disclosure shown before any file or password is entered. */
export function ServerNotice({ tool }: { tool: LockTool }) {
  return (
    <section
      aria-labelledby={`${tool}-server-h`}
      className="rounded-lg border border-slate-400 bg-white p-4"
    >
      <h2
        id={`${tool}-server-h`}
        className="flex flex-wrap items-center gap-2 text-base font-semibold"
      >
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-700 bg-amber-50 px-2.5 py-0.5 text-sm font-medium text-amber-900">
          <span className="[&>svg]:h-4 [&>svg]:w-4">
            <CloudIcon />
          </span>
          <span className="sr-only">Processing mode: </span>Server
        </span>
        Your PDF and password are uploaded
      </h2>
      <p className="mt-2 text-sm text-slate-800">
        This tool uploads your PDF and password to the OpenTools server, over an encrypted
        connection, because the work is done there. Files and passwords are used only for this
        request and are not kept: the temporary working folder is deleted as soon as the result is
        sent (or after an error), and a safety sweep removes anything left within 30 minutes. We do
        not log passwords or file contents. Nothing is uploaded until you press the button. Browser
        tools on this site never upload files.
      </p>
    </section>
  )
}

/** Password input with a show/hide toggle. Value lives in the parent so it can be cleared. */
export function PasswordField({
  label,
  value,
  onChange,
  onBlur,
  autoComplete,
  hint,
  error,
  disabled,
  inputRef,
  required,
  toggleName = 'password',
}: {
  label: string
  value: string
  onChange: (v: string) => void
  onBlur?: () => void
  autoComplete: 'new-password' | 'current-password'
  hint?: ReactNode
  error?: string | null
  disabled?: boolean
  inputRef?: React.Ref<HTMLInputElement>
  required?: boolean
  /** Noun used in the toggle's accessible name, e.g. "password" gives Show password. */
  toggleName?: string
}) {
  const id = useId()
  const [shown, setShown] = useState(false)
  const hintId = `${id}-hint`
  const errId = `${id}-err`
  const describedBy = [hint ? hintId : '', error ? errId : ''].filter(Boolean).join(' ')
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <div className="mt-1 flex gap-2">
        <input
          id={id}
          ref={inputRef}
          type={shown ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          autoComplete={autoComplete}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          disabled={disabled}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          className={`min-h-11 min-w-0 flex-1 rounded-md border bg-white px-3 py-2 ${error ? 'border-red-700' : 'border-slate-500'}`}
        />
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          aria-pressed={shown}
          aria-label={`${shown ? 'Hide' : 'Show'} ${toggleName}`}
          disabled={disabled}
          className={`${btnSecondary} shrink-0`}
        >
          {shown ? 'Hide' : 'Show'}
        </button>
      </div>
      {hint && (
        <div id={hintId} className="mt-1 text-sm text-slate-700">
          {hint}
        </div>
      )}
      {error && (
        <p id={errId} className="mt-1 text-sm font-medium text-red-900">
          {error}
        </p>
      )}
    </div>
  )
}

/** Error panel with a recovery line. Announced assertively. */
export function ErrorPanel({ message }: { message: LockMessage | null }) {
  return (
    <div role="alert" aria-live="assertive">
      {message && (
        <div className="mt-4 rounded-lg border border-red-700 bg-red-50 p-3 text-red-900">
          <p className="font-medium">{message.title}</p>
          <p className="mt-1 text-sm">{message.next}</p>
          {message.link && (
            <a
              href={message.link.href}
              className="mt-2 inline-flex min-h-11 items-center font-medium underline"
            >
              {message.link.label}
            </a>
          )}
        </div>
      )}
    </div>
  )
}

export function Working({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="mt-4 flex items-center gap-2 text-slate-800">
      <span className="ot-spinner" aria-hidden="true" />
      <span>{children}</span>
    </p>
  )
}

/** Result card for a Blob output. Keeps the Blob out of any URL until the user clicks download. */
export function LockResult(props: {
  filename: string
  blob: Blob
  summary: string
  onReset: () => void
}) {
  const download = () => {
    const url = URL.createObjectURL(props.blob)
    const a = document.createElement('a')
    a.href = url
    a.download = props.filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
  return (
    <section aria-label="Result" className="rounded-lg border border-green-800 bg-green-50 p-4">
      <p role="status" className="flex items-start gap-2 font-medium text-green-900">
        <span className="mt-0.5 shrink-0 text-green-800">
          <CheckIcon />
        </span>
        <span>Done. {props.summary}</span>
      </p>
      <p className="mt-2 text-sm break-all text-green-900">
        {props.filename} ({formatBytes(props.blob.size)})
      </p>
      <div className="mt-3 flex flex-wrap gap-3">
        <button type="button" className={btnPrimary} onClick={download}>
          Download {props.filename}
        </button>
        <button type="button" className={btnSecondary} onClick={props.onReset}>
          Process another file
        </button>
      </div>
    </section>
  )
}
