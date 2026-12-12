// @vitest-environment node
import fx from './loan.fixtures.json'
import { DevError } from './errors'
import { loan, scheduleCsv, type Ppy } from './loan'

const err = (fn: () => unknown) => {
  try {
    fn()
  } catch (e) {
    if (e instanceof DevError) return e.message
    throw e
  }
  return ''
}
const cents = (s: string) => BigInt(s.replace('.', ''))

describe('loan against a Python Decimal implementation of the same rule', () => {
  it(`${fx.length} loans: payment, totals and every schedule row are identical`, () => {
    const bad = fx.filter((c) => {
      const r = loan({
        principal: c.principal,
        annualRate: c.rate,
        periods: c.n,
        perYear: c.ppy as Ppy,
      })
      const rows = r.rows.map((x) => [x.n, x.payment, x.interest, x.principal, x.balance])
      return (
        r.payment !== c.payment ||
        r.totalPaid !== c.totalPaid ||
        r.totalInterest !== c.totalInterest ||
        JSON.stringify(rows) !== JSON.stringify(c.rows)
      )
    })
    expect(bad.slice(0, 2)).toEqual([])
  })
})

describe('independent properties', () => {
  it('textbook values', () => {
    expect(loan({ principal: '200000', annualRate: '6', periods: 360, perYear: 12 }).payment).toBe(
      '1199.10',
    )
    expect(loan({ principal: '100000', annualRate: '5', periods: 360, perYear: 12 }).payment).toBe(
      '536.82',
    )
    expect(loan({ principal: '1200', annualRate: '0', periods: 12, perYear: 12 }).payment).toBe(
      '100.00',
    )
  })
  it('the balance ends at exactly 0, principal repaid equals the amount, and totals add up', () => {
    for (const c of fx) {
      const r = loan({
        principal: c.principal,
        annualRate: c.rate,
        periods: c.n,
        perYear: c.ppy as Ppy,
      })
      const last = r.rows[r.rows.length - 1]!
      expect(last.balance).toBe('0.00')
      expect(r.rows.reduce((s, x) => s + cents(x.principal), 0n)).toBe(
        cents(
          c.principal.includes('.')
            ? c.principal.padEnd(c.principal.indexOf('.') + 3, '0')
            : `${c.principal}.00`,
        ),
      )
      expect(r.rows.reduce((s, x) => s + cents(x.interest), 0n)).toBe(cents(r.totalInterest))
      expect(r.rows.every((x) => cents(x.payment) === cents(x.principal) + cents(x.interest))).toBe(
        true,
      )
      expect(
        r.rows.every((x, i) => i === 0 || cents(x.balance) <= cents(r.rows[i - 1]!.balance)),
      ).toBe(true)
    }
  })
  it('a single payment repays amount plus one period of interest; the first interest is exact', () => {
    const r = loan({ principal: '1000', annualRate: '12', periods: 1, perYear: 12 })
    expect(r.rows).toEqual([
      { n: 1, payment: '1010.00', interest: '10.00', principal: '1000.00', balance: '0.00' },
    ])
    expect(
      loan({ principal: '100000', annualRate: '6', periods: 360, perYear: 12 }).rows[0]?.interest,
    ).toBe('500.00')
  })
  it('rejects bad input', () => {
    const base = { principal: '1000', annualRate: '5', periods: 12, perYear: 12 as Ppy }
    expect(err(() => loan({ ...base, principal: '0' }))).toContain('more than zero')
    expect(err(() => loan({ ...base, principal: '10.005' }))).toContain('2 decimal')
    expect(err(() => loan({ ...base, principal: 'abc' }))).toContain('number')
    expect(err(() => loan({ ...base, annualRate: '-1' }))).toContain('negative')
    expect(err(() => loan({ ...base, periods: 0 }))).toContain('whole number')
    expect(err(() => loan({ ...base, periods: 1201 }))).toContain('1200')
    expect(err(() => loan({ ...base, periods: 1.5 }))).toContain('whole number')
    expect(err(() => loan({ ...base, perYear: 7 as Ppy }))).toContain('often')
    expect(err(() => loan({ ...base, principal: '0.01', periods: 3 }))).toContain(
      'less than one cent',
    )
    expect(err(() => loan({ ...base, annualRate: '20000' }))).toContain('10,000')
  })
  it('CSV export has a header and one line per payment', () => {
    const r = loan({ principal: '1000', annualRate: '5', periods: 3, perYear: 12 })
    const lines = scheduleCsv(r.rows).split('\r\n')
    expect(lines[0]).toBe('Payment number,Payment,Interest,Principal,Balance')
    expect(lines).toHaveLength(4)
  })
})
