import { DevError } from './errors'

export const ALGORITHMS = ['SHA-256', 'SHA-1', 'SHA-384', 'SHA-512'] as const
export type Algorithm = (typeof ALGORITHMS)[number]

export const toHex = (b: Uint8Array, upper = false) => {
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
  return upper ? h.toUpperCase() : h
}

export async function digest(algorithm: Algorithm, data: Uint8Array): Promise<Uint8Array> {
  const subtle = globalThis.crypto?.subtle
  if (!subtle)
    throw new DevError(
      'Hashing needs a secure page (https:// or localhost). This page was opened over plain http, where the browser disables it.',
    )
  return new Uint8Array(await subtle.digest(algorithm, data as BufferSource))
}

/** SHA digest of UTF-8 text, or of raw bytes. Returns lowercase hex per algorithm. */
export async function hashAll(data: Uint8Array): Promise<Record<Algorithm, string>> {
  const out = {} as Record<Algorithm, string>
  for (const a of ALGORITHMS) out[a] = toHex(await digest(a, data))
  return out
}

export const utf8Bytes = (text: string) => new TextEncoder().encode(text)
