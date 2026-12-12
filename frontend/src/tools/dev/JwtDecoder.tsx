import { useEffect, useMemo, useState } from 'react'
import { decodeJwt, timeClaims, verifyJwt, type VerifyResult } from '../../lib/dev/jwt'
import { ErrorBox } from '../shared'
import { attempt, Check, Field, Output } from './parts'

const ALG_HINT: Record<string, string> = {
  HS: 'Enter the shared secret.',
  RS: 'Paste the PUBLIC key (PEM "BEGIN PUBLIC KEY") or a public JWK.',
  PS: 'Paste the PUBLIC key (PEM "BEGIN PUBLIC KEY") or a public JWK.',
  ES: 'Paste the PUBLIC key (PEM "BEGIN PUBLIC KEY") or a public JWK.',
}

export default function JwtDecoder() {
  const [token, setToken] = useState('')
  const [key, setKey] = useState('')
  const [b64, setB64] = useState(false)
  const [verify, setVerify] = useState<VerifyResult | null>(null)
  const decoded = useMemo(
    () => (token.trim() === '' ? null : attempt(() => decodeJwt(token))),
    [token],
  )
  const jwt = decoded?.ok ? decoded.value : null
  const claims = useMemo(() => (jwt ? timeClaims(jwt.payload) : []), [jwt])

  useEffect(() => {
    let live = true
    if (!jwt || key.trim() === '' || (jwt.alg ?? '').toLowerCase() === 'none') {
      queueMicrotask(() => live && setVerify(null))
      return
    }
    void verifyJwt(jwt, { key, secretIsBase64Url: b64 }).then((r) => live && setVerify(r))
    return () => {
      live = false
    }
  }, [jwt, key, b64])

  const family = jwt?.alg?.slice(0, 2) ?? ''
  const none = (jwt?.alg ?? '').toLowerCase() === 'none'
  const tone = (s: VerifyResult['status']) =>
    s === 'valid'
      ? 'border-green-800 bg-green-50 text-green-900'
      : 'border-red-700 bg-red-50 text-red-900'

  return (
    <div className="space-y-4">
      <p className="rounded border border-slate-300 bg-white p-3 text-sm">
        Decoding happens in this browser; the token is never sent anywhere. Decoding is not
        checking: anyone can create a token with any content. Only a successful signature check
        below shows that the key holder signed it.
      </p>
      <Field
        label="JSON Web Token (JWT)"
        value={token}
        onChange={setToken}
        rows={6}
        placeholder="eyJhbGciOi…"
      />
      {decoded && !decoded.ok && <ErrorBox message={decoded.message} />}
      {jwt && (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            <Output
              label="Header"
              value={jwt.headerJson}
              filename="jwt-header.json"
              mime="application/json"
              rows={6}
            />
            <Output
              label="Payload"
              value={jwt.payloadJson}
              filename="jwt-payload.json"
              mime="application/json"
              rows={6}
            />
          </div>
          {claims.length > 0 && (
            <div className="overflow-x-auto rounded border border-slate-300">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Time claims</caption>
                <thead className="bg-slate-100">
                  <tr>
                    <th scope="col" className="p-2">
                      Claim
                    </th>
                    <th scope="col" className="p-2">
                      Value
                    </th>
                    <th scope="col" className="p-2">
                      Time (UTC)
                    </th>
                    <th scope="col" className="p-2">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {claims.map((c) => (
                    <tr key={c.name} className="border-t border-slate-300">
                      <td className="p-2 font-mono">{c.name}</td>
                      <td className="p-2 font-mono">{String(c.raw)}</td>
                      <td className="p-2 font-mono">{c.iso ?? '-'}</td>
                      <td className="p-2">{c.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <section aria-labelledby="sig-h" className="space-y-3">
            <h2 id="sig-h" className="text-lg font-semibold">
              Signature
            </h2>
            <p>
              Algorithm: <code>{jwt.alg ?? '(none given)'}</code>
            </p>
            {none ? (
              <p role="status" className="rounded border border-red-700 bg-red-50 p-3 text-red-900">
                Unsigned token (alg "none"). It proves nothing about who created it.
              </p>
            ) : (
              <>
                <Field
                  label="Key to check the signature (optional)"
                  value={key}
                  onChange={setKey}
                  rows={5}
                  help={
                    ALG_HINT[family] ??
                    'Supported: HS, RS, PS and ES algorithms with 256, 384 or 512 bits.'
                  }
                />
                {family === 'HS' && (
                  <Check label="The secret is Base64URL encoded" checked={b64} onChange={setB64} />
                )}
                {key.trim() === '' && (
                  <p role="status" className="text-slate-700">
                    Signature not checked. Enter a key to check it.
                  </p>
                )}
                {verify && (
                  <p role="status" className={`rounded border p-3 ${tone(verify.status)}`}>
                    <strong>
                      {verify.status === 'valid'
                        ? 'Signature valid. '
                        : verify.status === 'invalid'
                          ? 'Signature invalid. '
                          : 'Cannot check. '}
                    </strong>
                    {verify.message}
                  </p>
                )}
              </>
            )}
          </section>
        </>
      )}
    </div>
  )
}
