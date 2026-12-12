// @vitest-environment node
import { writeFileSync } from 'node:fs'
import { DevError } from '../dev/errors'
import {
  cleanTable,
  compareReport,
  compareTables,
  filterRows,
  mergeTables,
  NO_CLEAN,
  parseIsoDate,
  parseNumber,
  planMerge,
  sortRows,
  splitByColumn,
  splitByRows,
  type Rows,
  type SortKey,
} from './tableOps'

const msg = (fn: () => unknown) => {
  try {
    fn()
  } catch (e) {
    if (e instanceof DevError) return e.message
    throw e
  }
  throw new Error('expected a DevError')
}
let seed = 2024
const rnd = (n: number) =>
  Math.floor(((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * n)

describe('merge', () => {
  const a: Rows = [
    ['id', 'name'],
    ['1', 'Ann'],
    ['2', 'Bob'],
  ]
  const b: Rows = [
    ['name', 'city', 'id'],
    ['Cy', 'Oslo', '3'],
  ]
  it('by header name: union of columns, missing cells empty, mismatches reported for confirmation', () => {
    const plan = planMerge(
      [
        { name: 'a.csv', rows: a },
        { name: 'b.csv', rows: b },
      ],
      'header',
    )
    expect(plan.columns).toEqual(['id', 'name', 'city'])
    expect(plan.mismatches).toEqual(['"a.csv" has no column "city"; those cells stay empty.'])
    expect(
      mergeTables(
        [
          { name: 'a.csv', rows: a },
          { name: 'b.csv', rows: b },
        ],
        'header',
      ),
    ).toEqual([
      ['id', 'name', 'city'],
      ['1', 'Ann', ''],
      ['2', 'Bob', ''],
      ['3', 'Cy', 'Oslo'],
    ])
  })
  it('identical headers give no mismatches; source column option', () => {
    const files = [
      { name: 'a', rows: a },
      {
        name: 'b',
        rows: [
          ['id', 'name'],
          ['9', 'Zed'],
        ],
      },
    ]
    expect(planMerge(files, 'header').mismatches).toEqual([])
    expect(mergeTables(files, 'header', { sourceColumn: true }).at(-1)).toEqual(['9', 'Zed', 'b'])
  })
  it('by position reports renamed headers and different widths', () => {
    const p = planMerge(
      [
        { name: 'a', rows: a },
        {
          name: 'b',
          rows: [
            ['x', 'y', 'z'],
            ['1', '2', '3'],
          ],
        },
      ],
      'position',
    )
    expect(p.mismatches.join(' ')).toContain('Column 1 is "id" in "a" but "x" in "b"')
    expect(p.mismatches.join(' ')).toContain('has 2 columns; the widest has 3')
    expect(p.columns).toEqual(['id', 'name', 'Column 3'])
  })
  it('duplicate header names make name matching impossible (error, never a guess); too few files', () => {
    expect(
      msg(() =>
        planMerge(
          [
            {
              name: 'a',
              rows: [
                ['x', 'x'],
                ['1', '2'],
              ],
            },
            { name: 'b', rows: a },
          ],
          'header',
        ),
      ),
    ).toContain('more than once')
    expect(msg(() => planMerge([{ name: 'a', rows: a }], 'header'))).toContain('at least two')
    expect(
      msg(() =>
        planMerge(
          [
            { name: 'a', rows: a },
            { name: 'e', rows: [] },
          ],
          'header',
        ),
      ),
    ).toContain('no rows')
  })
  it('property: rows are conserved and every value appears under the right header (200 random tables)', () => {
    const names = ['a', 'b', 'c', 'd', 'e']
    for (let t = 0; t < 200; t++) {
      const files = Array.from({ length: 2 + rnd(3) }, (_, f) => {
        const cols = [...names].sort(() => rnd(3) - 1).slice(0, 1 + rnd(5))
        return {
          name: `f${f}`,
          rows: [
            cols,
            ...Array.from({ length: rnd(5) }, () => cols.map(() => String(rnd(100)))),
          ] as Rows,
        }
      })
      const out = mergeTables(files, 'header')
      expect(out.length - 1).toBe(files.reduce((n, f) => n + f.rows.length - 1, 0))
      let o = 1
      for (const f of files)
        for (const row of f.rows.slice(1)) {
          f.rows[0]!.forEach((h, i) => expect(out[o]![out[0]!.indexOf(h)]).toBe(row[i]))
          o++
        }
    }
  })
})

describe('split', () => {
  const rows: Rows = [['k', 'v'], ...Array.from({ length: 10 }, (_, i) => [String(i % 3), `v${i}`])]
  it('by row count: header repeated, parts concatenate back to the original, names padded', () => {
    const parts = splitByRows(rows, 4)
    expect(parts.map((p) => p.name)).toEqual(['part-1', 'part-2', 'part-3'])
    expect(parts.every((p) => p.rows[0]![0] === 'k')).toBe(true)
    expect(parts.flatMap((p) => p.rows.slice(1))).toEqual(rows.slice(1))
    expect(
      splitByRows(
        Array.from({ length: 101 }, (_, i) => [String(i)]),
        1,
        false,
      ).at(0)!.name,
    ).toBe('part-001')
  })
  it('by column value: conservation, header per part, unsafe and colliding names, empty value', () => {
    const r: Rows = [
      ['k', 'v'],
      ['a/b', '1'],
      ['A/B', '2'],
      ['', '3'],
      ['..', '4'],
      ['a/b', '5'],
    ]
    const parts = splitByColumn(r, 0)
    expect(parts.map((p) => p.name)).toEqual(['a_b', 'A_B-2', '(empty)', 'sheet'])
    expect(parts.reduce((n, p) => n + p.rows.length - 1, 0)).toBe(5)
    expect(parts[0]!.rows).toEqual([
      ['k', 'v'],
      ['a/b', '1'],
      ['a/b', '5'],
    ])
  })
  it('errors', () => {
    expect(() => splitByRows(rows, 0)).toThrow(DevError)
    expect(() => splitByRows(rows, 1.5)).toThrow(DevError)
    expect(msg(() => splitByRows([['h']], 3))).toContain('no data rows')
    expect(() => splitByColumn(rows, 7)).toThrow(DevError)
    expect(
      msg(() => splitByColumn([['k'], ...Array.from({ length: 501 }, (_, i) => [String(i)])], 0)),
    ).toContain('501')
  })
})

describe('clean', () => {
  const input: Rows = [
    ['  Name ', 'Note', ''],
    ['  Ann  Lee ', 'a\r\nb', ''],
    ['', '', ''],
    ['bob', 'X  y', ''],
  ]
  it('each operation does what it says and counts changed cells exactly', () => {
    const r = cleanTable(input, {
      ...NO_CLEAN,
      trim: true,
      collapseSpaces: true,
      normaliseLineEndings: true,
      removeEmptyRows: true,
      removeEmptyColumns: true,
    })
    expect(r.rows).toEqual([
      ['Name', 'Note'],
      ['Ann Lee', 'a\nb'],
      ['bob', 'X y'],
    ])
    expect(r.removedRows).toBe(1)
    expect(r.removedColumns).toBe(1)
    expect(r.changedCells).toBe(4) // header, "Ann Lee", the line break, "X y"
  })
  it('case, find/replace (literal, not regex), drop and rename columns', () => {
    const r = cleanTable(
      [
        ['a.b', 'c'],
        ['x.y', 'z'],
      ],
      {
        ...NO_CLEAN,
        find: '.',
        replace: '-',
        textCase: 'upper',
        rename: { 1: 'C2' },
        dropColumns: [],
      },
    )
    expect(r.rows).toEqual([
      ['A-B', 'C2'],
      ['X-Y', 'Z'],
    ])
    expect(
      cleanTable(
        [
          ['a', 'b', 'c'],
          ['1', '2', '3'],
        ],
        { ...NO_CLEAN, dropColumns: [1] },
      ).rows,
    ).toEqual([
      ['a', 'c'],
      ['1', '3'],
    ])
    expect(() => cleanTable([['a']], { ...NO_CLEAN, dropColumns: [3] })).toThrow(DevError)
  })
  it('property: idempotent, and changedCells equals an independent recount (200 random tables)', () => {
    const pool = ['  x ', 'x', 'Y  z', '', 'a\r\nb', 'Ünï', ' ', '  q']
    for (let t = 0; t < 200; t++) {
      const rows: Rows = Array.from({ length: 1 + rnd(6) }, () =>
        Array.from({ length: 1 + rnd(4) }, () => pool[rnd(pool.length)]!),
      )
      const o = {
        ...NO_CLEAN,
        trim: !!rnd(2),
        collapseSpaces: !!rnd(2),
        normaliseLineEndings: !!rnd(2),
        textCase: (['none', 'upper', 'lower'] as const)[rnd(3)]!,
      }
      const once = cleanTable(rows, o)
      expect(cleanTable(once.rows, o).rows).toEqual(once.rows)
      expect(cleanTable(once.rows, o).changedCells).toBe(0)
      let recount = 0
      rows.forEach((r, i) => r.forEach((v, j) => v !== once.rows[i]![j] && recount++))
      expect(once.changedCells).toBe(recount)
    }
  })
})

describe('sort and filter', () => {
  const rows: Rows = [
    ['b', '10'],
    ['a', '9'],
    ['c', ''],
    ['d', 'x'],
    ['e', '9'],
  ]
  it('numbers sort numerically, unparseable after numbers, blanks last in both directions', () => {
    const k = (desc: boolean): SortKey[] => [{ col: 1, type: 'number', desc }]
    expect(sortRows(rows, k(false)).map((r) => r[0])).toEqual(['a', 'e', 'b', 'd', 'c'])
    expect(sortRows(rows, k(true)).map((r) => r[0])).toEqual(['b', 'a', 'e', 'd', 'c']) // stable among equal 9s
  })
  it('text, natural and multi-key sorting; ISO dates; non-ISO dates are not guessed', () => {
    expect(
      sortRows([['item10'], ['item2'], ['Item1']], [{ col: 0, type: 'natural', desc: false }]).map(
        (r) => r[0],
      ),
    ).toEqual(['Item1', 'item2', 'item10'])
    expect(
      sortRows(
        [
          ['b', '1'],
          ['a', '2'],
          ['a', '1'],
        ],
        [
          { col: 0, type: 'text', desc: false },
          { col: 1, type: 'number', desc: true },
        ],
      ).map((r) => r.join()),
    ).toEqual(['a,2', 'a,1', 'b,1'])
    const d = sortRows(
      [['2024-03-01'], ['2023-12-31'], ['03/04/2024'], ['2024-03-01 10:00']],
      [{ col: 0, type: 'date', desc: false }],
    )
    expect(d.map((r) => r[0])).toEqual([
      '2023-12-31',
      '2024-03-01',
      '2024-03-01 10:00',
      '03/04/2024',
    ])
    expect(parseIsoDate('2023-02-30')).toBeNull()
    expect(parseNumber('1e3')).toBe(1000)
    expect(parseNumber('0x10')).toBeNull()
    expect(parseNumber('')).toBeNull()
  })
  it('locale changes text order (Swedish puts a-ring after z)', () => {
    const r: Rows = [['å'], ['z'], ['a']]
    expect(sortRows(r, [{ col: 0, type: 'text', desc: false }], 'sv').map((x) => x[0])).toEqual([
      'a',
      'z',
      'å',
    ])
    expect(sortRows(r, [{ col: 0, type: 'text', desc: false }], 'en').map((x) => x[0])).toEqual(
      ['å', 'a', 'z'].sort((x, y) => x.localeCompare(y, 'en')),
    )
  })
  it('filters: contains, equals, numeric comparison, empty, case option, AND; non-numbers never match gt/lt', () => {
    const t: Rows = [
      ['Apple', '5'],
      ['apple pie', '12'],
      ['Berry', ''],
      ['cherry', 'n/a'],
    ]
    expect(
      filterRows(t, [{ col: 0, op: 'contains', value: 'APPLE', ignoreCase: true }]).length,
    ).toBe(2)
    expect(
      filterRows(t, [{ col: 0, op: 'contains', value: 'APPLE', ignoreCase: false }]).length,
    ).toBe(0)
    expect(
      filterRows(t, [{ col: 0, op: 'equals', value: 'Apple', ignoreCase: false }]).length,
    ).toBe(1)
    expect(
      filterRows(t, [{ col: 1, op: 'gt', value: '6', ignoreCase: false }]).map((r) => r[0]),
    ).toEqual(['apple pie'])
    expect(filterRows(t, [{ col: 1, op: 'lt', value: '100', ignoreCase: false }]).length).toBe(2)
    expect(
      filterRows(t, [{ col: 1, op: 'empty', value: '', ignoreCase: false }]).map((r) => r[0]),
    ).toEqual(['Berry'])
    expect(
      filterRows(t, [
        { col: 1, op: 'notempty', value: '', ignoreCase: false },
        { col: 0, op: 'contains', value: 'e', ignoreCase: true },
      ]).length,
    ).toBe(3)
  })
  it('property: result is a permutation, ordered, and stable (300 random tables)', () => {
    for (let t = 0; t < 300; t++) {
      const rs: Rows = Array.from({ length: rnd(30) }, (_, i) => [String(rnd(5)), String(i)])
      const desc = !!rnd(2)
      const out = sortRows(rs, [{ col: 0, type: 'number', desc }])
      expect(out.map((r) => r[1]).sort()).toEqual(rs.map((r) => r[1]).sort())
      for (let i = 1; i < out.length; i++) {
        const x = Number(out[i - 1]![0])
        const y = Number(out[i]![0])
        expect(desc ? x >= y : x <= y).toBe(true)
        if (x === y) expect(Number(out[i - 1]![1])).toBeLessThan(Number(out[i]![1])) // stable
      }
    }
  })
  it('dumps random cases for the Python oracle when OT_SORT_DUMP is set', () => {
    const f = process.env.OT_SORT_DUMP
    if (!f) return
    const cases = Array.from({ length: 300 }, () => {
      const rs: Rows = Array.from({ length: 1 + rnd(25) }, (_, i) => [
        ['', '5', '-3.5', '1e2', 'x', '10', '2'][rnd(7)]!,
        ['2024-01-05', '2023-12-31', '', 'junk', '2024-01-05 10:30'][rnd(5)]!,
        'abcdefgh'[rnd(8)]!,
        String(i),
      ])
      const keys: SortKey[] = [
        { col: rnd(3), type: (['number', 'date', 'text'] as const)[rnd(3)]!, desc: !!rnd(2) },
      ]
      if (rnd(2)) keys.push({ col: 2, type: 'text', desc: !!rnd(2) })
      return { rows: rs, keys, out: sortRows(rs, keys, 'en') }
    })
    writeFileSync(f, JSON.stringify(cases))
  })
})

describe('compare', () => {
  const a: Rows = [
    ['id', 'name', 'qty'],
    ['1', 'Ann', '5'],
    ['2', 'Bob', '6'],
    ['3', 'Cy', '7'],
  ]
  const b: Rows = [
    ['id', 'qty', 'name', 'new'],
    ['1', '5', 'Ann', 'x'],
    ['2', '9', 'Bobby', ''],
    ['4', '1', 'Dee', ''],
  ]
  it('reports added, removed and cell-level changes; columns matched by name; order irrelevant', () => {
    const r = compareTables(a, b, 'id')
    expect(r.added).toEqual([['4', '1', 'Dee', '']])
    expect(r.removed).toEqual([['3', 'Cy', '7']])
    expect(r.changes).toEqual([
      { key: '2', column: 'name', before: 'Bob', after: 'Bobby' },
      { key: '2', column: 'qty', before: '6', after: '9' },
    ])
    expect(r.unchangedRows).toBe(1)
    expect(compareReport(r)).toEqual([
      ['Type', 'Key', 'Column', 'Before', 'After'],
      ['added', '4', '', '', '4 | 1 | Dee | '],
      ['removed', '3', '', '3 | Cy | 7', ''],
      ['changed', '2', 'name', 'Bob', 'Bobby'],
      ['changed', '2', 'qty', '6', '9'],
    ])
  })
  it('duplicate keys are an error (never guessed); missing key column; no header', () => {
    expect(msg(() => compareTables([['id'], ['1'], ['1']], [['id'], ['1']], 'id'))).toContain(
      '"1" appears more than once in the first file',
    )
    expect(msg(() => compareTables([['id'], ['1']], [['id'], ['2'], ['2']], 'id'))).toContain(
      'second file',
    )
    expect(msg(() => compareTables(a, b, 'nope'))).toContain('"nope"')
    expect(msg(() => compareTables([], b, 'id'))).toContain('header')
  })
  it('property: applying the reported diff to A reproduces B on the shared columns (200 random pairs)', () => {
    for (let t = 0; t < 200; t++) {
      const mk = () => {
        const keys = Array.from({ length: 8 }, (_, i) => String(i)).filter(() => rnd(3) > 0)
        return [['k', 'x', 'y'], ...keys.map((k) => [k, String(rnd(3)), String(rnd(3))])] as Rows
      }
      const A = mk()
      const B = mk()
      const r = compareTables(A, B, 'k')
      const state = new Map(A.slice(1).map((row) => [row[0]!, [...row]]))
      for (const row of r.removed) state.delete(row[0]!)
      for (const c of r.changes) state.get(c.key)![['k', 'x', 'y'].indexOf(c.column)] = c.after
      for (const row of r.added) state.set(row[0]!, [...row])
      const want = new Map(B.slice(1).map((row) => [row[0]!, row]))
      expect([...state].sort()).toEqual([...want].sort())
    }
  })
})
