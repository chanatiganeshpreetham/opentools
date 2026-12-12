// @vitest-environment node
import fx from './money.fixtures.json'
import { DevError } from './errors'
import { bmi, discount, money, tip, toCents } from './money'
import { rat } from './units'

const fails = (fn: () => unknown): string => {
  try {
    fn()
  } catch (e) {
    if (e instanceof DevError) return e.message
    throw e
  }
  throw new Error('expected a DevError')
}

describe('discount / sale price (oracle: Python decimal, ROUND_HALF_UP per step)', () => {
  it('300 random cases (1-2 discounts, optional tax) match every figure', () => {
    for (const c of fx.discount) {
      const r = discount({ mode: 'sale', price: c.price, percents: c.pcts, tax: c.tax ?? '' })
      expect(r.original, JSON.stringify(c)).toBe(c.original)
      expect(
        r.steps.map((s) => [s.amount, s.price]),
        JSON.stringify(c),
      ).toEqual(c.steps.map((s) => [s[1], s[2]]))
      expect(r.sale, JSON.stringify(c)).toBe(c.sale)
      expect(r.saved, JSON.stringify(c)).toBe(c.saved)
      expect(r.tax, JSON.stringify(c)).toBe(c.taxAmt ?? null)
      expect(r.total, JSON.stringify(c)).toBe(c.total ?? null)
    }
  })
  it('150 working-back cases match', () => {
    for (const c of fx.original) {
      const r = discount({ mode: 'original', price: c.sale, percents: [c.pct], tax: '' })
      expect(r.original, JSON.stringify(c)).toBe(c.original)
      expect(r.saved, JSON.stringify(c)).toBe(c.saved)
    }
  })
  it('hand examples avoid binary floating point errors', () => {
    const r = discount({ mode: 'sale', price: '19.99', percents: ['15'], tax: '8.875' })
    expect(r.steps[0]).toEqual({ percent: '15', amount: '3.00', price: '16.99' })
    expect(r.sale).toBe('16.99')
    expect(r.tax).toBe('1.51')
    expect(r.total).toBe('18.50')
    expect(discount({ mode: 'sale', price: '1.005', percents: ['0'], tax: '' }).sale).toBe('1.01')
    expect(discount({ mode: 'sale', price: '1,000.00', percents: ['10'], tax: '' }).sale).toBe(
      '900.00',
    )
  })
  it('refuses empty, negative, over-100 and impossible input', () => {
    expect(fails(() => discount({ mode: 'sale', price: '', percents: ['10'], tax: '' }))).toContain(
      'Enter a price',
    )
    expect(
      fails(() => discount({ mode: 'sale', price: '-5', percents: ['10'], tax: '' })),
    ).toContain('cannot be negative')
    expect(
      fails(() => discount({ mode: 'sale', price: '5', percents: ['101'], tax: '' })),
    ).toContain('too large')
    expect(fails(() => discount({ mode: 'sale', price: '5', percents: [''], tax: '' }))).toContain(
      'Enter a discount',
    )
    expect(
      fails(() => discount({ mode: 'sale', price: 'abc', percents: ['5'], tax: '' })),
    ).toContain('Enter a number')
    expect(
      fails(() => discount({ mode: 'original', price: '5', percents: ['100'], tax: '' })),
    ).toContain('100%')
    expect(
      fails(() => discount({ mode: 'original', price: '5', percents: ['10', '5'], tax: '' })),
    ).toContain('one discount')
  })
})

describe('tip and split (oracle: Python decimal; shares always add up to the total)', () => {
  it('300 random cases match tip, total, share, high share and count', () => {
    for (const c of fx.tip) {
      const r = tip({ bill: c.bill, tipPercent: c.pct, people: String(c.n) })
      expect(r.tip, JSON.stringify(c)).toBe(c.tip)
      expect(r.total, JSON.stringify(c)).toBe(c.total)
      expect(r.share, JSON.stringify(c)).toBe(c.share)
      expect(r.shareHigh, JSON.stringify(c)).toBe(c.high)
      expect(r.extraPeople, JSON.stringify(c)).toBe(c.extra)
    }
  })
  it('the shares add up to the total exactly', () => {
    for (const c of fx.tip) {
      const r = tip({ bill: c.bill, tipPercent: c.pct, people: String(c.n) })
      const toC = (s: string) => BigInt(s.replace(/[.,]/g, ''))
      const sum =
        toC(r.share) * BigInt(r.people - r.extraPeople) +
        (r.shareHigh ? toC(r.shareHigh) * BigInt(r.extraPeople) : 0n)
      expect(sum, JSON.stringify(c)).toBe(toC(r.total))
    }
  })
  it('hand example and defaults', () => {
    const r = tip({ bill: '86.40', tipPercent: '18', people: '4' })
    expect(r).toMatchObject({
      tip: '15.55',
      total: '101.95',
      share: '25.48',
      shareHigh: '25.49',
      extraPeople: 3,
    })
    expect(tip({ bill: '10', tipPercent: '0', people: '' })).toMatchObject({
      total: '10.00',
      people: 1,
      shareHigh: null,
    })
  })
  it('refuses bad people counts and amounts', () => {
    expect(fails(() => tip({ bill: '10', tipPercent: '10', people: '0' }))).toContain('1 to 1000')
    expect(fails(() => tip({ bill: '10', tipPercent: '10', people: '1.5' }))).toContain(
      'whole number',
    )
    expect(fails(() => tip({ bill: '10', tipPercent: '10', people: '1001' }))).toContain(
      '1 to 1000',
    )
    expect(fails(() => tip({ bill: '', tipPercent: '10', people: '2' }))).toContain(
      'Enter the bill',
    )
    expect(fails(() => tip({ bill: '10', tipPercent: '-1', people: '2' }))).toContain(
      'cannot be negative',
    )
  })
})

describe('BMI (oracle: Python Fraction with the exact lb/in definitions; WHO bands)', () => {
  it('300 random metric and imperial cases plus exact band boundaries match', () => {
    expect(fx.bmi.length).toBeGreaterThan(300)
    for (const c of fx.bmi) {
      const r = bmi({
        system: c.system as 'metric' | 'imperial',
        weight: c.weight,
        height: c.height,
        feet: c.feet,
        inches: c.inches,
      })
      expect(r.bmi, JSON.stringify(c)).toBe(c.bmi)
      expect(r.category, JSON.stringify(c)).toBe(c.cat)
      expect(r.normalLow, JSON.stringify(c)).toBe(c.lo)
      expect(r.normalHigh, JSON.stringify(c)).toBe(c.hi)
      expect(r.unit).toBe(c.unit)
    }
  })
  it('bands are decided on the exact value, not the rounded one', () => {
    // 2 m, 73.99 kg = BMI 18.4975 -> shows 18.5 but is still "mild thinness"
    const r = bmi({ system: 'metric', weight: '73.99', height: '200' })
    expect(r.bmi).toBe('18.5')
    expect(r.category).toBe('Underweight (mild thinness)')
    expect(bmi({ system: 'metric', weight: '74', height: '200' }).category).toBe('Normal range')
  })
  it('refuses empty, zero, negative and implausible values', () => {
    expect(fails(() => bmi({ system: 'metric', weight: '', height: '170' }))).toContain(
      'Enter a weight',
    )
    expect(fails(() => bmi({ system: 'metric', weight: '70', height: '' }))).toContain(
      'Enter a height',
    )
    expect(fails(() => bmi({ system: 'metric', weight: '0', height: '170' }))).toContain(
      'greater than zero',
    )
    expect(fails(() => bmi({ system: 'metric', weight: '-5', height: '170' }))).toContain(
      'cannot be negative',
    )
    expect(fails(() => bmi({ system: 'metric', weight: '70', height: '20' }))).toContain(
      'between 50 cm',
    )
    expect(fails(() => bmi({ system: 'metric', weight: '70', height: '300' }))).toContain(
      'between 50 cm',
    )
    expect(fails(() => bmi({ system: 'metric', weight: '701', height: '170' }))).toContain('700 kg')
    expect(
      fails(() => bmi({ system: 'imperial', weight: '150', feet: '0', inches: '0' })),
    ).toContain('between 50 cm')
  })
})

describe('money helpers', () => {
  it('toCents rounds half up and money groups thousands', () => {
    expect(toCents(rat(1005n, 1000n))).toBe(101n)
    expect(toCents(rat(1004n, 1000n))).toBe(100n)
    expect(money(123456789n)).toBe('1,234,567.89')
    expect(money(5n)).toBe('0.05')
    expect(money(-250n)).toBe('-2.50')
  })
})
