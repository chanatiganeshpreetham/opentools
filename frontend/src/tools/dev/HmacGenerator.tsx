import { useEffect, useState } from 'react'
import {
  HMAC_ALGORITHMS,
  hmac,
  keyBytes,
  toBase64,
  toHex,
  type HmacAlgorithm,
  type KeyFormat,
} from '../../lib/dev/hmac'
import { utf8Bytes } from '../../lib/dev/hash'
import { ErrorBox, messageOf } from '../shared'
import { Field, Select } from './parts'

export default function HmacGenerator() {
  const [message, setMessage] = useState('')
  const [key, setKey] = useState('')
  const [fmt, setFmt] = useState<KeyFormat>('text')
  const [alg, setAlg] = useState<HmacAlgorithm>('SHA-256')
  const [out, setOut] = useState<{ hex: string; b64: string } | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    void (async () => {
      try {
        const mac = await hmac(alg, keyBytes(key, fmt), utf8Bytes(message))
        if (live) {
          setOut({ hex: toHex(mac), b64: toBase64(mac) })
          setError(null)
        }
      } catch (e) {
        if (live) {
          setOut(null)
          setError(messageOf(e))
        }
      }
    })()
    return () => {
      live = false
    }
  }, [message, key, fmt, alg])

  return (
    <div className="space-y-4">
      <Field
        label="Message"
        value={message}
        onChange={setMessage}
        rows={5}
        help="Hashed as UTF-8. A trailing newline changes the result."
      />
      <div className="flex flex-wrap items-end gap-6">
        <Select
          label="Key format"
          value={fmt}
          onChange={setFmt}
          options={[
            ['text', 'Text (UTF-8)'],
            ['hex', 'Hex'],
            ['base64', 'Base64'],
          ]}
        />
        <Select
          label="Algorithm"
          value={alg}
          onChange={setAlg}
          options={HMAC_ALGORITHMS.map((a): [HmacAlgorithm, string] => [
            a,
            a === 'SHA-1' ? 'SHA-1 (legacy, not for new designs)' : a,
          ])}
        />
      </div>
      <Field
        label="Secret key"
        value={key}
        onChange={setKey}
        rows={2}
        help="Stays in this page. An empty key is allowed and is treated as the standard HMAC does."
      />
      <ErrorBox message={error} />
      {out && (
        <dl className="space-y-2 font-mono text-sm">
          <div>
            <dt className="font-sans font-medium">HMAC (hex)</dt>
            <dd data-testid="hmac-hex" className="break-all">
              {out.hex}
            </dd>
          </div>
          <div>
            <dt className="font-sans font-medium">HMAC (Base64)</dt>
            <dd data-testid="hmac-b64" className="break-all">
              {out.b64}
            </dd>
          </div>
        </dl>
      )}
      <p className="text-sm text-slate-700">
        An HMAC proves a message came from someone who knows the key and was not changed. It is not
        encryption. Needs https:// or localhost.
      </p>
    </div>
  )
}
