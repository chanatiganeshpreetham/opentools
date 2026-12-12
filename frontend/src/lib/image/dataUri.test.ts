// @vitest-environment node
import fx from './datauri.fixtures.json'
import { DevError } from '../dev/errors'
import {
  asCssUrl,
  asHtmlImg,
  asMarkdownImg,
  encodeImage,
  MAX_DATA_URI_BYTES,
  parseImageText,
  sniffImageMime,
} from './dataUri'

const fromHex = (h: string) => Uint8Array.from(h.match(/../g)?.map((x) => parseInt(x, 16)) ?? [])
const fails = (fn: () => unknown): string => {
  try {
    fn()
  } catch (e) {
    if (e instanceof DevError) return e.message
    throw e
  }
  throw new Error('expected a DevError')
}

describe('image <-> Base64 / data URI (oracle: Python base64 and urllib.parse.quote_from_bytes)', () => {
  it('has 60 fixtures over 5 formats', () => {
    expect(fx.cases).toHaveLength(60)
  })
  it('encodes to the same Base64 and data URI, and sniffs the real type', () => {
    for (const c of fx.cases) {
      const bytes = fromHex(c.hex)
      const e = encodeImage(bytes)
      expect(e.base64, c.mime).toBe(c.b64)
      expect(e.mime).toBe(c.mime)
      expect(e.dataUri).toBe(`data:${c.mime};base64,${c.b64}`)
      expect(e.bytes).toBe(bytes.length)
    }
  })
  it('decodes Base64 data URIs, percent-encoded data URIs and bare Base64 back to the same bytes', () => {
    for (const c of fx.cases) {
      const want = Array.from(fromHex(c.hex))
      expect(Array.from(parseImageText(`data:${c.mime};base64,${c.b64}`).bytes)).toEqual(want)
      expect(Array.from(parseImageText(`data:${c.mime},${c.pct}`).bytes)).toEqual(want)
      expect(Array.from(parseImageText(c.b64).bytes)).toEqual(want)
      expect(Array.from(parseImageText(`  ${c.b64.replace(/(.{20})/g, '$1\n')}  `).bytes)).toEqual(
        want,
      )
    }
  })
  it('finds the data URI inside CSS, HTML and Markdown wrappers', () => {
    const c = fx.cases[3] as (typeof fx.cases)[number]
    const uri = encodeImage(fromHex(c.hex)).dataUri
    for (const wrapped of [
      asCssUrl(uri),
      asHtmlImg(uri, 'a "b"'),
      asMarkdownImg(uri, 'x[y]'),
      `background: ${asCssUrl(uri)};`,
    ])
      expect(Array.from(parseImageText(wrapped).bytes), wrapped.slice(0, 30)).toEqual(
        Array.from(fromHex(c.hex)),
      )
    expect(asHtmlImg('data:x', 'a&"')).toBe('<img src="data:x" alt="a&amp;&quot;">')
    expect(asMarkdownImg('data:x', 'x[y]')).toBe('![x\\[y\\]](data:x)')
  })
  it('warns when the declared type is wrong and uses the real one', () => {
    const c = fx.cases[0] as (typeof fx.cases)[number]
    const r = parseImageText(`data:image/jpeg;base64,${c.b64}`)
    expect(r.mime).toBe(c.mime)
    expect(r.warnings.join(' ')).toContain('really')
  })
  it('recognises SVG text, with and without an XML header', () => {
    const svg = (s: string) => new TextEncoder().encode(s)
    expect(sniffImageMime(svg('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBe('image/svg+xml')
    expect(sniffImageMime(svg('<?xml version="1.0"?>\n<!-- c -->\n<svg width="1"/>'))).toBe(
      'image/svg+xml',
    )
    expect(sniffImageMime(svg('<html><svg></svg></html>'))).toBeNull()
    const uri = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"/>')}`
    expect(parseImageText(uri).mime).toBe('image/svg+xml')
    expect(new TextDecoder().decode(parseImageText(uri).bytes)).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg"/>',
    )
  })
  it('refuses empty, unrecognised, oversized and malformed input with a reason', () => {
    expect(fails(() => encodeImage(new Uint8Array()))).toContain('empty')
    expect(fails(() => encodeImage(new TextEncoder().encode('hello world')))).toContain(
      'not a recognised image',
    )
    const big = new Uint8Array(MAX_DATA_URI_BYTES + 1)
    big.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    expect(fails(() => encodeImage(big))).toContain('larger than 20 MB')
    expect(fails(() => parseImageText(''))).toContain('Paste')
    expect(fails(() => parseImageText('data:image/png;base64,'))).toContain('no data')
    expect(fails(() => parseImageText('data:image/png;base64,@@@@'))).toContain(
      'not a valid Base64',
    )
    expect(fails(() => parseImageText('aGVsbG8='))).toContain('not a recognised image')
    expect(fails(() => parseImageText('not base64 at all!'))).toContain('Base64')
  })
  it('PNG bytes padded with =, missing padding is repaired with a warning', () => {
    const c = fx.cases.find(
      (x) => x.b64.endsWith('=') && x.mime === 'image/png',
    ) as (typeof fx.cases)[number]
    const r = parseImageText(c.b64.replace(/=+$/, ''))
    expect(Array.from(r.bytes)).toEqual(Array.from(fromHex(c.hex)))
    expect(r.warnings.join(' ')).toContain('Padding')
  })
})
