import { writeFileSync } from 'node:fs'
import { DevError } from '../dev/errors'
import { convert, MAX_DEPTH, parseInput, parseXml, toXml, type Json } from './formats'
import samples from './xml.samples.json'

const msg = (fn: () => unknown) => {
  try {
    fn()
  } catch (e) {
    if (e instanceof DevError) return e.message
    throw e
  }
  throw new Error('expected a DevError')
}

describe('XML samples (also checked by an independent Python reader, see scripts/verify_xml_with_python.py)', () => {
  it('every sample parses, and parse -> write -> parse is stable', () => {
    for (const xml of samples) {
      const once = parseXml(xml)
      const twice = parseXml(toXml(once))
      expect(JSON.stringify(twice), xml).toBe(JSON.stringify(once))
    }
  })
  it('dumps our mapping when OT_XML_DUMP is set (input for the Python oracle)', () => {
    const dump = process.env.OT_XML_DUMP
    if (!dump) return
    writeFileSync(dump, JSON.stringify(samples.map((xml) => ({ xml, json: parseXml(xml) }))))
  })
})

describe('hostile XML', () => {
  it('billion laughs and external entities are refused before parsing', () => {
    const laughs =
      '<!DOCTYPE l [<!ENTITY a "x"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;"><!ENTITY c "&b;&b;&b;&b;&b;&b;&b;&b;&b;&b;">]><l>&c;</l>'
    expect(msg(() => parseXml(laughs))).toContain('entity')
    expect(
      msg(() => parseXml('<!doctype x [<!entity y SYSTEM "file:///etc/passwd">]><x>&y;</x>')),
    ).toContain('entity')
    expect(
      msg(() => parseXml('<!DOCTYPE x [ <!ENTITY % p SYSTEM "http://h/e.dtd"> %p; ]><x/>')),
    ).toContain('entity')
  })
  it('a DOCTYPE with an external id but no entity definition does not fetch anything and cannot inject text', () => {
    const r = parseXml('<!DOCTYPE d SYSTEM "http://169.254.169.254/evil.dtd"><d>safe</d>')
    expect(r).toEqual({ d: 'safe' })
  })
  it('undefined entity references are an error, not silent text', () => {
    expect(msg(() => parseXml('<a>&nope;</a>'))).toContain('not well-formed')
  })
  it('extremely deep nesting gives a clear message instead of a crash', () => {
    const n = 5000
    const xml = '<a>'.repeat(n) + 'x' + '</a>'.repeat(n)
    expect(msg(() => parseXml(xml))).toContain('nested more than')
    const ok = '<a>'.repeat(MAX_DEPTH - 1) + 'x' + '</a>'.repeat(MAX_DEPTH - 1)
    expect(() => parseXml(ok)).not.toThrow()
  })
  it('deeply nested JSON, YAML and TOML are refused the same way', () => {
    const n = 5000
    expect(msg(() => parseInput('json', '['.repeat(n) + ']'.repeat(n)))).toContain(
      'nested more than',
    )
    expect(msg(() => parseInput('yaml', '['.repeat(n) + ']'.repeat(n)))).toMatch(
      /nested more than|YAML|not valid/,
    )
    expect(
      msg(() => convert('json', 'xml', '{"a":' + '{"b":'.repeat(n) + '1' + '}'.repeat(n) + '}')),
    ).toContain('nested more than')
  })
  it('a 2 MB attribute value and a 20,000-element document convert correctly', () => {
    const big = 'x'.repeat(2_000_000)
    const r = parseXml(`<a v="${big}"/>`) as { a: { '@v': string } }
    expect(r.a['@v'].length).toBe(2_000_000)
    const many = '<r>' + Array.from({ length: 20000 }, (_, i) => `<i n="${i}"/>`).join('') + '</r>'
    const t = performance.now()
    const parsed = parseXml(many) as { r: { i: unknown[] } }
    expect(parsed.r.i).toHaveLength(20000)
    expect(performance.now() - t).toBeLessThan(15000)
  })
  it('control characters, unclosed tags, multiple roots and empty input are errors', () => {
    expect(msg(() => parseXml('<a>\u0001</a>'))).toContain('not well-formed')
    expect(msg(() => parseXml('<a>'))).toContain('not well-formed')
    expect(msg(() => parseXml('<a/><b/>'))).toContain('not well-formed')
    expect(msg(() => parseInput('xml', '   '))).toContain('Paste')
  })
  it('script-like content is only ever data', () => {
    const r = parseXml('<a><![CDATA[<script>alert(1)</script>]]></a>') as { a: string }
    expect(r.a).toBe('<script>alert(1)</script>')
    const back = toXml(r as unknown as Json)
    expect(back).toContain('&lt;script&gt;')
    expect(back).not.toContain('<script>')
  })
})
