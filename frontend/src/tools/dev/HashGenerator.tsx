import { useEffect, useState } from 'react'
import { ALGORITHMS, hashAll, utf8Bytes, type Algorithm } from '../../lib/dev/hash'
import { LIMITS, formatBytes } from '../../lib/pdf/limits'
import { ErrorBox, messageOf, Status } from '../shared'
import { Check, Field } from './parts'

export default function HashGenerator() {
  const [text, setText] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [upper, setUpper] = useState(false)
  const [hashes, setHashes] = useState<Record<Algorithm, string> | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState('')

  useEffect(() => {
    let cancelled = false
    const run = async () => {
      if (!file && text === '') {
        setHashes(null)
        setError(null)
        return
      }
      setBusy(true)
      try {
        const data = file ? new Uint8Array(await file.arrayBuffer()) : utf8Bytes(text)
        const h = await hashAll(data)
        if (!cancelled) {
          setHashes(h)
          setError(null)
        }
      } catch (e) {
        if (!cancelled) {
          setHashes(null)
          setError(messageOf(e))
        }
      } finally {
        if (!cancelled) setBusy(false)
      }
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [text, file])

  const pick = (f: File | undefined) => {
    if (!f) return
    if (f.size > LIMITS.maxFileBytes) {
      setError(
        `"${f.name}" is ${formatBytes(f.size)}. The browser limit is ${formatBytes(LIMITS.maxFileBytes)}.`,
      )
      return
    }
    setFile(f)
  }

  const show = (h: string) => (upper ? h.toUpperCase() : h)
  const copy = async (a: Algorithm) => {
    try {
      await navigator.clipboard.writeText(show((hashes as Record<Algorithm, string>)[a]))
      setCopied(`${a} copied.`)
    } catch {
      setCopied('Copy is not available here. Select the hash and copy it yourself.')
    }
  }

  return (
    <div className="space-y-4">
      <Field
        label="Text to hash"
        value={text}
        onChange={(v) => {
          setFile(null)
          setText(v)
        }}
        rows={5}
        help="Text is hashed as UTF-8. A trailing newline changes the hash."
      />
      <div>
        <label className="font-medium">
          Or hash a file{' '}
          <input
            type="file"
            onChange={(e) => {
              pick(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </label>
        {file && (
          <p className="mt-1 text-sm">
            {file.name} ({formatBytes(file.size)}){' '}
            <button type="button" className="underline" onClick={() => setFile(null)}>
              Remove file
            </button>
          </p>
        )}
      </div>
      <Check label="Uppercase hex" checked={upper} onChange={setUpper} />
      <ErrorBox message={error} />
      {busy && <Status>Calculating…</Status>}
      {hashes && (
        <table className="w-full border-collapse text-left text-sm">
          <caption className="sr-only">Hash values</caption>
          <thead>
            <tr className="border-b border-slate-400">
              <th scope="col" className="py-1 pr-3">
                Algorithm
              </th>
              <th scope="col" className="py-1 pr-3">
                Hash (hex)
              </th>
              <th scope="col" className="py-1">
                Copy
              </th>
            </tr>
          </thead>
          <tbody>
            {ALGORITHMS.map((a) => (
              <tr key={a} className="border-b border-slate-200 align-top">
                <th scope="row" className="py-2 pr-3 font-medium whitespace-nowrap">
                  {a}
                  {a === 'SHA-1' && (
                    <span className="block text-xs font-normal">
                      legacy, not collision-resistant
                    </span>
                  )}
                </th>
                <td className="py-2 pr-3 font-mono break-all" data-testid={`hash-${a}`}>
                  {show(hashes[a])}
                </td>
                <td className="py-2">
                  <button
                    type="button"
                    className="underline"
                    onClick={() => copy(a)}
                    aria-label={`Copy ${a} hash`}
                  >
                    Copy
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p role="status" className="text-sm text-slate-700">
        {copied}
      </p>
      <p className="text-sm text-slate-700">
        SHA-256 is the usual choice for checksums and integrity checks. Do not use plain hashes to
        store passwords. MD5 is not offered because the browser does not provide it. Hashing needs
        https:// or localhost. Files are read into memory (limit {formatBytes(LIMITS.maxFileBytes)}
        ).
      </p>
    </div>
  )
}
