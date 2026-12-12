// @vitest-environment node
import { createHmac, generateKeyPairSync, sign, constants } from 'node:crypto'
import { decodeJwt, timeClaims, verifyJwt } from './jwt'
import { DevError } from './errors'

const b64u = (b: Buffer | string) => Buffer.from(b).toString('base64url')
const make = (header: object, payload: object, sig = '') =>
  `${b64u(JSON.stringify(header))}.${b64u(JSON.stringify(payload))}.${sig}`

const unsignedOf = (header: object, payload: object) =>
  `${b64u(JSON.stringify(header))}.${b64u(JSON.stringify(payload))}`

// The widely published jwt.io example token (HS256, secret "your-256-bit-secret").
const JWT_IO =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c'

// RFC 7515 Appendix A.1 (HS256) test vector.
const RFC7515_A1 =
  'eyJ0eXAiOiJKV1QiLA0KICJhbGciOiJIUzI1NiJ9.eyJpc3MiOiJqb2UiLA0KICJleHAiOjEzMDA4MTkzODAsDQogImh0dHA6Ly9leGFtcGxlLmNvbS9pc19yb290Ijp0cnVlfQ.dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'
const RFC7515_A1_KEY =
  'AyM1SysPpbyDfgZld3umj1qzKObwVMkoqQ-EstJQLr_T-1qS0gZH75aKtMN3Yj0iPS4hcgUuTwjAzZr1Z9CAow'

const fail = (fn: () => unknown): string => {
  try {
    fn()
  } catch (e) {
    if (e instanceof DevError) return e.message
    throw e
  }
  throw new Error('expected failure')
}

describe('decodeJwt', () => {
  it('decodes the jwt.io sample to its known claims', () => {
    const d = decodeJwt(JWT_IO)
    expect(d.header).toEqual({ alg: 'HS256', typ: 'JWT' })
    expect(d.payload).toEqual({ sub: '1234567890', name: 'John Doe', iat: 1516239022 })
    expect(d.alg).toBe('HS256')
  })
  it('strips a Bearer prefix and whitespace/newlines', () => {
    const parts = JWT_IO.split('.')
    expect(decodeJwt(`Bearer ${parts[0]}\n.${parts[1]}\n.${parts[2]}`).payload).toMatchObject({
      name: 'John Doe',
    })
  })
  it('decodes Unicode payloads', () => {
    const d = decodeJwt(make({ alg: 'none' }, { name: '日本語 😀' }))
    expect((d.payload as { name: string }).name).toBe('日本語 😀')
  })
  it('keeps "__proto__" as data and does not pollute', () => {
    const d = decodeJwt(make({ alg: 'HS256' }, JSON.parse('{"__proto__":{"admin":true},"a":1}')))
    expect(({} as Record<string, unknown>).admin).toBeUndefined()
    expect(Object.hasOwn(d.payload as object, '__proto__')).toBe(true)
  })
  it.each([
    ['', 'Paste a JWT'],
    ['a.b', '3 parts'],
    ['a.b.c.d', '3 parts'],
    ['a.b.c.d.e', 'encrypted'],
    ['!!!.e30.', 'not valid Base64URL'],
    [`${b64u('not json')}.e30.`, 'not valid JSON'],
    [`${b64u('[1]')}.e30.`, 'must be a JSON object'],
    [`${b64u('{}')}.${b64u('{oops')}.`, 'payload is not valid JSON'],
    [`${b64u('{}')}.e30.@@@`, 'signature'],
  ])('rejects malformed token %j', (t, msg) => {
    expect(fail(() => decodeJwt(t))).toContain(msg)
  })
  it('rejects huge input', () => {
    expect(fail(() => decodeJwt('a'.repeat(100_001)))).toContain('100,000')
  })
})

describe('time claims', () => {
  const now = Date.UTC(2024, 0, 1, 0, 0, 0)
  it('shows ISO times and expiry status relative to "now"', () => {
    const c = timeClaims(
      { iat: now / 1000 - 3600, nbf: now / 1000 - 60, exp: now / 1000 - 120 },
      now,
    )
    const by = Object.fromEntries(c.map((x) => [x.name, x]))
    expect(by.exp?.iso).toBe('2023-12-31T23:58:00.000Z')
    expect(by.exp?.note).toBe('Expired 2 minutes ago.')
    expect(by.iat?.note).toBe('Issued 1 hour ago.')
    expect(by.nbf?.note).toBe('Already valid.')
    expect(timeClaims({ exp: now / 1000 + 86400 * 2 }, now)[0]?.note).toBe('Expires in 2 days.')
    expect(timeClaims({ nbf: now / 1000 + 30 }, now)[0]?.note).toContain('Not valid yet')
  })
  it('flags non-numeric / absurd values and ignores non-objects', () => {
    expect(timeClaims({ exp: '123' }, now)[0]?.iso).toBeNull()
    expect(timeClaims({ exp: 1e20 }, now)[0]?.iso).toBeNull()
    expect(timeClaims({ exp: NaN }, now)[0]?.iso).toBeNull()
    expect(timeClaims([1], now)).toEqual([])
    expect(timeClaims(null, now)).toEqual([])
    expect(timeClaims({ exp: 0 }, now)[0]?.iso).toBe('1970-01-01T00:00:00.000Z')
  })
})

describe('signature verification: HMAC', () => {
  it('jwt.io sample verifies with its secret and fails with a wrong one', async () => {
    const d = decodeJwt(JWT_IO)
    expect((await verifyJwt(d, { key: 'your-256-bit-secret' })).status).toBe('valid')
    expect((await verifyJwt(d, { key: 'your-256-bit-secreT' })).status).toBe('invalid')
  })
  it('RFC 7515 A.1 vector verifies with its base64url key', async () => {
    const d = decodeJwt(RFC7515_A1)
    expect((await verifyJwt(d, { key: RFC7515_A1_KEY, secretIsBase64Url: true })).status).toBe(
      'valid',
    )
    // The same token fails if the key is (wrongly) taken as text.
    expect((await verifyJwt(d, { key: RFC7515_A1_KEY })).status).toBe('invalid')
  })
  it.each(['256', '384', '512'])('HS%s agrees with Node crypto HMAC', async (bits) => {
    const unsigned = unsignedOf({ alg: `HS${bits}`, typ: 'JWT' }, { sub: 'x' })
    const sig = createHmac(`sha${bits}`, 'k€y').update(unsigned).digest('base64url')
    expect((await verifyJwt(decodeJwt(`${unsigned}.${sig}`), { key: 'k€y' })).status).toBe('valid')
  })
  it('a tampered payload fails verification', async () => {
    const parts = JWT_IO.split('.')
    const forged = `${parts[0]}.${b64u(JSON.stringify({ sub: '1234567890', name: 'Admin', iat: 1516239022 }))}.${parts[2]}`
    expect((await verifyJwt(decodeJwt(forged), { key: 'your-256-bit-secret' })).status).toBe(
      'invalid',
    )
  })
  it('a truncated or empty signature is invalid, not valid', async () => {
    const parts = JWT_IO.split('.')
    expect(
      (
        await verifyJwt(decodeJwt(`${parts[0]}.${parts[1]}.${(parts[2] as string).slice(0, 10)}`), {
          key: 'your-256-bit-secret',
        })
      ).status,
    ).toBe('invalid')
    expect(
      (await verifyJwt(decodeJwt(`${parts[0]}.${parts[1]}.`), { key: 'your-256-bit-secret' }))
        .status,
    ).toBe('invalid')
  })
})

describe('signature verification: alg none and confusion', () => {
  it('alg none is reported as unsigned and never valid, whatever the key', async () => {
    for (const alg of ['none', 'None', 'NONE']) {
      const d = decodeJwt(make({ alg }, { a: 1 }))
      expect((await verifyJwt(d, { key: '' })).status).toBe('unsigned')
      expect((await verifyJwt(d, { key: 'x' })).status).toBe('unsigned')
    }
  })
  it('an HS256 token is not checked against a public key (no algorithm confusion)', async () => {
    const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
    const pem = publicKey.export({ type: 'spki', format: 'pem' }) as string
    const d = decodeJwt(JWT_IO)
    const r = await verifyJwt(d, { key: pem })
    expect(r.status).toBe('error')
  })
  it('missing alg, unknown alg and missing key give errors, not a pass', async () => {
    expect((await verifyJwt(decodeJwt(make({}, {})), { key: 'x' })).status).toBe('error')
    expect((await verifyJwt(decodeJwt(make({ alg: 'EdDSA' }, {})), { key: 'x' })).status).toBe(
      'unsupported',
    )
    expect((await verifyJwt(decodeJwt(make({ alg: 'HS256' }, {})), { key: ' ' })).status).toBe(
      'error',
    )
  })
})

describe('signature verification: asymmetric, signed by Node crypto (independent signer)', () => {
  const sign256 = (alg: string, input: string, priv: Parameters<typeof sign>[2]) =>
    sign(alg, Buffer.from(input), priv).toString('base64url')

  it.each([
    ['RS256', 'sha256'],
    ['RS384', 'sha384'],
    ['RS512', 'sha512'],
  ])('%s with a PEM public key', async (alg, hash) => {
    const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
    const unsigned = unsignedOf({ alg, typ: 'JWT' }, { sub: 'rsa' })
    const token = `${unsigned}.${sign256(hash, unsigned, privateKey)}`
    const pem = publicKey.export({ type: 'spki', format: 'pem' }) as string
    expect((await verifyJwt(decodeJwt(token), { key: pem })).status).toBe('valid')
    const other = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({
      type: 'spki',
      format: 'pem',
    }) as string
    expect((await verifyJwt(decodeJwt(token), { key: other })).status).toBe('invalid')
  })

  it('PS256 with a JWK public key', async () => {
    const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
    const unsigned = unsignedOf({ alg: 'PS256' }, { sub: 'pss' })
    const sig = sign('sha256', Buffer.from(unsigned), {
      key: privateKey,
      padding: constants.RSA_PKCS1_PSS_PADDING,
      saltLength: 32,
    }).toString('base64url')
    const jwk = JSON.stringify(publicKey.export({ format: 'jwk' }))
    expect((await verifyJwt(decodeJwt(`${unsigned}.${sig}`), { key: jwk })).status).toBe('valid')
  })

  it.each([
    ['ES256', 'prime256v1', 'sha256'],
    ['ES384', 'secp384r1', 'sha384'],
    ['ES512', 'secp521r1', 'sha512'],
  ])('%s (raw r||s signature) with PEM and JWK', async (alg, curve, hash) => {
    const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: curve })
    const unsigned = unsignedOf({ alg }, { sub: 'ec' })
    const sig = sign(hash, Buffer.from(unsigned), {
      key: privateKey,
      dsaEncoding: 'ieee-p1363',
    }).toString('base64url')
    const token = `${unsigned}.${sig}`
    const pem = publicKey.export({ type: 'spki', format: 'pem' }) as string
    expect((await verifyJwt(decodeJwt(token), { key: pem })).status).toBe('valid')
    expect(
      (
        await verifyJwt(decodeJwt(token), {
          key: JSON.stringify(publicKey.export({ format: 'jwk' })),
        })
      ).status,
    ).toBe('valid')
    // flip one signature bit
    const bad = Buffer.from(sig, 'base64url')
    bad[0] = (bad[0] ?? 0) ^ 1
    expect(
      (await verifyJwt(decodeJwt(`${unsigned}.${bad.toString('base64url')}`), { key: pem })).status,
    ).toBe('invalid')
  })

  it('refuses private keys and mismatched key types', async () => {
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 })
    const ec = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
    const d = decodeJwt(make({ alg: 'RS256' }, {}))
    const priv = rsa.privateKey.export({ type: 'pkcs8', format: 'pem' }) as string
    expect((await verifyJwt(d, { key: priv })).message).toContain('PUBLIC key only')
    expect(
      (await verifyJwt(d, { key: JSON.stringify(rsa.privateKey.export({ format: 'jwk' })) }))
        .message,
    ).toContain('PUBLIC key only')
    expect(
      (await verifyJwt(d, { key: JSON.stringify(ec.publicKey.export({ format: 'jwk' })) })).message,
    ).toContain('does not match')
    expect((await verifyJwt(d, { key: 'not a key' })).status).toBe('error')
    expect((await verifyJwt(d, { key: '{bad json' })).status).toBe('error')
    const es = decodeJwt(make({ alg: 'ES256' }, {}))
    expect(
      (
        await verifyJwt(es, {
          key: rsa.publicKey.export({ type: 'spki', format: 'pem' }) as string,
        })
      ).status,
    ).toBe('error')
  })
})
