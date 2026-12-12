// @vitest-environment node
import fx from './csvstats.fixtures.json'
import { DevError } from './errors'
import { columnStats, csvStats } from './csvstats'

const err = (fn: () => unknown) => {
  try {
    fn()
  } catch (e) {
    if (e instanceof DevError) return e.message
    throw e
  }
  return ''
}

describe('statistics against Python fractions/decimal', () => {
  it(`${fx.length} random CSV files give identical columns`, () => {
    const bad = fx.filter((c) => {
      // Python drops rows that are completely blank lines, like the tool; compare only fields the tool reports
      const got = csvStats(c.csv, { delimiter: ',' })
      return (
        got.rows !== c.rows ||
        JSON.stringify(got.columns.map(strip)) !== JSON.stringify(c.columns.map(strip))
      )
    })
    expect(bad.slice(0, 1)).toEqual([])
  })
})
const sortKeys = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(sortKeys)
    : v && typeof v === 'object'
      ? Object.fromEntries(
          Object.entries(v)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([k, x]) => [k, sortKeys(x)]),
        )
      : v
const strip = (c: unknown) => sortKeys(c)

describe('hand-checked values', () => {
  it('textbook data set', () => {
    const s = columnStats('x', ['2', '4', '4', '4', '5', '5', '7', '9'])
    expect(s.numeric).toMatchObject({
      sum: '40',
      mean: '5',
      median: '4.5',
      min: '2',
      max: '9',
      stdevPop: '2',
    })
    expect(s.numeric?.stdevSample).toBe('2.138089935')
    expect(s.numeric).toMatchObject({ q1: '4', q3: '5.5' })
  })
  it('exact decimals (0.1 + 0.2) and single values', () => {
    expect(columnStats('x', ['0.1', '0.2']).numeric?.sum).toBe('0.3')
    const one = columnStats('x', ['7']).numeric
    expect(one).toMatchObject({ median: '7', stdevPop: '0', stdevSample: null })
  })
  it('classifies text, empty and mixed columns and counts blanks', () => {
    expect(columnStats('x', ['', ' ', '']).kind).toBe('empty')
    const t = columnStats('x', ['a', 'b', 'a', '', '12'])
    expect(t).toMatchObject({ kind: 'text', empty: 1, distinct: 3 })
    expect(t.text?.mostCommon[0]).toEqual({ value: 'a', count: 2 })
    expect(columnStats('x', ['1', '1,5']).kind).toBe('text') // no guessing about decimal commas
  })
  it('handles header options, ragged rows and bad input', () => {
    const r = csvStats('a,b\n1,2\n3\n', { delimiter: ',' })
    expect(r.rows).toBe(2)
    expect(r.warnings.join()).toContain('fewer cells')
    expect(
      csvStats('1,2\n3,4', { delimiter: ',', header: false }).columns.map((c) => c.name),
    ).toEqual(['column_1', 'column_2'])
    expect(err(() => csvStats(''))).toContain('Enter some CSV')
    expect(err(() => csvStats('a\n1', { digits: 99 }))).toContain('0 to 15')
    expect(csvStats('a,b').warnings.join()).toContain('no data rows')
  })
})
