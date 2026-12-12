// @vitest-environment node
import fuzz from './csv.fixtures.json'
import { csvToJson, detectDelimiter, inferValue, jsonToCsv, parseCsv, stringifyCsv } from './csv'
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

describe('parseCsv', () => {
  it('parses simple rows with LF, CRLF and CR, with or without a final newline', () => {
    const want = [
      ['a', 'b'],
      ['1', '2'],
    ]
    expect(parseCsv('a,b\n1,2')).toEqual(want)
    expect(parseCsv('a,b\r\n1,2\r\n')).toEqual(want)
    expect(parseCsv('a,b\r1,2\r')).toEqual(want)
  })
  it('handles quotes: delimiters, doubled quotes and line breaks inside fields', () => {
    expect(parseCsv('"a,b","say ""hi""","line1\nline2"\n')).toEqual([
      ['a,b', 'say "hi"', 'line1\nline2'],
    ])
  })
  it('keeps empty fields and a trailing delimiter', () => {
    expect(parseCsv('a,,c\n,,\n1,2,')).toEqual([
      ['a', '', 'c'],
      ['', '', ''],
      ['1', '2', ''],
    ])
  })
  it('distinguishes an empty quoted field from nothing, and skips blank lines', () => {
    expect(parseCsv('"",x\n\n\ny,z')).toEqual([
      ['', 'x'],
      ['y', 'z'],
    ])
  })
  it('strips a BOM and supports other delimiters and Unicode', () => {
    expect(parseCsv('﻿n;v\nÉté;日本', ';')).toEqual([
      ['n', 'v'],
      ['Été', '日本'],
    ])
    expect(parseCsv('a\tb', '\t')).toEqual([['a', 'b']])
  })
  it('is lenient about stray quotes in unquoted fields', () => {
    expect(parseCsv('5" pipe,ok')).toEqual([['5" pipe', 'ok']])
  })
  it('errors on an unterminated quote and says which row', () => {
    expect(fail(() => parseCsv('a,b\n1,"oops\n3,4'))).toMatch(/row 2/)
  })
  it('returns no rows for empty input', () => {
    expect(parseCsv('')).toEqual([])
    expect(parseCsv('\n\n')).toEqual([])
  })
  it('parses a large file', () => {
    const text = Array.from({ length: 100000 }, (_, i) => `${i},"v ${i}"`).join('\n')
    const rows = parseCsv(text)
    expect(rows).toHaveLength(100000)
    expect(rows[99999]).toEqual(['99999', 'v 99999'])
  })
})

describe('detectDelimiter', () => {
  it('picks the most frequent delimiter on the first line, ignoring quoted text', () => {
    expect(detectDelimiter('a;b;c\n1;2;3')).toBe(';')
    expect(detectDelimiter('a\tb\tc')).toBe('\t')
    expect(detectDelimiter('a|b|c')).toBe('|')
    expect(detectDelimiter('"a,b,c";d;e')).toBe(';')
    expect(detectDelimiter('single')).toBe(',')
  })
})

describe('stringifyCsv', () => {
  it('quotes only when needed and doubles quotes', () => {
    expect(stringifyCsv([['a', 'b,c', 'd"e', 'f\ng', ' pad']], { eol: '\n' })).toBe(
      'a,"b,c","d""e","f\ng"," pad"',
    )
  })
  it('round-trips awkward data through parseCsv', () => {
    const rows = [
      ['x', 'a,b', 'q"q', 'l1\r\nl2', ''],
      ['日本', ' lead', 'trail ', "it's", '=1+1'],
    ]
    for (const d of [',', ';', '\t', '|'] as const)
      expect(parseCsv(stringifyCsv(rows, { delimiter: d }), d)).toEqual(
        rows.map((r) => r), // blank-only rows are not part of this sample
      )
  })
  it('optionally neutralises spreadsheet formulas', () => {
    const csv = stringifyCsv([['=SUM(A1)', '+1', '-1', '@x', 'ok']], { protectFormulas: true })
    expect(csv).toBe("'=SUM(A1),'+1,'-1,'@x,ok")
  })
})

describe('jsonToCsv', () => {
  it('converts an array of objects with a stable column order', () => {
    const r = jsonToCsv('[{"b":1,"a":"x"},{"a":"y","c":true}]', { eol: '\n' })
    expect(r.output).toBe('b,a,c\n1,x,\n,y,true')
    expect([r.rows, r.columns]).toEqual([2, 3])
  })
  it('flattens nested objects to dotted columns', () => {
    expect(jsonToCsv('[{"u":{"n":"A","geo":{"lat":1}}}]', { eol: '\n' }).output).toBe(
      'u.n,u.geo.lat\nA,1',
    )
  })
  it('writes arrays as JSON text and reports it; null becomes empty and is reported', () => {
    const r = jsonToCsv('[{"t":["a","b"],"n":null,"e":{}}]', { eol: '\n' })
    expect(r.output).toBe('t,n,e\n"[""a"",""b""]",,{}')
    expect(r.warnings.join(' ')).toMatch(/array/)
    expect(r.warnings.join(' ')).toMatch(/null/)
  })
  it('quotes commas, quotes, newlines and keeps Unicode', () => {
    const r = jsonToCsv('[{"s":"a,b \\"q\\"\\nz","u":"日本😀"}]', { eol: '\n' })
    expect(parseCsv(r.output)).toEqual([
      ['s', 'u'],
      ['a,b "q"\nz', '日本😀'],
    ])
  })
  it('handles primitives, a single object and mixed arrays with warnings', () => {
    expect(jsonToCsv('[1,"a",null]', { eol: '\n' }).output).toBe('value\n1\na\n')
    const one = jsonToCsv('{"a":1}', { eol: '\n' })
    expect(one.output).toBe('a\n1')
    expect(one.warnings[0]).toMatch(/single object/)
    expect(jsonToCsv('[{"a":1},5]').warnings.join(' ')).toMatch(/value/)
  })
  it('reports key collisions instead of silently dropping data', () => {
    const r = jsonToCsv('[{"a.b":1,"a":{"b":2}}]', { eol: '\n' })
    expect(r.warnings.join(' ')).toMatch(/overwritten/)
  })
  it('supports delimiter, BOM and formula protection', () => {
    const r = jsonToCsv('[{"a":"=1+1"}]', {
      delimiter: ';',
      bom: true,
      protectFormulas: true,
      eol: '\n',
    })
    expect(r.output).toBe("﻿a\n'=1+1")
  })
  it.each(['', '[]', '3', '"s"', 'null', '[{}]', '{bad'])('rejects %j', (bad) => {
    expect(fail(() => jsonToCsv(bad)).length).toBeGreaterThan(0)
  })
  it('is deterministic', () => {
    const src = '[{"b":1,"a":2},{"a":3}]'
    expect(jsonToCsv(src).output).toBe(jsonToCsv(src).output)
  })
})

describe('csvToJson', () => {
  it('converts rows to objects, keeping everything as text by default', () => {
    const r = csvToJson('id,name\n1,Ann\n2,Bob', { indent: 0 })
    expect(r.output).toBe('[{"id":"1","name":"Ann"},{"id":"2","name":"Bob"}]')
    expect(r.warnings.join(' ')).toMatch(/kept as text/)
  })
  it('detects types only when asked, and never mangles leading zeros or huge integers', () => {
    const r = csvToJson('a,b,c,d,e,f,g\n1,2.5,true,null,007,12345678901234567890,x', {
      indent: 0,
      inferTypes: true,
    })
    expect(r.output).toBe(
      '[{"a":1,"b":2.5,"c":true,"d":null,"e":"007","f":"12345678901234567890","g":"x"}]',
    )
    expect(inferValue('-0.5e3')).toBe('-0.5e3') // would not print back identically
    expect(inferValue('1,5')).toBe('1,5')
    expect(inferValue('')).toBe('')
  })
  it('works without a header row (array of arrays)', () => {
    expect(csvToJson('a,b\n1,2', { header: false, indent: 0 }).output).toBe('[["a","b"],["1","2"]]')
  })
  it('renames empty and duplicate headers and says so', () => {
    const r = csvToJson('a,a,,b\n1,2,3,4', { indent: 0 })
    expect(r.output).toBe('[{"a":"1","a_2":"2","column_3":"3","b":"4"}]')
    expect(r.warnings.join(' ')).toMatch(/renamed/)
  })
  it('keeps ragged rows without losing cells', () => {
    const r = csvToJson('a,b\n1\n1,2,3', { indent: 0 })
    expect(r.output).toBe('[{"a":"1","b":""},{"a":"1","b":"2","column_3":"3"}]')
    expect(r.warnings.join(' ')).toMatch(/different number/)
  })
  it('auto-detects the delimiter and handles quoted newlines and Unicode', () => {
    const r = csvToJson('n;t\n日本;"a;b\nc"', { indent: 0 })
    expect(JSON.parse(r.output)).toEqual([{ n: '日本', t: 'a;b\nc' }])
  })
  it('keeps a "__proto__" header as plain data', () => {
    const r = csvToJson('__proto__,x\n1,2', { indent: 0 })
    expect(r.output).toContain('"__proto__":"1"')
    expect(({} as Record<string, unknown>)['1']).toBeUndefined()
  })
  it('errors on empty or unterminated input', () => {
    expect(fail(() => csvToJson(''))).toMatch(/Enter some CSV/)
    expect(fail(() => csvToJson('a,b\n"x'))).toMatch(/never closed/)
  })
  it('header-only input gives an empty array', () => {
    expect(csvToJson('a,b', { indent: 0 }).output).toBe('[]')
  })
  it('round-trips with jsonToCsv for flat string data', () => {
    const data = [
      { a: 'x,y', b: 'q"q', c: 'l1\nl2' },
      { a: '', b: '日本', c: ' sp' },
    ]
    const csv = jsonToCsv(JSON.stringify(data)).output
    expect(JSON.parse(csvToJson(csv, { delimiter: ',' }).output)).toEqual(data)
  })
})

describe('parser fuzz against Python csv.reader (2,500 random texts)', () => {
  it('matches record for record; unterminated quotes are refused, never guessed', () => {
    const bad: unknown[] = []
    let refused = 0
    for (const c of fuzz as { text: string; rows: string[][] }[]) {
      let got: string[][] | null
      try {
        got = parseCsv(c.text, ',')
      } catch (e) {
        if (!(e instanceof DevError)) throw e
        refused++
        continue
      }
      if (JSON.stringify(got) !== JSON.stringify(c.rows)) bad.push([c.text, got, c.rows])
    }
    expect(bad.slice(0, 3)).toEqual([])
    expect(refused).toBeGreaterThan(0)
  })
  it('a record whose only field is "" is a row (was dropped as a blank line)', () => {
    expect(parseCsv('a\n""\nx\n""')).toEqual([['a'], [''], ['x'], ['']])
    expect(parseCsv('a\n\n\nb')).toEqual([['a'], ['b']])
  })
})

describe('type detection is lossless; formula protection leaves real numbers alone', () => {
  it('keeps text that would not print back identically', () => {
    for (const s of [
      '-0',
      '1.50',
      '1e3',
      '12345678901234567890',
      '0.10000000000000000001',
      '007',
      '1.0',
    ])
      expect(inferValue(s)).toBe(s)
    for (const s of ['0', '-5', '1.5', '123', '1e21'].filter((x) => String(Number(x)) === x))
      expect(typeof inferValue(s)).toBe('number')
  })
  it('does not prefix numbers, but prefixes text, in JSON to CSV', () => {
    const out = jsonToCsv('[{"n":-5,"t":"-5","f":"=1+1","k":"@x"}]', {
      protectFormulas: true,
      eol: '\n',
    }).output
    expect(out).toBe("n,t,f,k\n-5,'-5,'=1+1,'@x")
  })
})
