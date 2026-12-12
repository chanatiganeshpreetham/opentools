import { useEffect, useRef, useState } from 'react'
import { protectPdf } from '../lib/pdf/lock'
import { formatBytes } from '../lib/pdf/limits'
import {
  ErrorPanel,
  lockMessage,
  LockResult,
  outputName,
  PasswordField,
  passwordBytes,
  MAX_PASSWORD_BYTES,
  ServerNotice,
  Working,
  type LockMessage,
} from './lockUi'
import { btnPrimary, btnSecondary, FileDropzone, FileInfo } from './shared'

const MAX_MB = 50

interface Done {
  filename: string
  blob: Blob
}

export default function ProtectPdf() {
  const [file, setFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [pw, setPw] = useState('')
  const [confirm, setConfirm] = useState('')
  const [confirmTouched, setConfirmTouched] = useState(false)
  const [ownerPw, setOwnerPw] = useState('')
  const [ownerConfirm, setOwnerConfirm] = useState('')
  const [allowPrint, setAllowPrint] = useState(true)
  const [allowCopy, setAllowCopy] = useState(true)
  const [allowModify, setAllowModify] = useState(true)
  const [allowAnnotate, setAllowAnnotate] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<LockMessage | null>(null)
  const [done, setDone] = useState<Done | null>(null)
  const ctrl = useRef<AbortController | null>(null)

  // Leaving the page cancels any request and drops the passwords with the component state.
  useEffect(() => () => ctrl.current?.abort(), [])

  const mismatch = confirm.length > 0 && confirm !== pw
  const mismatchShown = mismatch && (confirmTouched || confirm.length >= pw.length)
  const tooLong = passwordBytes(pw) > MAX_PASSWORD_BYTES
  const ownerTooLong = passwordBytes(ownerPw) > MAX_PASSWORD_BYTES
  const ownerMismatch = ownerConfirm.length > 0 && ownerConfirm !== ownerPw
  const ownerSame = ownerPw.length > 0 && ownerPw === pw

  const reason = !file
    ? 'Choose a PDF to continue.'
    : !pw
      ? 'Enter a password to continue.'
      : tooLong
        ? 'The password is too long. Shorten it to continue.'
        : !confirm
          ? 'Confirm the password to continue.'
          : mismatch
            ? 'The two passwords must match.'
            : ownerTooLong
              ? 'The owner password is too long. Shorten it to continue.'
              : ownerSame
                ? 'The owner password must differ from the password. Change or clear it.'
                : ownerPw && ownerConfirm !== ownerPw
                  ? 'Confirm the owner password, or clear it, to continue.'
                  : ''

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

  const clearSecrets = () => {
    setPw('')
    setConfirm('')
    setOwnerPw('')
    setOwnerConfirm('')
    setConfirmTouched(false)
  }

  const run = async () => {
    if (!file || reason) return
    const c = new AbortController()
    ctrl.current = c
    setBusy(true)
    setError(null)
    try {
      const blob = await protectPdf(
        file,
        {
          userPassword: pw,
          ownerPassword: ownerPw || undefined,
          allowPrint,
          allowCopy,
          allowModify,
          allowAnnotate,
        },
        c.signal,
      )
      setDone({ filename: outputName(file.name, 'protected'), blob })
      clearSecrets()
    } catch (e) {
      setError(lockMessage(e, 'protect'))
    } finally {
      setBusy(false)
      ctrl.current = null
    }
  }

  const reset = () => {
    setDone(null)
    setFile(null)
    setError(null)
    setFileError(null)
    clearSecrets()
    setTimeout(() => document.querySelector<HTMLInputElement>('input[type=file]')?.focus(), 0)
  }

  if (done)
    return (
      <div className="max-w-2xl">
        <LockResult
          filename={done.filename}
          blob={done.blob}
          summary="Your PDF now needs a password to open. The original file on your device is unchanged."
          onReset={reset}
        />
        <p className="mt-4 rounded-lg border border-amber-700 bg-amber-50 p-3 text-sm text-amber-900">
          <strong>Keep the password somewhere safe.</strong> If you forget it, nobody can recover
          the file, including us.
        </p>
      </div>
    )

  return (
    <div className="max-w-2xl space-y-5">
      <ServerNotice tool="protect" />

      <FileDropzone
        accept="application/pdf,.pdf"
        label="Choose a PDF or drop it here"
        hint={`Up to ${MAX_MB} MB. PDFs that already have a password must be unlocked first.`}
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
          label="Password"
          value={pw}
          onChange={setPw}
          autoComplete="new-password"
          disabled={busy}
          error={
            tooLong
              ? `Too long: ${passwordBytes(pw)} bytes. The limit is ${MAX_PASSWORD_BYTES} bytes (accented and non-Latin characters use more than one).`
              : null
          }
          hint="8 or more characters recommended; up to 127 bytes. Any password is accepted. Anyone who opens the file will need it."
        />
        <PasswordField
          label="Confirm password"
          value={confirm}
          onChange={setConfirm}
          onBlur={() => setConfirmTouched(true)}
          autoComplete="new-password"
          disabled={busy}
          error={mismatchShown ? 'The passwords do not match.' : null}
          toggleName="confirm password"
        />

        <p className="rounded-lg border border-amber-700 bg-amber-50 p-3 text-sm text-amber-900">
          <strong>We cannot recover a forgotten password.</strong> If you forget it, nobody can
          recover the file, including us. Keep the original file and write the password down
          somewhere safe.
        </p>

        <fieldset className="rounded-lg border border-slate-300 bg-white p-3">
          <legend className="px-1 text-sm font-medium">What people may do once it is open</legend>
          {(
            [
              ['Allow printing', allowPrint, setAllowPrint],
              ['Allow copying text and images', allowCopy, setAllowCopy],
              ['Allow editing', allowModify, setAllowModify],
              ['Allow annotating and filling in forms', allowAnnotate, setAllowAnnotate],
            ] as const
          ).map(([label, val, set]) => (
            <label key={label} className="flex min-h-11 items-center gap-3">
              <input
                type="checkbox"
                className="h-5 w-5"
                checked={val}
                onChange={(e) => set(e.target.checked)}
                disabled={busy}
              />
              <span>{label}</span>
            </label>
          ))}
          <p className="mt-1 text-sm text-slate-700">
            Printing, copying and editing limits are requests that some PDF programs honour and
            others ignore. They do not stop someone who can open the file from copying it. Only the
            open password protects the contents.
          </p>
        </fieldset>

        <details className="rounded-lg border border-slate-300 bg-white p-3">
          <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-medium">Advanced</summary>
          <div className="mt-2">
            <p className="mb-3 text-sm text-slate-700">
              An owner password lets you change the permissions above later. If you leave it empty,
              a random one is used and discarded, so nobody can change the permissions without
              re-encrypting the file.
            </p>
            <div className="space-y-4">
              <PasswordField
                label="Owner password (optional)"
                value={ownerPw}
                onChange={setOwnerPw}
                autoComplete="new-password"
                disabled={busy}
                toggleName="owner password"
                error={
                  ownerSame
                    ? 'The owner password must be different from the password that opens the file.'
                    : ownerTooLong
                      ? `Too long: ${passwordBytes(ownerPw)} bytes. The limit is ${MAX_PASSWORD_BYTES} bytes.`
                      : null
                }
              />
              {ownerPw && (
                <PasswordField
                  label="Confirm owner password"
                  value={ownerConfirm}
                  onChange={setOwnerConfirm}
                  autoComplete="new-password"
                  disabled={busy}
                  toggleName="confirm owner password"
                  error={ownerMismatch ? 'The owner passwords do not match.' : null}
                />
              )}
            </div>
          </div>
        </details>

        <p className="text-sm text-slate-700">
          Uses AES-256. Very old PDF viewers may not open it.
        </p>

        <div>
          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              className={btnPrimary}
              disabled={busy || !!reason}
              aria-describedby="protect-reason"
            >
              Upload and protect
            </button>
            {busy && (
              <button type="button" className={btnSecondary} onClick={() => ctrl.current?.abort()}>
                Cancel
              </button>
            )}
          </div>
          <p id="protect-reason" className="mt-2 text-sm text-slate-700">
            {busy ? '' : reason}
          </p>
        </div>
      </form>

      {busy && <Working>Uploading and encrypting. This usually takes a few seconds.</Working>}
      <ErrorPanel message={error} />
    </div>
  )
}
