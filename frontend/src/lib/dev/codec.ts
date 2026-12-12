import { assertTextSize, DevError } from './errors'

// ---------- Base64 ----------

const utf8 = new TextEncoder()

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x2000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x2000))
  return btoa(bin)
}

export function encodeBase64(
  text: string,
  o: { urlSafe?: boolean; padding?: boolean; lineLength?: number } = {},
): string {
  assertTextSize(text)
  let out = bytesToBase64(utf8.encode(text))
  if (o.urlSafe) out = out.replace(/\+/g, '-').replace(/\//g, '_')
  if (o.padding === false) out = out.replace(/=+$/, '')
  if (o.lineLength && o.lineLength > 0)
    out = (out.match(new RegExp(`.{1,${o.lineLength}}`, 'g')) ?? []).join('\n')
  return out
}

export interface Base64Decoded {
  bytes: Uint8Array
  /** UTF-8 text, or null when the bytes are not valid UTF-8 (binary data). */
  text: string | null
  warnings: string[]
}

/** Accepts the standard and URL-safe alphabets, missing padding, whitespace and a data: URI prefix. */
export function decodeBase64(input: string): Base64Decoded {
  assertTextSize(input)
  const warnings: string[] = []
  let s = input.trim()
  const uri = /^data:[^,]*;base64,/i.exec(s)
  if (uri) {
    s = s.slice(uri[0].length)
    warnings.push('The "data:" prefix was removed.')
  }
  s = s.replace(/\s+/g, '')
  if (s === '') throw new DevError('Enter some Base64 text.')
  const bad = /[^A-Za-z0-9+/_=-]/.exec(s)
  if (bad)
    throw new DevError(`"${bad[0]}" is not a valid Base64 character (position ${bad.index + 1}).`)
  if (/[+/]/.test(s) && /[-_]/.test(s))
    throw new DevError('The text mixes the standard (+ /) and URL-safe (- _) alphabets.')
  s = s.replace(/-/g, '+').replace(/_/g, '/')
  const m = /^([A-Za-z0-9+/]*)(={0,2})$/.exec(s)
  if (!m) throw new DevError('"=" padding can only appear at the end.')
  const body = m[1] as string
  const pad = m[2] as string
  if (body.length % 4 === 1)
    throw new DevError('The length is not valid for Base64 (a character is missing).')
  if (pad === '' && body.length % 4 !== 0) warnings.push('Padding ("=") was missing and was added.')
  else if (pad !== '' && (body.length + pad.length) % 4 !== 0)
    throw new DevError('The "=" padding does not match the length.')
  const padded = body + '='.repeat((4 - (body.length % 4)) % 4)
  let bin: string
  try {
    bin = atob(padded)
  } catch {
    throw new DevError('This is not valid Base64.')
  }
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
  let text: string | null = null
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    warnings.push(
      'The decoded data is not valid UTF-8 text, so it is probably binary. You can download it.',
    )
  }
  return { bytes, text, warnings }
}

// ---------- URL encoding ----------

export type UrlMode = 'component' | 'uri' | 'form'

export function urlEncode(text: string, mode: UrlMode = 'component'): string {
  assertTextSize(text)
  try {
    if (mode === 'uri') return encodeURI(text)
    const c = encodeURIComponent(text)
    // application/x-www-form-urlencoded (WHATWG): only * - . _ and alphanumerics stay; space becomes +.
    return mode === 'form'
      ? c
          .replace(/[!'()~]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`)
          .replace(/%20/g, '+')
      : c
  } catch {
    throw new DevError('The text contains an unpaired surrogate character that cannot be encoded.')
  }
}

export function urlDecode(text: string, mode: UrlMode = 'component'): string {
  assertTextSize(text)
  try {
    if (mode === 'uri') return decodeURI(text)
    return decodeURIComponent(mode === 'form' ? text.replace(/\+/g, ' ') : text)
  } catch {
    throw new DevError(
      'Invalid percent-encoding: a "%" must be followed by two hex digits and form valid UTF-8.',
    )
  }
}
