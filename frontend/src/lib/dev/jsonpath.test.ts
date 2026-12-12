// @vitest-environment node
import fx from './jsonpath.fixtures.json'
import { DevError } from './errors'
import {
  applyPatch,
  deepEqual,
  diffJson,
  queryPath,
  setOwn,
  type Json,
  type PatchOp,
} from './jsonpath'

const fails = (fn: () => unknown) => {
  try {
    fn()
  } catch (e) {
    if (e instanceof DevError) return true
    throw e
  }
  return false
}

describe('JSONPath against jsonpath-rfc9535 (values and normalised paths, in order)', () => {
  it(`${fx.query.length} generated queries agree`, () => {
    const bad = fx.query.filter((c) => {
      let got
      try {
        got = queryPath(c.doc as Json, c.q)
      } catch {
        return true
      }
      return JSON.stringify(got) !== JSON.stringify(c.res)
    })
    expect(bad.slice(0, 3).map((c) => c.q)).toEqual([])
  })
  it('invalid or unsupported paths are refused exactly where the oracle refuses them (filters are our one deliberate gap)', () => {
    for (const c of fx.invalid) {
      const refused = fails(() => queryPath({}, c.q))
      if (c.q.includes('?')) expect(refused).toBe(true)
      else expect([c.q, refused]).toEqual([c.q, !c.ok])
    }
  })
  it('keys named like prototype members are plain data', () => {
    const doc = JSON.parse('{"__proto__":{"x":1},"constructor":2,"a":[1]}') as Json
    expect(queryPath(doc, "$['__proto__'].x").map((m) => m.value)).toEqual([1])
    expect(queryPath(doc, '$.constructor').map((m) => m.value)).toEqual([2])
    expect(queryPath({ a: 1 }, '$.toString')).toEqual([])
    expect(queryPath({}, '$.hasOwnProperty')).toEqual([])
  })
  it('limits runaway queries', () => {
    const big = Array.from({ length: 400 }, () => Array.from({ length: 400 }, () => 1))
    expect(fails(() => queryPath(big, '$..[*]'))).toBe(true)
  })
})

describe('applyPatch against jsonpatch (900 random patches, including failures)', () => {
  it('same result, or both refuse', () => {
    const bad: unknown[] = []
    for (const c of fx.patch) {
      let got: Json | undefined
      let threw = false
      try {
        got = applyPatch(c.doc as Json, c.ops as PatchOp[])
      } catch (e) {
        if (!(e instanceof DevError)) throw e
        threw = true
      }
      if (c.ok ? threw || !deepEqual(got as Json, c.res as Json) : !threw) bad.push(c)
    }
    expect(bad.slice(0, 2)).toEqual([])
  })
  it('does not modify its input and handles __proto__ keys', () => {
    const doc: Json = { a: [1, 2] }
    const out = applyPatch(doc, [{ op: 'add', path: '/a/-', value: 3 }])
    expect(doc).toEqual({ a: [1, 2] })
    expect(out).toEqual({ a: [1, 2, 3] })
    const p = applyPatch({}, [
      { op: 'add', path: '/__proto__', value: { polluted: true } },
    ]) as Record<string, Json>
    expect(Object.keys(p)).toEqual(['__proto__'])
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined()
    const o: { [k: string]: Json } = {}
    setOwn(o, '__proto__', 1)
    expect(Object.getPrototypeOf(o)).toBe(Object.prototype)
  })
  it('reports which operation failed', () => {
    expect(() => applyPatch({}, [{ op: 'remove', path: '/nope' }])).toThrow(
      /Operation 1 \(remove \/nope\)/,
    )
    expect(() => applyPatch({}, [{ op: 'bogus', path: '' } as never])).toThrow(/Unknown operation/)
    expect(() => applyPatch({ a: 1 }, 5 as never)).toThrow(/array/)
  })
})

describe('diffJson', () => {
  it('applying the diff to a always gives b (300 random pairs plus edge cases)', () => {
    const pairs: [Json, Json][] = [
      ...(fx.pairs as { a: Json; b: Json }[]).map((p): [Json, Json] => [p.a, p.b]),
      [[], []],
      [[], [1]],
      [[1, 2, 3], []],
      [{}, []],
      [1, { a: 1 }],
      [
        { 'a/b': 1, 'c~d': 2 },
        { 'a/b': 2, 'c~d': 3, 'e/f': [] },
      ],
      [null, false],
      [
        [1, [2, [3]]],
        [1, [2, [4, 5]]],
      ],
    ]
    for (const [a, b] of pairs) expect(applyPatch(a, diffJson(a, b))).toEqual(b)
  })
  it('is empty for equal documents and uses precise operations', () => {
    expect(diffJson({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] })).toEqual([])
    expect(diffJson({ a: 1, b: 2 }, { a: 1, c: 3 })).toEqual([
      { op: 'remove', path: '/b' },
      { op: 'add', path: '/c', value: 3 },
    ])
    expect(diffJson([1, 2, 3], [1, 9])).toEqual([
      { op: 'replace', path: '/1', value: 9 },
      { op: 'remove', path: '/2' },
    ])
    expect(diffJson({ 'a/b': 1 }, { 'a/b': 2 })).toEqual([
      { op: 'replace', path: '/a~1b', value: 2 },
    ])
  })
})

describe('normalised paths escape awkward keys', () => {
  it('uses RFC 9535 escapes', () => {
    const doc = JSON.parse('{"a\\nb":1,"\\u0001":2,"it\'s":3,"back\\\\slash":4}') as Json
    expect(queryPath(doc, '$.*').map((m) => m.path)).toEqual([
      "$['a\\nb']",
      "$['\\u0001']",
      "$['it\\'s']",
      "$['back\\\\slash']",
    ])
  })
})
