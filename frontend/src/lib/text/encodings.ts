import { assertTextSize, DevError } from '../dev/errors'

const enc = new TextEncoder()
const dec = new TextDecoder('utf-8', { fatal: true })

export interface ByteFormat {
  /** Text between bytes. */
  separator: string
  upper?: boolean
  /** Prefix each byte with 0x (hex only). */
  prefix?: boolean
}

/** UTF-8 bytes of the text as hex pairs. */
export function textToHex(text: string, o: ByteFormat = { separator: ' ' }): string {
  assertTextSize(text)
  return Array.from(enc.encode(text), (b) => {
    const h = b.toString(16).padStart(2, '0')
    return (o.prefix ? '0x' : '') + (o.upper ? h.toUpperCase() : h)
  }).join(o.separator)
}

/** UTF-8 bytes of the text as groups of 8 bits. */
export function textToBinary(text: string, separator = ' '): string {
  assertTextSize(text)
  return Array.from(enc.encode(text), (b) => b.toString(2).padStart(8, '0')).join(separator)
}

function utf8(bytes: Uint8Array): string {
  try {
    return dec.decode(bytes)
  } catch {
    throw new DevError(
      'These bytes are not valid UTF-8 text, so they cannot be shown as text. They may be binary data or use another encoding.',
    )
  }
}

/** Reads hex digits (spaces, commas, colons, 0x prefixes and newlines are ignored) as UTF-8 text. */
export function hexToText(input: string): string {
  assertTextSize(input)
  const cleaned = input.replace(/0x/gi, ' ').replace(/[\s,:;-]+/g, '')
  if (cleaned === '') throw new DevError('Enter hex digits such as 48 65 6c 6c 6f.')
  const bad = /[^0-9a-fA-F]/.exec(cleaned)
  if (bad) throw new DevError(`"${bad[0]}" is not a hex digit (use 0-9 and a-f).`)
  if (cleaned.length % 2 !== 0)
    throw new DevError(
      'There is an odd number of hex digits. Each byte needs two (for example 0a, not a).',
    )
  const bytes = new Uint8Array(cleaned.length / 2)
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(cleaned.slice(i * 2, i * 2 + 2), 16)
  return utf8(bytes)
}

/** Reads groups of 8 bits (spaces, commas and newlines ignored) as UTF-8 text. */
export function binaryToText(input: string): string {
  assertTextSize(input)
  const cleaned = input.replace(/[\s,]+/g, '')
  if (cleaned === '') throw new DevError('Enter binary digits such as 01001000 01101001.')
  const bad = /[^01]/.exec(cleaned)
  if (bad) throw new DevError(`"${bad[0]}" is not a binary digit (use only 0 and 1).`)
  if (cleaned.length % 8 !== 0)
    throw new DevError(
      `The input has ${cleaned.length} bits. A whole number of bytes needs a multiple of 8.`,
    )
  const bytes = new Uint8Array(cleaned.length / 8)
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(cleaned.slice(i * 8, i * 8 + 8), 2)
  return utf8(bytes)
}
