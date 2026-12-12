import { DevError } from './errors'
import { toHex, utf8Bytes } from './hash'

export const HMAC_ALGORITHMS = ['SHA-256', 'SHA-384', 'SHA-512', 'SHA-1'] as const
export type HmacAlgorithm = (typeof HMAC_ALGORITHMS)[number]
export type KeyFormat = 'text' | 'hex' | 'base64'

export function parseHex(s: string): Uint8Array {
  const t = s.replace(/\s+/g, '').replace(/^0x/i, '')
  if (!/^[0-9a-fA-F]*$/.test(t))
    throw new DevError('The key is not valid hex. Use only 0-9 and a-f.')
  if (t.length % 2) throw new DevError('The hex key has an odd number of digits.')
  return Uint8Array.from(t.match(/../g) ?? [], (h) => parseInt(h, 16))
}

export function parseBase64(s: string): Uint8Array {
  const t = s.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/')
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(t) || t.replace(/=+$/, '').length % 4 === 1)
    throw new DevError('The key is not valid Base64.')
  try {
    const bin = atob(t)
    return Uint8Array.from(bin, (c) => c.charCodeAt(0))
  } catch {
    throw new DevError('The key is not valid Base64.')
  }
}

export function keyBytes(key: string, format: KeyFormat): Uint8Array {
  return format === 'text' ? utf8Bytes(key) : format === 'hex' ? parseHex(key) : parseBase64(key)
}

/**
 * HMAC via Web Crypto. Web Crypto refuses a zero-length key; HMAC zero-pads keys to the block size, so a single
 * 0x00 byte gives the identical result and is used for an empty key.
 */
export async function hmac(
  algorithm: HmacAlgorithm,
  key: Uint8Array,
  data: Uint8Array,
): Promise<Uint8Array> {
  const subtle = globalThis.crypto?.subtle
  if (!subtle)
    throw new DevError(
      'HMAC needs a secure page (https:// or localhost). This page was opened over plain http, where the browser disables it.',
    )
  const k = await subtle.importKey(
    'raw',
    (key.length === 0 ? new Uint8Array(1) : key) as BufferSource,
    { name: 'HMAC', hash: algorithm },
    false,
    ['sign'],
  )
  return new Uint8Array(await subtle.sign('HMAC', k, data as BufferSource))
}

export const toBase64 = (b: Uint8Array) => btoa(String.fromCharCode(...b))
export { toHex }
