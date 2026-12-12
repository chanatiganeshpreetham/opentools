// @vitest-environment node
import fixtures from './calc.fixtures.json'
import { DevError } from './errors'
import {
  addMonths,
  addToDate,
  businessDays,
  dateDiff,
  daysInMonth,
  formatYmd,
  fromDayNumber,
  parseYmd,
  percent,
  toDayNumber,
  weekday,
} from './calc'

const err = (fn: () => unknown) => {
  try {
    fn()
  } catch (e) {
    if (e instanceof DevError) return e.message
    throw e
  }
  return ''
}

describe('percentages against Python Fraction', () => {
  it('400 random cases (including division by zero) agree', () => {
    const bad: unknown[] = []
    for (const c of fixtures.pct) {
      let got: string | null
      try {
        got = percent(c.op as never, c.a, c.b, 6)
      } catch (e) {
        if (!(e instanceof DevError)) throw e
        got = null
      }
      if (got !== c.out) bad.push([c, got])
    }
    expect(bad.slice(0, 3)).toEqual([])
  })
  it('hand tables and errors', () => {
    expect(percent('of', '15', '200')).toBe('30')
    expect(percent('what', '30', '200')).toBe('15')
    expect(percent('change', '80', '100')).toBe('25')
    expect(percent('change', '100', '80')).toBe('-20')
    expect(percent('increase', '10', '50')).toBe('55')
    expect(percent('decrease', '10', '50')).toBe('45')
    expect(percent('of', '0.1', '0.2', 15)).toBe('0.0002') // no 0.00020000000000000001 artefact
    expect(err(() => percent('what', '5', '0'))).toContain('divide by zero')
    expect(err(() => percent('change', '0', '5'))).toContain('divide by zero')
    expect(err(() => percent('of', 'x', '5'))).toContain('Enter a number')
  })
})

describe('calendar dates against Python datetime and dateutil.relativedelta', () => {
  it('day numbers round trip over 1 CE to 9999 CE and match known anchors', () => {
    expect(toDayNumber({ y: 1970, m: 1, d: 1 })).toBe(0)
    expect(toDayNumber({ y: 2000, m: 3, d: 1 })).toBe(11017)
    for (let n = -719162; n <= 2932896; n += 997) expect(toDayNumber(fromDayNumber(n))).toBe(n)
    expect(formatYmd(fromDayNumber(toDayNumber({ y: 9999, m: 12, d: 31 })))).toBe('9999-12-31')
  })
  it('600 random pairs: y/m/d difference, total days, weekday, business days, adding a delta', () => {
    const bad: string[] = []
    for (const c of fixtures.dates) {
      const a = parseYmd(c.a)
      const b = parseYmd(c.b)
      const d = dateDiff(a, b)
      if (
        d.years !== c.years ||
        d.months !== c.months ||
        d.days !== c.days ||
        d.totalDays !== c.total
      )
        bad.push(`diff ${c.a} ${c.b}`)
      if (weekday(a) !== c.weekdayA) bad.push(`weekday ${c.a}`)
      if (businessDays(a, b, c.weekend) !== c.business) bad.push(`business ${c.a} ${c.b}`)
      let added: string | null
      try {
        added = formatYmd(addToDate(a, c.add))
      } catch {
        added = null
      }
      if (added !== c.added) bad.push(`add ${c.a} ${JSON.stringify(c.add)} ${added} vs ${c.added}`)
    }
    expect(bad.slice(0, 5)).toEqual([])
  })
  it('end-of-month and leap rules', () => {
    expect(formatYmd(addMonths(parseYmd('2023-01-31'), 1))).toBe('2023-02-28')
    expect(formatYmd(addMonths(parseYmd('2024-01-31'), 1))).toBe('2024-02-29')
    expect(formatYmd(addMonths(parseYmd('2024-02-29'), 12))).toBe('2025-02-28')
    expect([
      daysInMonth(1900, 2),
      daysInMonth(2000, 2),
      daysInMonth(2100, 2),
      daysInMonth(2024, 2),
    ]).toEqual([28, 29, 28, 29])
    expect(dateDiff(parseYmd('2000-02-29'), parseYmd('2024-02-28'))).toMatchObject({
      years: 23,
      months: 11,
      days: 30,
    })
    expect(dateDiff(parseYmd('2024-03-31'), parseYmd('2024-03-31'))).toEqual({
      years: 0,
      months: 0,
      days: 0,
      totalDays: 0,
    })
  })
  it('rejects invalid input', () => {
    for (const bad of [
      '',
      '2023-02-29',
      '2023-13-01',
      '2023-00-10',
      '23-01-01',
      '2023/01/01',
      '0000-01-01',
      '2023-1-1',
    ])
      expect(err(() => parseYmd(bad))).not.toBe('')
    expect(err(() => dateDiff(parseYmd('2024-02-02'), parseYmd('2024-02-01')))).toContain('before')
    expect(err(() => addToDate(parseYmd('9999-12-31'), { days: 1 }))).toContain('outside')
    expect(err(() => businessDays(parseYmd('2024-01-01'), parseYmd('2024-01-05'), [9]))).toContain(
      '0 to 6',
    )
  })
})
