import { parse as parseYaml } from 'yaml'
import { DevError } from '../dev/errors'
import {
  convert,
  hasUnsafeInteger,
  parseInput,
  parseXml,
  stringifyOutput,
  toToml,
  toXml,
  toYaml,
  type Json,
} from './formats'

const j = (v: unknown) => JSON.stringify(v)
const msg = (fn: () => unknown) => {
  try {
    fn()
  } catch (e) {
    if (e instanceof DevError) return e.message
    throw e
  }
  throw new Error('expected a DevError')
}

describe('JSON -> YAML is safe for both YAML 1.1 and 1.2 readers', () => {
  const tricky = [
    'no',
    'yes',
    'on',
    'off',
    'y',
    'n',
    'null',
    '~',
    'true',
    'false',
    '007',
    '017',
    '0o17',
    '0x1F',
    '0b11',
    '1e3',
    '1_000',
    '.inf',
    '.nan',
    '2024-01-01',
    '2024-01-01T10:00:00Z',
    '1:30',
    '1:30:00',
    '=',
    '<<',
    '- x',
    'a: b',
    '#c',
    ' lead',
    'trail ',
    '',
    'multi\nline',
    'tab\there',
    "it's",
    'q"uote',
    '日本語',
    '😀',
    '@at',
    '`tick',
    '%pct',
    '!bang',
    '&amp',
    '*star',
    '{brace',
    '[bracket',
    '|pipe',
    '>gt',
    '-',
    '?',
    ':',
  ]
  it.each(tricky)('string %j round-trips under both versions', (s) => {
    const y = toYaml({ k: s, list: [s] })
    expect(j(parseYaml(y))).toBe(j({ k: s, list: [s] }))
    expect(j(parseYaml(y, { version: '1.1' }))).toBe(j({ k: s, list: [s] }))
  })
  it('keys that look like booleans or numbers are also kept as text', () => {
    const v = { no: 1, yes: 2, '007': 3, null: 4, '1e3': 5, '': 6 }
    const y = toYaml(v)
    expect(j(parseYaml(y))).toBe(j(v))
    expect(j(parseYaml(y, { version: '1.1' }))).toBe(j(v))
  })
  it('numbers, booleans, null, nested structures and empty containers', () => {
    const v: Json = {
      a: 1,
      b: -0.5,
      c: 1e21,
      d: true,
      e: null,
      f: [],
      g: {},
      h: [[1], [2, [3]]],
      i: [{ x: 1 }, { y: [] }],
    }
    expect(j(parseYaml(toYaml(v)))).toBe(j(v))
  })
})

describe('parsing', () => {
  it('YAML: anchors expand, duplicate keys and multiple documents are errors with positions', () => {
    expect(parseInput('yaml', 'a: &x [1,2]\nb: *x').value).toEqual({ a: [1, 2], b: [1, 2] })
    expect(msg(() => parseInput('yaml', 'a: 1\na: 2'))).toMatch(
      /^YAML error at line 2, column 1: Map keys must be unique/,
    )
    expect(msg(() => parseInput('yaml', 'a: 1\n---\nb: 2'))).toContain('multiple documents')
    expect(msg(() => parseInput('yaml', 'a: [1, 2'))).toContain('YAML error')
  })
  it('YAML: alias bombs are stopped', () => {
    let doc = 'a0: &a0 [x, x, x, x, x, x, x, x, x]\n'
    for (let i = 1; i < 12; i++)
      doc += `a${i}: &a${i} [${Array(9)
        .fill(`*a${i - 1}`)
        .join(', ')}]\n`
    expect(msg(() => parseInput('yaml', doc))).toMatch(/alias/i)
  })
  it('YAML: timestamps stay strings (core schema), merge keys and tags do not run code', () => {
    expect(parseInput('yaml', 'd: 2024-01-01').value).toEqual({ d: '2024-01-01' })
    expect(() => parseInput('yaml', 'a: !!js/function "function(){}"')).not.toThrow()
    expect(parseInput('yaml', 'a: !!js/function "x"').value).toEqual({ a: 'x' })
  })
  it('TOML: dates become strings, integers beyond 2^53 are refused rather than rounded', () => {
    const r = parseInput(
      'toml',
      'a = 1979-05-27T07:32:00Z\nb = 1979-05-27\nc = 07:32:00\n[x]\ny = [1, 2]',
    ).value as Record<string, Json>
    expect(r.a).toBe('1979-05-27T07:32:00.000Z') // normalised to RFC 3339 with milliseconds
    expect(r.b).toBe('1979-05-27')
    expect(r.c).toBe('07:32:00.000')
    expect(r.x).toEqual({ y: [1, 2] })
    expect(msg(() => parseInput('toml', 'e = 9007199254740993'))).toContain('TOML error at line 1')
  })
  it('JSON: errors are readable; unsafe integers produce a warning; strings are not mistaken', () => {
    expect(msg(() => parseInput('json', '{"a":'))).toContain('Invalid JSON')
    expect(parseInput('json', '{"a": 12345678901234567890}').warnings).toHaveLength(1)
    expect(
      parseInput('json', '{"a": "12345678901234567890", "b": 1.5e300, "c": 1234567890123456}')
        .warnings,
    ).toHaveLength(0)
    expect(hasUnsafeInteger('[9007199254740993]')).toBe(true)
    expect(hasUnsafeInteger('[9007199254740991]')).toBe(false)
    expect(hasUnsafeInteger('{"k\\"": "9007199254740993"}')).toBe(false)
  })
  it('empty input and hostile keys (__proto__) are handled as data', () => {
    expect(msg(() => parseInput('json', '  '))).toContain('Paste')
    const r = parseInput('json', '{"__proto__": {"polluted": true}, "constructor": 1}')
      .value as Record<string, Json>
    expect(Object.keys(r)).toEqual(['__proto__', 'constructor'])
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect(convert('json', 'yaml', '{"__proto__": 1}').output).toContain('__proto__')
  })
})

describe('TOML output', () => {
  it('writes tables and arrays that parse back identically; refuses null and non-table roots', () => {
    const v: Json = {
      title: 'x',
      owner: { name: 'Tom', n: [1, 2, 3] },
      servers: [{ ip: '1' }, { ip: '2' }],
      s: 'é\n"q"',
    }
    expect(parseInput('toml', toToml(v)).value).toEqual(v)
    expect(msg(() => toToml({ a: null }))).toContain('no null')
    expect(msg(() => toToml({ a: { b: [1, null] } }))).toContain('a.b[1]')
    expect(msg(() => toToml([1, 2]))).toContain('table')
    expect(msg(() => toToml('x'))).toContain('table')
  })
})

describe('XML', () => {
  const sample =
    '<?xml version="1.0"?><lib name="L"><book id="1"><t>A &amp; B</t></book><book id="2"><t><![CDATA[<raw>]]></t></book><empty/><note lang="en">hi</note></lib>'
  it('maps attributes, repeated elements, CDATA, empty elements and text with attributes', () => {
    expect(parseXml(sample)).toEqual({
      lib: {
        '@name': 'L',
        book: [
          { '@id': '1', t: 'A & B' },
          { '@id': '2', t: '<raw>' },
        ],
        empty: '',
        note: { '@lang': 'en', '#text': 'hi' },
      },
    })
  })
  it('three repeats make one flat array; comments and processing instructions are dropped', () => {
    expect(parseXml('<a><!--c--><b>1</b><?pi x?><b>2</b><b>3</b></a>')).toEqual({
      a: { b: ['1', '2', '3'] },
    })
  })
  it('malformed XML and entity definitions are rejected', () => {
    expect(msg(() => parseXml('<a><b></a>'))).toContain('not well-formed')
    expect(msg(() => parseXml('plain text'))).toContain('not well-formed')
    const xxe = '<!DOCTYPE d [<!ENTITY x SYSTEM "file:///etc/passwd">]><d>&x;</d>'
    expect(msg(() => parseXml(xxe))).toContain('entity')
    const bomb = '<!DOCTYPE z [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;&a;&a;">]><z>&b;</z>'
    expect(msg(() => parseXml(bomb))).toContain('entity')
  })
  it('writes valid, escaped XML; only a single-key object can be a document', () => {
    expect(
      toXml({ a: { '@x': 'q"<&', b: ['1', 2, true, null], c: { '#text': 'T', d: 'e' } } }),
    ).toBe(
      '<?xml version="1.0" encoding="UTF-8"?>\n<a x="q&quot;&lt;&amp;">\n  <b>1</b>\n  <b>2</b>\n  <b>true</b>\n  <b/>\n  <c>\n    T\n    <d>e</d>\n  </c>\n</a>\n',
    )
    expect(msg(() => toXml({ a: 1, b: 2 }))).toContain('exactly one root')
    expect(msg(() => toXml([1]))).toContain('exactly one root')
    expect(msg(() => toXml({ a: [1] }))).toContain('root')
  })
  it('refuses names and characters XML cannot hold', () => {
    expect(msg(() => toXml({ a: { 'bad name': 1 } }))).toContain('element name')
    expect(msg(() => toXml({ a: { '1x': 1 } }))).toContain('element name')
    expect(msg(() => toXml({ xmlfoo: 1 }))).toContain('element name')
    expect(msg(() => toXml({ a: { '@bad attr': 1 } }))).toContain('attribute')
    expect(msg(() => toXml({ a: 'x\u0001y' }))).toContain('control characters')
  })
  it('property: 200 random element trees survive JSON -> XML -> JSON unchanged', () => {
    let seed = 5
    const rnd = (n: number) =>
      Math.floor(((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * n)
    const names = ['a', 'b', 'item', 'x1', 'n-m']
    const texts = ['t', 'A & B', '<tag>', 'é日本😀', 'quote"s', "it's", 'a b']
    const make = (d: number): Json => {
      const o: { [k: string]: Json } = {}
      for (let i = rnd(3); i > 0; i--)
        o['@' + names[rnd(names.length)]!] = texts[rnd(texts.length)]!
      const kids = d > 0 ? rnd(4) : 0
      for (let i = 0; i < kids; i++) {
        const n = names[rnd(names.length)]!
        const v = make(d - 1)
        const cur = Object.getOwnPropertyDescriptor(o, n)?.value as Json | undefined
        o[n] = cur === undefined ? v : Array.isArray(cur) ? [...cur, v] : [cur, v]
      }
      if (kids === 0 && Object.keys(o).length === 0) return texts[rnd(texts.length)]!
      if (Object.keys(o).every((k) => k.startsWith('@')) && rnd(2))
        o['#text'] = texts[rnd(texts.length)]!
      return o
    }
    for (let t = 0; t < 200; t++) {
      const v = { root: make(3) }
      if (Array.isArray(v.root)) continue
      expect(j(parseXml(toXml(v))), j(v)).toBe(j(v))
    }
  })
})

describe('convert()', () => {
  it('JSON -> YAML -> TOML -> JSON keeps a typical config exactly', () => {
    const src = {
      name: 'app',
      port: 8080,
      debug: false,
      tags: ['a', 'b'],
      db: { host: 'localhost', ratio: 0.5 },
      items: [{ id: 1 }, { id: 2 }],
    }
    const yaml = convert('json', 'yaml', j(src)).output
    const toml = convert('yaml', 'toml', yaml).output
    const back = convert('toml', 'json', toml).output
    expect(JSON.parse(back)).toEqual(src)
  })
  it('same-format conversion normalises (pretty prints) and keeps data', () => {
    expect(convert('json', 'json', '{"a":[1,2]}').output).toBe('{\n  "a": [\n    1,\n    2\n  ]\n}')
  })
  it('XML -> YAML and back through JSON', () => {
    const y = convert('xml', 'yaml', '<a x="1"><b>t</b></a>').output
    expect(parseYaml(y)).toEqual({ a: { '@x': '1', b: 't' } })
    expect(convert('yaml', 'xml', y).output).toContain('<a x="1">')
  })
  it('stringifyOutput json keeps unicode as is', () => {
    expect(stringifyOutput('json', { a: '日本😀' })).toContain('日本😀')
  })
  it('property: 300 random JSON values survive JSON -> YAML -> JSON, and objects survive via TOML when null-free', () => {
    let seed = 11
    const rnd = (n: number) =>
      Math.floor(((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * n)
    const strs = [
      '',
      'a',
      'no',
      'yes',
      'null',
      '007',
      '1e3',
      '2024-01-01',
      'x: y',
      '  s ',
      'multi\nline',
      'é',
      '😀',
      '#',
      '-',
      '"',
      "'",
      '\\',
    ]
    const make = (d: number, tomlSafe: boolean): Json => {
      const k = rnd(d > 0 ? 7 : 5)
      if (k === 0) return strs[rnd(strs.length)]!
      if (k === 1) return rnd(2000) - 1000
      if (k === 2) return (rnd(1000) - 500) / 8
      if (k === 3) return rnd(2) === 0
      if (k === 4) return tomlSafe ? strs[rnd(strs.length)]! : null
      if (k === 5) return Array.from({ length: rnd(4) }, () => make(d - 1, tomlSafe))
      const o: { [k: string]: Json } = {}
      for (let i = rnd(4); i > 0; i--) o[strs[rnd(strs.length)]! || `k${i}`] = make(d - 1, tomlSafe)
      return o
    }
    for (let t = 0; t < 300; t++) {
      const v = make(3, false)
      expect(j(parseYaml(toYaml(v))), j(v)).toBe(j(v))
      const o = { root: make(3, true) }
      expect(parseInput('toml', toToml(o)).value, j(o)).toEqual(o)
    }
  })
})
