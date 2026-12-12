import { DevError } from './errors'
import { digest, toHex, type Algorithm } from './hash'

export const HEX_LENGTH: Record<number, Algorithm> = {
  40: 'SHA-1',
  64: 'SHA-256',
  96: 'SHA-384',
  128: 'SHA-512',
}
export const WEAK: Algorithm[] = ['SHA-1']

export interface Expected {
  hex: string
  /** Algorithm named in the text (sha256sum style prefix such as "SHA256:" or "SHA256 (file) = ...") or implied by length. */
  algorithm: Algorithm | null
  filename: string | null
}

const NAME: Record<string, Algorithm> = {
  sha1: 'SHA-1',
  sha256: 'SHA-256',
  sha384: 'SHA-384',
  sha512: 'SHA-512',
}

/**
 * Accepts a bare hash (any case, spaces or colons between bytes allowed), a "sha256:HASH" prefix, the GNU format
 * "HASH  filename" / "HASH *filename", or the BSD format "SHA256 (filename) = HASH". Only the first line is used.
 */
export function parseExpected(text: string): Expected {
  const line = text.split(/\r?\n/).find((l) => l.trim() !== '')
  if (!line) throw new DevError('Paste the checksum you want to compare with.')
  let s = line.trim()
  let algorithm: Algorithm | null = null
  let filename: string | null = null
  const bsd = /^(SHA-?(?:1|256|384|512))\s*\((.*)\)\s*=\s*([0-9a-fA-F\s:]+)$/i.exec(s)
  if (bsd) {
    algorithm = NAME[(bsd[1] as string).replace('-', '').toLowerCase()] ?? null
    filename = bsd[2] as string
    s = bsd[3] as string
  } else {
    const pre = /^(sha-?(?:1|256|384|512))\s*[:=]\s*(.*)$/i.exec(s)
    if (pre) {
      algorithm = NAME[(pre[1] as string).replace('-', '').toLowerCase()] ?? null
      s = pre[2] as string
    }
    const gnu = /^([0-9a-fA-F\s:]+?)\s+\*?(\S.*)$/.exec(s)
    if (gnu && /^[0-9a-fA-F]{40,128}$/.test((gnu[1] as string).replace(/[\s:]/g, ''))) {
      s = gnu[1] as string
      filename = gnu[2] as string
    }
  }
  const hex = s.replace(/[\s:]/g, '').toLowerCase()
  if (!/^[0-9a-f]+$/.test(hex))
    throw new DevError('A checksum contains only the digits 0-9 and letters a-f.')
  const implied = HEX_LENGTH[hex.length]
  if (!implied)
    throw new DevError(
      `That is ${hex.length} hex digits. SHA-1 has 40, SHA-256 64, SHA-384 96 and SHA-512 128.`,
    )
  if (algorithm && algorithm !== implied)
    throw new DevError(`The text says ${algorithm} but the length of the checksum fits ${implied}.`)
  return { hex, algorithm: algorithm ?? implied, filename }
}

export interface Verdict {
  algorithm: Algorithm
  actual: string
  expected: string
  match: boolean
  weak: boolean
}

export async function verifyBytes(data: Uint8Array, expectedText: string): Promise<Verdict> {
  const e = parseExpected(expectedText)
  const algorithm = e.algorithm as Algorithm
  const actual = toHex(await digest(algorithm, data))
  return {
    algorithm,
    actual,
    expected: e.hex,
    match: actual === e.hex,
    weak: WEAK.includes(algorithm),
  }
}
