// @vitest-environment node
import fx from './unicode.fixtures.json'
import { decodeEntities, encodeEntities } from './entities'
import { categoryOf, escapes, graphemes, inspect, normalizeAll, utf8Of } from './unicode'

describe('entity decoding against Python html.unescape', () => {
  it(`${fx.entities.length} generated strings decode identically (named, legacy no-semicolon, numeric, invalid)`, () => {
    const bad = fx.entities.filter((c) => decodeEntities(c.in).text !== c.out)
    expect(bad.slice(0, 3)).toEqual([])
  })
  it('reports unknown names and bad numbers; never touches markup', () => {
    expect(decodeEntities('&nosuch; &amp; &#0; &#x110000; &#xD800;').problems).toEqual([
      '&nosuch;',
      '&#0;',
      '&#x110000;',
      '&#xD800;',
    ])
    expect(decodeEntities('<script>&lt;b&gt;</script>').text).toBe('<script><b></script>')
    expect(decodeEntities('&copy 2024 &copy; &notit; &notin;').text).toBe('© 2024 © ¬it; ∉')
    expect(decodeEntities('').text).toBe('')
  })
})

describe('entity encoding against Python html.escape', () => {
  it('basic mode equals html.escape(quote=True) for assorted strings', () => {
    expect(encodeEntities(`<a href="x">Tom & 'Jerry'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;Tom &amp; &#x27;Jerry&#x27;&lt;/a&gt;',
    )
  })
  it('ascii mode escapes non-ASCII as hex references that decode back; round trip is exact', () => {
    const s = 'é 你 😀 <&> "q"'
    const enc = encodeEntities(s, 'ascii')
    expect(enc).toBe('&#xE9; &#x4F60; &#x1F600; &lt;&amp;&gt; &quot;q&quot;')
    expect(decodeEntities(enc).text).toBe(s)
    for (const m of ['basic', 'ascii'] as const)
      expect(decodeEntities(encodeEntities(s, m)).text).toBe(s)
    expect(() => encodeEntities('\ud800', 'ascii')).toThrow(RangeError)
  })
})

describe('Unicode inspector against Python unicodedata and str.encode', () => {
  it('category, UTF-8 and UTF-16 bytes for 300 assigned code points', () => {
    const bad = fx.props.filter((p) => {
      const [it] = inspect(String.fromCodePoint(p.cp)).items
      return (
        !it ||
        it.category !== p.cat ||
        it.utf8.replace(/ /g, '').toLowerCase() !== p.utf8 ||
        it.utf16.replace(/ /g, '').toLowerCase() !== p.utf16
      )
    })
    expect(bad.slice(0, 3)).toEqual([])
    expect(utf8Of(0x10ffff)).toEqual([0xf4, 0x8f, 0xbf, 0xbf])
  })
  it('NFC, NFD, NFKC, NFKD agree on 400 strings', () => {
    const bad = fx.norm.filter(
      (c) =>
        JSON.stringify(normalizeAll(c.s)) !==
        JSON.stringify({ NFC: c.NFC, NFD: c.NFD, NFKC: c.NFKC, NFKD: c.NFKD }),
    )
    expect(bad.slice(0, 2)).toEqual([])
  })
  it('flags lone surrogates, counts graphemes, positions are UTF-16 indexes', () => {
    const r = inspect('a\ud800😀')
    expect(r.items.map((i) => i.loneSurrogate)).toEqual([false, true, false])
    expect(r.items.map((i) => i.index)).toEqual([0, 1, 2])
    expect(r.items[1]?.utf8).toBe('(not valid UTF-8)')
    expect(graphemes('é👨‍👩‍👧x')).toHaveLength(3)
    expect(categoryOf('́')).toBe('Mn')
    expect(inspect('x'.repeat(6000)).truncated).toBe(true)
  })
  it('escapes in three notations', () => {
    expect(escapes('aé😀\n')).toEqual({
      js: 'a\\u{E9}\\u{1F600}\\u{A}',
      html: 'a&#xE9;&#x1F600;&#xA;',
      utf8: 'a%C3%A9%F0%9F%98%80%0A',
    })
  })
})
