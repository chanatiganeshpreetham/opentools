import { useState } from 'react'
import { verifyBytes, type Verdict } from '../../lib/dev/checksum'
import { formatBytes, LIMITS } from '../../lib/pdf/limits'
import { btnPrimary, ErrorBox, inputCls, messageOf, Status } from '../shared'

export default function FileChecksum() {
  const [file, setFile] = useState<File | null>(null)
  const [expected, setExpected] = useState('')
  const [verdict, setVerdict] = useState<Verdict | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const pick = (files: File[]) => {
    setVerdict(null)
    setError(null)
    const f = files[0]
    if (!f) return
    if (f.size > LIMITS.maxFileBytes)
      return setError(
        `"${f.name}" is ${formatBytes(f.size)}. The browser limit is ${formatBytes(LIMITS.maxFileBytes)} because the whole file is hashed in memory.`,
      )
    setFile(f)
  }
  const run = async () => {
    if (!file) return
    setBusy(true)
    setError(null)
    setVerdict(null)
    try {
      setVerdict(await verifyBytes(new Uint8Array(await file.arrayBuffer()), expected))
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div>
      <div>
        <label htmlFor="checksum-file" className="block font-medium">
          Choose the downloaded file
        </label>
        <input
          id="checksum-file"
          type="file"
          className="mt-1"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files
            if (f) pick(Array.from(f))
          }}
        />
      </div>
      {file && (
        <p className="mt-4">
          <strong>{file.name}</strong> ({formatBytes(file.size)})
        </p>
      )}
      <div className="mt-4">
        <label htmlFor="expected" className="block font-medium">
          Checksum published by the source
        </label>
        <input
          id="expected"
          className={`${inputCls} mt-1 w-full max-w-2xl font-mono`}
          value={expected}
          onChange={(e) => setExpected(e.target.value)}
          spellCheck={false}
          aria-describedby="expected-help"
        />
        <p id="expected-help" className="mt-1 text-sm text-slate-700">
          SHA-256, SHA-384, SHA-512 or SHA-1. Upper or lower case, with or without spaces; lines
          from sha256sum are fine.
        </p>
      </div>
      <ErrorBox message={error} />
      {busy && <Status>Calculating…</Status>}
      <button
        type="button"
        className={`${btnPrimary} mt-4`}
        disabled={busy || !file || expected.trim() === ''}
        onClick={run}
      >
        Verify
      </button>
      {verdict && (
        <section
          role="status"
          className={`mt-4 rounded-lg border p-4 ${verdict.match ? 'border-green-800 bg-green-50' : 'border-red-800 bg-red-50'}`}
          aria-label="Verification result"
        >
          <p className="font-medium" data-testid="verdict">
            {verdict.match
              ? `Match: the file's ${verdict.algorithm} equals the checksum you pasted.`
              : `No match: this file's ${verdict.algorithm} is different. Do not trust the file; download it again.`}
          </p>
          <p className="mt-2 break-all font-mono text-sm">Calculated: {verdict.actual}</p>
          <p className="break-all font-mono text-sm">Pasted: {verdict.expected}</p>
          {verdict.weak && (
            <p className="mt-2 text-sm">
              SHA-1 is considered weak: a match here does not protect against a deliberately crafted
              file. Prefer SHA-256 when the source offers it.
            </p>
          )}
        </section>
      )}
      <p className="mt-4 text-sm text-slate-700">
        The file is read and hashed in your browser and is not uploaded. A matching checksum only
        proves the file is the same as the one the checksum was made from; it is only as trustworthy
        as the place you got the checksum from. MD5 is deliberately not offered.
      </p>
    </div>
  )
}
