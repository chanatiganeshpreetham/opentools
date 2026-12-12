import { DevError } from '../dev/errors'
import { bytesToBase64, decodeBase64 } from '../dev/codec'

/** Largest file turned into Base64 here. Base64 is 4/3 the size, and the text sits in memory. */
export const MAX_DATA_URI_BYTES = 20 * 1024 * 1024

export type SniffedMime =
  | 'image/png'
  | 'image/jpeg'
  | 'image/gif'
  | 'image/webp'
  | 'image/bmp'
  | 'image/x-icon'
  | 'image/avif'
  | 'image/svg+xml'

const ascii = (b: Uint8Array, s: number, e: number) =>
  String.fromCharCode(...Array.from(b.subarray(s, e)))

/** Identifies an image by its first bytes (never by file name). Returns null when it is not a known image. */
export function sniffImageMime(b: Uint8Array): SniffedMime | null {
  if (b.length >= 8 && b[0] === 0x89 && ascii(b, 1, 4) === 'PNG') return 'image/png'
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  if (b.length >= 6 && /^GIF8[79]a$/.test(ascii(b, 0, 6))) return 'image/gif'
  if (b.length >= 12 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') return 'image/webp'
  if (b.length >= 26 && ascii(b, 0, 2) === 'BM') return 'image/bmp'
  if (b.length >= 6 && b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) return 'image/x-icon'
  if (b.length >= 12 && ascii(b, 4, 8) === 'ftyp' && /^avi[fs]$/.test(ascii(b, 8, 12)))
    return 'image/avif'
  const head = new TextDecoder().decode(b.subarray(0, 4096)).replace(/^\uFEFF/, '')
  if (
    /^\s*(<\?xml[^>]*\?>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE\s+svg[^>]*>\s*)?<svg[\s>]/i.test(head)
  )
    return 'image/svg+xml'
  return null
}

export interface EncodedImage {
  mime: SniffedMime
  base64: string
  dataUri: string
  bytes: number
}

export function encodeImage(bytes: Uint8Array, name = 'the file'): EncodedImage {
  if (bytes.length === 0) throw new DevError(`${name} is empty.`)
  if (bytes.length > MAX_DATA_URI_BYTES)
    throw new DevError(
      `${name} is larger than ${MAX_DATA_URI_BYTES / 1024 / 1024} MB. Base64 makes files a third bigger, so very large images are not practical as text.`,
    )
  const mime = sniffImageMime(bytes)
  if (!mime)
    throw new DevError(
      `${name} is not a recognised image (PNG, JPEG, GIF, WebP, BMP, ICO, AVIF or SVG). The type is read from the file contents, not the file name.`,
    )
  const base64 = bytesToBase64(bytes)
  return { mime, base64, dataUri: `data:${mime};base64,${base64}`, bytes: bytes.length }
}

export const asCssUrl = (dataUri: string) => `url("${dataUri}")`
export const asHtmlImg = (dataUri: string, alt = '') =>
  `<img src="${dataUri}" alt="${alt.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}">`
export const asMarkdownImg = (dataUri: string, alt = 'image') =>
  `![${alt.replace(/[[\]\\]/g, '\\$&')}](${dataUri})`

export interface ParsedImageText {
  mime: SniffedMime
  /** The type written in the text, which may differ from the real type. */
  declaredMime: string | null
  bytes: Uint8Array
  warnings: string[]
}

/** Percent-decodes to bytes (not to a string), as the data: URL standard does. */
function percentDecode(s: string): Uint8Array {
  const out: number[] = []
  const enc = new TextEncoder()
  for (let i = 0; i < s.length; i++) {
    const c = s[i] as string
    if (c === '%' && /^[0-9a-fA-F]{2}$/.test(s.slice(i + 1, i + 3))) {
      out.push(parseInt(s.slice(i + 1, i + 3), 16))
      i += 2
    } else {
      const cp = s.codePointAt(i) as number
      if (cp > 0xffff) i++
      out.push(...enc.encode(String.fromCodePoint(cp)))
    }
  }
  return Uint8Array.from(out)
}

/**
 * Accepts a data URI (Base64 or percent-encoded), the text of a CSS url(...), an HTML/Markdown image
 * that contains one, or plain Base64. Returns the real bytes, identified by their contents.
 */
export function parseImageText(input: string): ParsedImageText {
  const text = input.trim()
  if (text === '') throw new DevError('Paste a data URI or Base64 text.')
  const warnings: string[] = []
  const hit = /data:([^,"'()<>\s]*),/i.exec(text)
  let bytes: Uint8Array
  let declared: string | null = null
  if (hit) {
    const meta = hit[1] as string
    const isB64 = /;base64$/i.test(meta)
    declared =
      meta
        .replace(/;base64$/i, '')
        .split(';')[0]
        ?.toLowerCase() || null
    const rest = text.slice((hit.index ?? 0) + hit[0].length)
    const end = rest.search(/["')<>\s]/)
    const payload = end < 0 ? rest : rest.slice(0, end)
    if (payload === '') throw new DevError('The data URI has no data after the comma.')
    if (isB64) {
      const d = decodeBase64(payload)
      bytes = d.bytes
      warnings.push(...d.warnings)
    } else bytes = percentDecode(payload)
  } else {
    const d = decodeBase64(text)
    bytes = d.bytes
    warnings.push(...d.warnings)
  }
  const mime = sniffImageMime(bytes)
  if (!mime)
    throw new DevError(
      'The decoded data is not a recognised image (PNG, JPEG, GIF, WebP, BMP, ICO, AVIF or SVG).',
    )
  if (declared && declared !== mime)
    warnings.push(
      `The text says "${declared}" but the data is really ${mime}. The real type is used.`,
    )
  return { mime, declaredMime: declared, bytes, warnings }
}

export const EXT_FOR: Record<SniffedMime, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/bmp': 'bmp',
  'image/x-icon': 'ico',
  'image/avif': 'avif',
  'image/svg+xml': 'svg',
}
