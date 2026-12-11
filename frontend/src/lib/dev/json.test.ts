// @vitest-environment node
import { DevError } from './errors'
import { findPrecisionLoss, formatJson, locate, positionOf } from './json'

const fail = (fn: () => unknown): DevError => {
  try {
    fn()
  } catch (e) {
    if (e instanceof DevError) return e
    throw e
  }
  throw new Error('expected failure')
}

describe('formatJson', () => {
  it('pretty prints with 2, 4 spaces and tabs', () => {
    expect(formatJson('{"a":[1,2],"b":{"c":null}}', { indent: 2 }).output).toBe(
      '{\n  "a": [\n    1,\n    2\n  ],\n  "b": {\n    "c": null\n  }\n}',
    )
    expect(formatJson('{"a":1}', { indent: 4 }).output).toBe('{\n    "a": 1\n}')
    expect(formatJson('{"a":1}', { indent: 'tab' }).output).toBe('{\n\t"a": 1\n}')
  })
  it('minifies', () => {
    expect(formatJson('{ "a" : [ 1 , 2 ] }\n', { indent: 0 }).output).toBe('{"a":[1,2]}')
  })
  it('accepts every JSON value type at the top level and a BOM', () => {
    for (const v of ['1', '"s"', 'true', 'null', '[]', '{}', '﻿{"a":1}'])
      expect(() => formatJson(v)).not.toThrow()
  })
  it('keeps Unicode, escapes and emoji intact', () => {
    const r = formatJson('{"名前":"日本語 😀 \\u00e9 \\n"}', { indent: 0 }).output
    expect(r).toBe('{"名前":"日本語 😀 é \\n"}')
  })
  it('sorts keys deterministically and recursively; arrays keep their order', () => {
    const out = formatJson('{"b":1,"a":{"z":1,"y":[{"d":1,"c":2}]}}', { indent: 0, sortKeys: true })
    expect(out.output).toBe('{"a":{"y":[{"c":2,"d":1}],"z":1},"b":1}')
  })
  it('does not let a "__proto__" key change prototypes when sorting', () => {
    const out = formatJson('{"b":1,"__proto__":{"x":1}}', { indent: 0, sortKeys: true })
    expect(out.output).toBe('{"__proto__":{"x":1},"b":1}')
    expect(({} as Record<string, unknown>).x).toBeUndefined()
  })
  it('is idempotent', () => {
    const once = formatJson('{"a":[1,{"b":2}]}', { indent: 2, sortKeys: true }).output
    expect(formatJson(once, { indent: 2, sortKeys: true }).output).toBe(once)
  })
  it('handles deeply nested and large input', () => {
    const deep = '['.repeat(500) + ']'.repeat(500)
    expect(formatJson(deep, { indent: 0 }).output).toBe(deep)
    const big = JSON.stringify(Array.from({ length: 50000 }, (_, i) => ({ i, s: `row ${i}` })))
    expect(JSON.parse(formatJson(big, { indent: 2 }).output)).toHaveLength(50000)
  })
})

describe('formatJson errors', () => {
  it.each([
    '',
    '   \n',
    '{',
    '{"a":}',
    "{'a':1}",
    '[1,]',
    '{"a":1,}',
    'undefined',
    'NaN',
    '{"a":1} x',
  ])('rejects %j with a DevError', (bad) => {
    expect(fail(() => formatJson(bad)).message.length).toBeGreaterThan(0)
  })
  it('says what is wrong for empty input', () => {
    expect(fail(() => formatJson('')).message).toBe('Enter some JSON.')
  })
  it('reports a line and column when the engine gives a position', () => {
    const e = fail(() => formatJson('{\n  "a": 1,\n  "b": oops\n}'))
    expect(e.message).toMatch(/Invalid JSON/)
    // Engines differ; when a location is known it must point at line 3.
    if (e.line !== undefined) expect(e.line).toBe(3)
  })
  it('rejects text over the size limit', () => {
    expect(fail(() => formatJson(' '.repeat(5_000_001))).message).toMatch(/limit/)
  })
})

describe('locate / positionOf', () => {
  it('parses V8, Firefox and offset-only messages', () => {
    expect(locate('x in JSON at position 5 (line 2 column 3)', '')).toEqual({ line: 2, column: 3 })
    expect(locate('JSON.parse: bad at line 4 column 9 of the JSON data', '')).toEqual({
      line: 4,
      column: 9,
    })
    expect(locate('Unexpected token in JSON at position 4', 'ab\ncdef')).toEqual({
      line: 2,
      column: 2,
    })
    expect(locate('JSON Parse error: Expected ]', 'x')).toBeUndefined()
  })
  it('positionOf is 1-based and clamps', () => {
    expect(positionOf('abc', 0)).toEqual({ line: 1, column: 1 })
    expect(positionOf('a\nb', 2)).toEqual({ line: 2, column: 1 })
    expect(positionOf('ab', 99)).toEqual({ line: 1, column: 3 })
  })
})

describe('number precision warnings', () => {
  it('flags integers beyond 2^53 and over-long decimals, ignores strings and safe numbers', () => {
    expect(findPrecisionLoss('{"id":12345678901234567890}')).toEqual(['12345678901234567890'])
    expect(findPrecisionLoss('[0.12345678901234567890123]')).toHaveLength(1)
    expect(
      findPrecisionLoss('{"id":"12345678901234567890","n":9007199254740991,"f":3.14159}'),
    ).toEqual([])
    expect(findPrecisionLoss('["a \\" 99999999999999999999"]')).toEqual([])
  })
  it('formatJson surfaces the warning', () => {
    const r = formatJson('{"id":12345678901234567890}')
    expect(r.warnings.join(' ')).toMatch(/rounded/)
    expect(formatJson('{"id":1}').warnings).toEqual([])
  })
})
