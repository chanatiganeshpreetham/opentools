import { DevError } from '../dev/errors'
import { dedupe, type DedupeOptions } from './dedupe'

const base: DedupeOptions = {
  columns: [],
  caseInsensitive: false,
  trim: false,
  normalizeUnicode: false,
  keep: 'first',
  hasHeader: false,
}
const run = (rows: string[][], o: Partial<DedupeOptions> = {}) => dedupe(rows, { ...base, ...o })

describe('dedupe', () => {
  it('removes exact duplicate rows, keeping the first and the input order', () => {
    const r = run([
      ['a', '1'],
      ['b', '2'],
      ['a', '1'],
      ['c', '3'],
      ['b', '2'],
    ])
    expect(r.rows).toEqual([
      ['a', '1'],
      ['b', '2'],
      ['c', '3'],
    ])
    expect(r.removedRows).toEqual([3, 5])
    expect(r.removed).toBe(2)
    expect(r.kept).toBe(3)
  })
  it('keep last keeps the final occurrence in its own position', () => {
    const r = run(
      [
        ['a', '1'],
        ['b', '2'],
        ['a', '1'],
        ['c', '3'],
      ],
      { keep: 'last' },
    )
    expect(r.rows).toEqual([
      ['b', '2'],
      ['a', '1'],
      ['c', '3'],
    ])
    expect(r.removedRows).toEqual([1])
  })
  it('header is never removed or compared and row numbers count it', () => {
    const r = run(
      [
        ['id', 'id'],
        ['id', 'id'],
        ['x', 'y'],
        ['x', 'y'],
      ],
      { hasHeader: true },
    )
    expect(r.rows).toEqual([
      ['id', 'id'],
      ['id', 'id'],
      ['x', 'y'],
    ])
    expect(r.removedRows).toEqual([4])
  })
  it('key columns only: other columns may differ', () => {
    const r = run(
      [
        ['a@x.com', 'Ann'],
        ['a@x.com', 'Anna'],
        ['b@x.com', 'Bob'],
      ],
      { columns: [0] },
    )
    expect(r.rows).toEqual([
      ['a@x.com', 'Ann'],
      ['b@x.com', 'Bob'],
    ])
  })
  it('case, whitespace and Unicode options are independent and off by default', () => {
    const rows = [['Ann'], ['ann'], [' Ann '], ['café'], ['café']]
    expect(run(rows).removed).toBe(0)
    expect(run(rows, { caseInsensitive: true }).removedRows).toEqual([2])
    expect(run(rows, { trim: true }).removedRows).toEqual([3])
    expect(run(rows, { normalizeUnicode: true }).removedRows).toEqual([5])
    expect(run(rows, { caseInsensitive: true, trim: true, normalizeUnicode: true }).kept).toBe(2)
  })
  it('field boundaries cannot collide: ("ab","c") is not ("a","bc")', () => {
    expect(
      run([
        ['ab', 'c'],
        ['a', 'bc'],
      ]).removed,
    ).toBe(0)
    expect(
      run([
        ['a|1:b', 'c'],
        ['a', '1:b|c'],
      ]).removed,
    ).toBe(0)
  })
  it('empty string, missing cells and short rows compare as empty', () => {
    expect(run([['a', ''], ['a']]).removed).toBe(1)
    expect(run([[''], ['']]).removed).toBe(1)
    expect(run([]).rows).toEqual([])
    expect(run([['h']], { hasHeader: true }).rows).toEqual([['h']])
  })
  it('rejects columns that do not exist', () => {
    expect(() => run([['a']], { columns: [1] })).toThrow(DevError)
    expect(() => run([['a']], { columns: [-1] })).toThrow(DevError)
  })
  it('hostile keys (__proto__, constructor) are ordinary data', () => {
    const r = run([['__proto__'], ['constructor'], ['__proto__'], ['toString']])
    expect(r.rows).toEqual([['__proto__'], ['constructor'], ['toString']])
  })
  it('property: 300 random tables match a brute-force O(n^2) reference', () => {
    let seed = 7
    const rnd = (n: number) =>
      Math.floor(((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * n)
    const pool = ['a', 'A', ' a', 'b', '', 'é', 'é']
    for (let t = 0; t < 300; t++) {
      const cols = 1 + rnd(3)
      const rows = Array.from({ length: 1 + rnd(12) }, () =>
        Array.from({ length: cols }, () => pool[rnd(pool.length)]!),
      )
      const o: DedupeOptions = {
        columns: rnd(2) ? [rnd(cols)] : [],
        caseInsensitive: !!rnd(2),
        trim: !!rnd(2),
        normalizeUnicode: !!rnd(2),
        keep: rnd(2) ? 'first' : 'last',
        hasHeader: false,
      }
      const f = (s: string) => {
        let v = s
        if (o.trim) v = v.trim()
        if (o.normalizeUnicode) v = v.normalize('NFC')
        if (o.caseInsensitive) v = v.toLowerCase()
        return v
      }
      const idx = o.columns.length ? o.columns : rows[0] ? rows[0].map((_, i) => i) : []
      const same = (a: string[], b: string[]) => idx.every((c) => f(a[c] ?? '') === f(b[c] ?? ''))
      const expected = rows.filter((row, i) =>
        o.keep === 'first'
          ? !rows.slice(0, i).some((p) => same(p, row))
          : !rows.slice(i + 1).some((p) => same(p, row)),
      )
      expect(run(rows, o).rows).toEqual(expected)
    }
  })
  it('handles 100,000 rows quickly', () => {
    const rows = Array.from({ length: 100_000 }, (_, i) => [String(i % 1000), 'x'])
    const t = performance.now()
    expect(run(rows).kept).toBe(1000)
    expect(performance.now() - t).toBeLessThan(2000)
  })
})
