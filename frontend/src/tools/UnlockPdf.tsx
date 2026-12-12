import { useEffect, useRef, useState } from 'react'
import { unlockPdf } from '../lib/pdf/lock'
import { formatBytes } from '../lib/pdf/limits'
import {
  ErrorPanel,
  lockMessage,
  LockResult,
  outputName,
  PasswordField,
  ServerNotice,
  Working,
  type LockMessage,
} from './lockUi'
import { btnPrimary, btnSecondary, FileDropzone, FileInfo } from './shared'

const MAX_MB = 50

export default function UnlockPdf() {
  const [file, setFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<LockMessage | null>(null)
  const [done, setDone] = useState<{ filename: string; blob: Blob } | null>(null)
  const ctrl = useRef<AbortController | null>(null)
  const pwRef = useRef<HTMLInputElement>(null)
  const refocus = useRef(false)

  // The field is disabled while busy, so focus it only after it is enabled again.
  useEffect(() => {
    if (refocus.current && !busy) {
      refocus.current = false
      pwRef.current?.focus()
    }
  }, [busy])

  useEffect(() => () => ctrl.current?.abort(), [])

  const reason = !file ? 'Choose a PDF to continue.' : ''

  const choose = (files: File[]) => {
    setError(null)
    setFileError(null)
    const f = files[0]
    if (!f) return
    if (f.size > MAX_MB * 1024 * 1024) {
      setFile(null)
      setFileError(
        `"${f.name}" is ${formatBytes(f.size)}. The limit for this tool is ${MAX_MB} MB.`,
      )
      return
    }
    setFile(f)
  }

  const run = async () => {
    if (!file || reason) return
    const c = new AbortController()
    ctrl.current = c
    setBusy(true)
    setError(null)
    try {
      const blob = await unlockPdf(file, pw, c.signal)
      setDone({ filename: outputName(file.name, 'unlocked'), blob })
      setPw('')
    } catch (e) {
      const m = lockMessage(e, 'unlock')
      setError(m)
      const code = (e as { code?: string })?.code
      if (code === 'wrong_password' || code === 'password_required') {
        setPw('')
        refocus.current = true
      }
    } finally {
      setBusy(false)
      ctrl.current = null
    }
  }

  const reset = () => {
    setDone(null)
    setFile(null)
    setPw('')
    setError(null)
    setFileError(null)
    setTimeout(() => document.querySelector<HTMLInputElement>('input[type=file]')?.focus(), 0)
  }

  if (done)
    return (
      <div className="max-w-2xl">
        <LockResult
          filename={done.filename}
          blob={done.blob}
          summary="The password was removed. The unlocked copy opens without one."
          onReset={reset}
        />
        <p className="mt-4 text-sm text-slate-700">
          Anyone with this copy can open it, so store or share it with care. Your original file is
          unchanged. If the file had a digital signature, the signature will no longer validate on
          the unlocked copy.
        </p>
      </div>
    )

  return (
    <div className="max-w-2xl space-y-5">
      <ServerNotice tool="unlock" />

      <p className="rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-800">
        <strong>You must know the current password.</strong> This tool cannot find, guess or recover
        passwords. Only use it on files you are allowed to modify.
      </p>

      <FileDropzone
        accept="application/pdf,.pdf"
        label="Choose a password-protected PDF or drop it here"
        hint={`Up to ${MAX_MB} MB. Nothing is uploaded until you press the button.`}
        onFiles={choose}
        disabled={busy}
      />
      {fileError && (
        <p role="alert" className="text-sm font-medium text-red-900">
          {fileError}
        </p>
      )}
      {file && <FileInfo name={file.name} size={file.size} />}

      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          void run()
        }}
        noValidate
      >
        <PasswordField
          label="Password (leave blank if the file opens without one)"
          value={pw}
          onChange={(v) => {
            setPw(v)
          }}
          inputRef={pwRef}
          autoComplete="current-password"
          disabled={busy}
          toggleName="password"
          hint="The password that opens this PDF today. Some files open without one but carry usage restrictions (printing, copying). Unlock saves a copy without those restrictions."
        />
        <div>
          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              className={btnPrimary}
              disabled={busy || !!reason}
              aria-describedby="unlock-reason"
            >
              Upload and unlock
            </button>
            {busy && (
              <button type="button" className={btnSecondary} onClick={() => ctrl.current?.abort()}>
                Cancel
              </button>
            )}
          </div>
          <p id="unlock-reason" className="mt-2 text-sm text-slate-700">
            {busy ? '' : reason}
          </p>
        </div>
      </form>

      {busy && <Working>Uploading and unlocking. This usually takes a few seconds.</Working>}
      <ErrorPanel message={error} />
    </div>
  )
}
