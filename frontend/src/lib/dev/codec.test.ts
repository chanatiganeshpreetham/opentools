// @vitest-environment node
import { decodeBase64, encodeBase64, urlDecode, urlEncode } from './codec'
import { DevError } from './errors'

const fail = (fn: () => unknown): string => {
  try {
    fn()
  } catch (e) {
    if (e instanceof DevError) return e.message
    throw e
  }
  throw new Error('expected failure')
}

describe('Base64', () => {
  it.each([
    ['', ''],
    ['f', 'Zg=='],
    ['fo', 'Zm8='],
    ['foo', 'Zm9v'],
    ['foobar', 'Zm9vYmFy'],
    ['Hello, World!', 'SGVsbG8sIFdvcmxkIQ=='],
    ['日本語 😀', '5pel5pys6KqeIPCfmIA='],
  ])('encodes %j', (text, b64) => {
    expect(encodeBase64(text)).toBe(b64)
    if (text) expect(decodeBase64(b64).text).toBe(text)
  })
  it('URL-safe output without padding', () => {
    expect(encodeBase64('??>>', { urlSafe: true, padding: false })).toBe('Pz8-Pg')
    expect(encodeBase64('??>>')).toBe('Pz8+Pg==')
    expect(decodeBase64('Pz8-Pg').text).toBe('??>>')
  })
  it('wraps lines when asked', () => {
    expect(
      encodeBase64('a'.repeat(60), { lineLength: 20 })
        .split('\n')
        .map((l) => l.length),
    ).toEqual([20, 20, 20, 20])
  })
  it('decodes with whitespace, line breaks, a data: URI prefix and missing padding, with warnings', () => {
    expect(decodeBase64('SGVs\nbG8g\n V29y bGQ=').text).toBe('Hello World')
    const d = decodeBase64('data:text/plain;base64,SGk=')
    expect(d.text).toBe('Hi')
    expect(d.warnings.join(' ')).toMatch(/data:/)
    expect(decodeBase64('Zg').warnings.join(' ')).toMatch(/Padding/)
  })
  it('returns bytes and no text for binary data', () => {
    const d = decodeBase64('/+8=') // 0xFF 0xEF: not valid UTF-8
    expect(Array.from(d.bytes)).toEqual([0xff, 0xef])
    expect(d.text).toBeNull()
    expect(d.warnings.join(' ')).toMatch(/binary/)
  })
  it('round-trips arbitrary text including a large input', () => {
    const big = 'ab😀é'.repeat(100000)
    expect(decodeBase64(encodeBase64(big)).text).toBe(big)
  })
  it.each([
    ['', /Enter some/],
    ['abc$', /not a valid Base64 character/],
    ['A', /length/],
    ['ab=c', /padding/],
    ['+-', /mixes/],
    ['Zg=a', /padding/],
    ['Z===', /padding/],
  ])('rejects %j', (bad, re) => {
    expect(fail(() => decodeBase64(bad))).toMatch(re)
  })
})

describe('URL encoding', () => {
  it('component mode encodes reserved characters and Unicode', () => {
    expect(urlEncode('a b&c=d/é?😀')).toBe('a%20b%26c%3Dd%2F%C3%A9%3F%F0%9F%98%80')
  })
  it('uri mode keeps URL structure', () => {
    expect(urlEncode('https://x.com/a b?q=é&r=1#h', 'uri')).toBe(
      'https://x.com/a%20b?q=%C3%A9&r=1#h',
    )
  })
  it('form mode uses + for spaces and decodes it back', () => {
    expect(urlEncode('a b+c', 'form')).toBe('a+b%2Bc')
    expect(urlEncode("!'()~*", 'form')).toBe('%21%27%28%29%7E*')
    expect(urlDecode('a+b%2Bc', 'form')).toBe('a b+c')
    expect(urlDecode('a+b', 'component')).toBe('a+b')
  })
  it('round-trips Unicode in every mode', () => {
    const s = '名前=日本語 & "quote" 😀'
    for (const m of ['component', 'form'] as const) expect(urlDecode(urlEncode(s, m), m)).toBe(s)
  })
  it('uri decode leaves reserved escapes alone', () => {
    expect(urlDecode('a%2Fb%20c', 'uri')).toBe('a%2Fb c')
  })
  it('rejects malformed input with a readable message', () => {
    for (const bad of ['%', '%zz', '%E0%A4%A', '%C3'])
      expect(fail(() => urlDecode(bad))).toMatch(/percent-encoding/)
    expect(fail(() => urlEncode('\ud800'))).toMatch(/surrogate/)
  })
  it('handles empty input', () => {
    expect(urlEncode('')).toBe('')
    expect(urlDecode('')).toBe('')
  })
})

describe('Base64 defaults (QA D7)', () => {
  const text = 'Héllo, 世界 😀 ~?>'
  it('defaults to the standard alphabet with = padding (RFC 4648 section 4)', () => {
    const out = encodeBase64(text)
    expect(out).toBe(Buffer.from(text, 'utf8').toString('base64')) // independent oracle: Node
    expect(out).toBe('SMOpbGxvLCDkuJbnlYwg8J+YgCB+Pz4=')
  })
  it('URL-safe is an explicit option and decoding accepts both forms', () => {
    const safe = encodeBase64(text, { urlSafe: true, padding: false })
    expect(safe).toBe(Buffer.from(text, 'utf8').toString('base64url'))
    expect(decodeBase64(safe).text).toBe(text)
    expect(decodeBase64(encodeBase64(text)).text).toBe(text)
  })
})
