import { DevError } from './errors'
import { formatRat, parseDecimal, rat, type Rat } from './units'

const mul = (a: Rat, b: Rat) => rat(a.n * b.n, a.d * b.d)
const div = (a: Rat, b: Rat) => {
  if (b.n === 0n) throw new DevError('Cannot divide by zero.')
  return rat(a.n * b.d, a.d * b.n)
}
const HUNDRED = rat(100n)
const isNeg = (r: Rat) => r.n < 0n
const cmp = (a: Rat, b: Rat) => {
  const x = a.n * b.d
  const y = b.n * a.d
  return x < y ? -1 : x > y ? 1 : 0
}

function nonNegative(text: string, label: string, max?: Rat): Rat {
  if (text.trim() === '') throw new DevError(`Enter ${label}.`)
  const r = parseDecimal(text)
  if (isNeg(r))
    throw new DevError(`${label[0]?.toUpperCase()}${label.slice(1)} cannot be negative.`)
  if (max && cmp(r, max) > 0)
    throw new DevError(`${label[0]?.toUpperCase()}${label.slice(1)} is too large.`)
  return r
}

/** Rounds a non-negative amount to whole cents, half up (the usual register rule). */
export function toCents(r: Rat): bigint {
  return (r.n * 200n + r.d) / (r.d * 2n)
}

const fromCents = (c: bigint): Rat => rat(c, 100n)

/** "1234.5" -> "1,234.50"; amounts only, no currency symbol. */
export function money(cents: bigint): string {
  const neg = cents < 0n
  const a = neg ? -cents : cents
  const whole = (a / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `${neg ? '-' : ''}${whole}.${(a % 100n).toString().padStart(2, '0')}`
}

const BIG = rat(10n ** 15n)

/** formatRat with trailing zeros kept: 23 -> "23.0". */
const fixed1 = (r: Rat) => {
  const t = formatRat(r, 1)
  return t.includes('.') ? t : `${t}.0`
}

// ------------------------------------------------------------------------- BMI

/** WHO adult classification (BMI in kg/m2). Bands are tested on the exact value, not the rounded one. */
export const WHO_BANDS: { label: string; from: Rat }[] = [
  { label: 'Underweight (severe thinness)', from: rat(0n) },
  { label: 'Underweight (moderate thinness)', from: rat(16n) },
  { label: 'Underweight (mild thinness)', from: rat(17n) },
  { label: 'Normal range', from: rat(185n, 10n) },
  { label: 'Overweight (pre-obese)', from: rat(25n) },
  { label: 'Obesity class I', from: rat(30n) },
  { label: 'Obesity class II', from: rat(35n) },
  { label: 'Obesity class III', from: rat(40n) },
]

export interface BmiInput {
  system: 'metric' | 'imperial'
  /** kg or lb */
  weight: string
  /** cm (metric) */
  height?: string
  /** feet and inches (imperial) */
  feet?: string
  inches?: string
}

export interface BmiResult {
  bmi: string
  category: string
  /** Weight range (in the user's unit) that gives BMI 18.5 to 24.99 at this height. */
  normalLow: string
  normalHigh: string
  unit: 'kg' | 'lb'
}

const KG_PER_LB = rat(45359237n, 100000000n) // exact by definition
const M_PER_IN = rat(254n, 10000n) // exact by definition

export function bmi(i: BmiInput): BmiResult {
  const imperial = i.system === 'imperial'
  const w = nonNegative(i.weight, 'a weight')
  let kg: Rat
  let m: Rat
  if (imperial) {
    kg = mul(w, KG_PER_LB)
    const ft = nonNegative(i.feet ?? '0', 'feet')
    const inch = nonNegative(i.inches ?? '0', 'inches')
    m = mul(rat(ft.n * 12n * inch.d + inch.n * ft.d, ft.d * inch.d), M_PER_IN)
  } else {
    kg = w
    m = div(nonNegative(i.height ?? '', 'a height'), HUNDRED)
  }
  const cm = mul(m, HUNDRED)
  if (cmp(cm, rat(50n)) < 0 || cmp(cm, rat(272n)) > 0)
    throw new DevError('Height must be between 50 cm and 272 cm (1 ft 8 in to 8 ft 11 in).')
  if (kg.n === 0n) throw new DevError('Weight must be greater than zero.')
  if (cmp(kg, rat(700n)) > 0) throw new DevError('Weight must be 700 kg (1543 lb) or less.')
  const m2 = mul(m, m)
  const value = div(kg, m2)
  let label = (WHO_BANDS[0] as { label: string }).label
  for (const b of WHO_BANDS) if (cmp(value, b.from) >= 0) label = b.label
  const toUnit = (k: Rat) => (imperial ? div(k, KG_PER_LB) : k)
  return {
    bmi: fixed1(value),
    category: label,
    normalLow: fixed1(toUnit(mul(rat(185n, 10n), m2))),
    normalHigh: fixed1(toUnit(mul(rat(25n), m2))),
    unit: imperial ? 'lb' : 'kg',
  }
}

// ------------------------------------------------------------------------- discount / sale price

export interface DiscountInput {
  mode: 'sale' | 'original'
  price: string
  /** One or two successive discounts, in percent. */
  percents: string[]
  /** Optional tax or VAT rate, in percent, typed by the user. */
  tax: string
}

export interface DiscountResult {
  /** Price before the discount (given, or worked backwards). */
  original: string
  steps: { percent: string; amount: string; price: string }[]
  sale: string
  saved: string
  tax: string | null
  total: string | null
}

/**
 * mode "sale": each discount is rounded to cents and subtracted in turn, like a till would.
 * mode "original": works back from a sale price and ONE percentage: sale / (1 - p/100), rounded to cents.
 */
export function discount(i: DiscountInput): DiscountResult {
  const price = nonNegative(i.price, 'a price', BIG)
  const percents = i.percents.filter((p) => p.trim() !== '')
  if (percents.length === 0) throw new DevError('Enter a discount percentage.')
  const pcts = percents.map((p) => nonNegative(p, 'the discount', rat(100n)))
  const taxRate = i.tax.trim() === '' ? null : nonNegative(i.tax, 'the tax rate', rat(1000n))
  let originalC: bigint
  let steps: DiscountResult['steps']
  let saleC: bigint
  if (i.mode === 'original') {
    if (pcts.length !== 1)
      throw new DevError('Working back to the original price uses one discount.')
    const p = pcts[0] as Rat
    if (cmp(p, rat(100n)) === 0) throw new DevError('A 100% discount has no single original price.')
    saleC = toCents(price)
    originalC = toCents(div(fromCents(saleC), sub1(p)))
    steps = [
      {
        percent: formatRat(p, 6),
        amount: money(originalC - saleC),
        price: money(saleC),
      },
    ]
  } else {
    originalC = toCents(price)
    saleC = originalC
    steps = pcts.map((p) => {
      const amount = toCents(mul(fromCents(saleC), div(p, HUNDRED)))
      saleC -= amount
      return { percent: formatRat(p, 6), amount: money(amount), price: money(saleC) }
    })
  }
  let tax: string | null = null
  let total: string | null = null
  if (taxRate) {
    const t = toCents(mul(fromCents(saleC), div(taxRate, HUNDRED)))
    tax = money(t)
    total = money(saleC + t)
  }
  return {
    original: money(originalC),
    steps,
    sale: money(saleC),
    saved: money(originalC - saleC),
    tax,
    total,
  }
}

/** 1 - p/100 as an exact rational. */
function sub1(p: Rat): Rat {
  const q = div(p, HUNDRED)
  return rat(q.d - q.n, q.d)
}

// ------------------------------------------------------------------------- tip and split

export interface TipInput {
  bill: string
  tipPercent: string
  people: string
}

export interface TipResult {
  tip: string
  total: string
  /** Amount for most people. */
  share: string
  /** When the total does not divide evenly: `extraPeople` pay `shareHigh` (one cent more). */
  shareHigh: string | null
  extraPeople: number
  people: number
}

export function tip(i: TipInput): TipResult {
  const bill = nonNegative(i.bill, 'the bill amount', BIG)
  const pct = nonNegative(i.tipPercent, 'the tip percentage', rat(1000n))
  const pplText = i.people.trim() === '' ? '1' : i.people.trim()
  if (!/^\d+$/.test(pplText)) throw new DevError('The number of people must be a whole number.')
  const people = Number(pplText)
  if (people < 1 || people > 1000)
    throw new DevError('The number of people must be from 1 to 1000.')
  const billC = toCents(bill)
  const tipC = toCents(mul(fromCents(billC), div(pct, HUNDRED)))
  const totalC = billC + tipC
  const n = BigInt(people)
  const low = totalC / n
  const extra = Number(totalC % n)
  return {
    tip: money(tipC),
    total: money(totalC),
    share: money(low),
    shareHigh: extra ? money(low + 1n) : null,
    extraPeople: extra,
    people,
  }
}
