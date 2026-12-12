import { DevError } from './errors'

/** JSON Web Token decoding (RFC 7519) and optional signature verification with Web Crypto (RFC 7515). */

export interface DecodedJwt {
  header: Record<string, unknown>
  payload: unknown
  headerJson: string
  payloadJson: string
  signature: Uint8Array
  signingInput: string
  alg: string | null
}

const utf8 = new TextDecoder('utf-8', { fatal: true })

export function base64UrlToBytes(s: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new DevError('Contains characters that are not Base64URL.')
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/')
  if (b64.length % 4 === 1) throw new DevError('Has an impossible Base64URL length.')
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

function parseJson(part: string, name: string): unknown {
  let text: string
  try {
    text = utf8.decode(base64UrlToBytes(part))
  } catch (e) {
    throw new DevError(
      `The ${name} is not valid Base64URL text. ${e instanceof DevError ? e.message : ''}`.trim(),
    )
  }
  try {
    return JSON.parse(text)
  } catch {
    throw new DevError(`The ${name} is not valid JSON.`)
  }
}

export function decodeJwt(input: string): DecodedJwt {
  let token = input
    .trim()
    .replace(/^bearer\s+/i, '')
    .replace(/\s+/g, '')
  if (token === '') throw new DevError('Paste a JWT to decode it.')
  if (token.length > 100_000) throw new DevError('This token is longer than 100,000 characters.')
  const parts = token.split('.')
  if (parts.length === 5)
    throw new DevError(
      'This looks like an encrypted token (JWE, 5 parts). Only signed tokens (3 parts) can be decoded.',
    )
  if (parts.length !== 3)
    throw new DevError(`A JWT has 3 parts separated by dots; this has ${parts.length}.`)
  const [h, p, s] = parts as [string, string, string]
  const header = parseJson(h, 'header')
  if (typeof header !== 'object' || header === null || Array.isArray(header))
    throw new DevError('The header must be a JSON object.')
  const payload = parseJson(p, 'payload')
  let signature: Uint8Array
  try {
    signature = base64UrlToBytes(s)
  } catch {
    throw new DevError('The signature is not valid Base64URL text.')
  }
  token = `${h}.${p}`
  const alg = (header as Record<string, unknown>).alg
  return {
    header: header as Record<string, unknown>,
    payload,
    headerJson: JSON.stringify(header, null, 2),
    payloadJson: JSON.stringify(payload, null, 2),
    signature,
    signingInput: token,
    alg: typeof alg === 'string' ? alg : null,
  }
}

// ---------- time claims ----------

export interface TimeClaim {
  name: 'exp' | 'iat' | 'nbf'
  raw: unknown
  iso: string | null
  note: string
}

function ago(seconds: number): string {
  const a = Math.abs(seconds)
  const units: [number, string][] = [
    [86400, 'day'],
    [3600, 'hour'],
    [60, 'minute'],
    [1, 'second'],
  ]
  for (const [n, u] of units)
    if (a >= n) return `${Math.floor(a / n)} ${u}${Math.floor(a / n) === 1 ? '' : 's'}`
  return '0 seconds'
}

/** exp/iat/nbf are NumericDate values (seconds since the Unix epoch, RFC 7519 section 2). */
export function timeClaims(payload: unknown, nowMs = Date.now()): TimeClaim[] {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) return []
  const out: TimeClaim[] = []
  const now = Math.floor(nowMs / 1000)
  for (const name of ['iat', 'nbf', 'exp'] as const) {
    if (!Object.hasOwn(payload, name)) continue
    const raw = (payload as Record<string, unknown>)[name]
    if (typeof raw !== 'number' || !Number.isFinite(raw) || Math.abs(raw * 1000) > 8.64e15) {
      out.push({ name, raw, iso: null, note: 'Not a valid NumericDate (seconds since 1970).' })
      continue
    }
    const iso = new Date(raw * 1000).toISOString()
    let note = ''
    if (name === 'exp')
      note = raw <= now ? `Expired ${ago(now - raw)} ago.` : `Expires in ${ago(raw - now)}.`
    if (name === 'nbf')
      note = raw > now ? `Not valid yet (starts in ${ago(raw - now)}).` : 'Already valid.'
    if (name === 'iat') note = raw > now ? 'Issued in the future.' : `Issued ${ago(now - raw)} ago.`
    out.push({ name, raw, iso, note })
  }
  return out
}

// ---------- signature verification ----------

export type VerifyStatus = 'valid' | 'invalid' | 'unsigned' | 'unsupported' | 'error'
export interface VerifyResult {
  status: VerifyStatus
  message: string
}

const HASH: Record<string, string> = { '256': 'SHA-256', '384': 'SHA-384', '512': 'SHA-512' }
const CURVE: Record<string, string> = { ES256: 'P-256', ES384: 'P-384', ES512: 'P-521' }

function pemToDer(pem: string): Uint8Array | null {
  const m = /-----BEGIN PUBLIC KEY-----([\s\S]*?)-----END PUBLIC KEY-----/.exec(pem)
  if (!m) return null
  const b64 = (m[1] as string).replace(/\s+/g, '')
  try {
    return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
  } catch {
    return null
  }
}

export interface VerifyKeyInput {
  /** HS*: the shared secret. RS/PS/ES*: a PEM "PUBLIC KEY" block or a public JWK (JSON). */
  key: string
  /** HS*: the secret is given as Base64URL instead of plain text. */
  secretIsBase64Url?: boolean
}

export async function verifyJwt(jwt: DecodedJwt, k: VerifyKeyInput): Promise<VerifyResult> {
  const alg = jwt.alg
  if (alg === null) return { status: 'error', message: 'The header has no "alg" value.' }
  if (alg.toLowerCase() === 'none')
    return {
      status: 'unsigned',
      message:
        'This token is unsigned (alg "none"). Anyone can create such a token, so it proves nothing.',
    }
  const subtle = globalThis.crypto?.subtle
  if (!subtle)
    return {
      status: 'error',
      message: 'Signature checking needs a secure page (https:// or localhost).',
    }
  const m = /^(HS|RS|PS|ES)(256|384|512)$/.exec(alg)
  if (!m)
    return {
      status: 'unsupported',
      message: `The algorithm "${alg}" is not supported by this tool.`,
    }
  const family = m[1] as string
  const hash = HASH[m[2] as string] as string
  const data = new TextEncoder().encode(jwt.signingInput)
  const key = k.key.trim()
  if (key === '') return { status: 'error', message: 'Enter the key to check the signature.' }
  try {
    let cryptoKey: CryptoKey
    let algo: AlgorithmIdentifier | RsaPssParams | EcdsaParams
    if (family === 'HS') {
      if (key.startsWith('-----BEGIN') || key.startsWith('{'))
        return { status: 'error', message: `${alg} uses a shared secret, not a public key or JWK.` }
      const raw = k.secretIsBase64Url ? base64UrlToBytes(key) : new TextEncoder().encode(k.key)
      cryptoKey = await subtle.importKey(
        'raw',
        raw as BufferSource,
        { name: 'HMAC', hash },
        false,
        ['verify'],
      )
      algo = 'HMAC'
    } else {
      const name = family === 'RS' ? 'RSASSA-PKCS1-v1_5' : family === 'PS' ? 'RSA-PSS' : 'ECDSA'
      const params = family === 'ES' ? { name, namedCurve: CURVE[alg] as string } : { name, hash }
      if (key.startsWith('{')) {
        const jwk = JSON.parse(key) as JsonWebKey
        if (jwk.d || jwk.p || jwk.q)
          return { status: 'error', message: 'Paste the PUBLIC key only, never a private key.' }
        if ((family === 'ES') !== (jwk.kty === 'EC') || (family !== 'ES' && jwk.kty !== 'RSA'))
          return { status: 'error', message: `The key type does not match ${alg}.` }
        cryptoKey = await subtle.importKey('jwk', jwk, params, false, ['verify'])
      } else {
        if (/PRIVATE KEY/.test(key))
          return { status: 'error', message: 'Paste the PUBLIC key only, never a private key.' }
        const der = pemToDer(key)
        if (!der)
          return {
            status: 'error',
            message: 'Expected a PEM public key ("-----BEGIN PUBLIC KEY-----") or a JWK.',
          }
        cryptoKey = await subtle.importKey('spki', der as BufferSource, params, false, ['verify'])
      }
      algo =
        family === 'PS'
          ? { name, saltLength: Number(m[2]) / 8 }
          : family === 'ES'
            ? { name, hash }
            : { name }
    }
    const ok = await subtle.verify(
      algo,
      cryptoKey,
      jwt.signature as BufferSource,
      data as BufferSource,
    )
    return ok
      ? {
          status: 'valid',
          message:
            'The signature is valid for this key. This does not check the claims (exp, aud, iss).',
        }
      : { status: 'invalid', message: 'The signature does NOT match this key and token.' }
  } catch (e) {
    if (e instanceof DevError) return { status: 'error', message: e.message }
    return {
      status: 'error',
      message: 'The key could not be used. Check its format and that it matches the algorithm.',
    }
  }
}
