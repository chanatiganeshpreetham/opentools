import { DevError } from './errors'
import { formatRat, parseDecimal, rat, type Rat } from './units'

// ---------------------------------------------------------------- percentages (exact rationals)

const HUNDRED = rat(100n)
const mul = (a: Rat, b: Rat) => rat(a.n * b.n, a.d * b.d)
const div = (a: Rat, b: Rat) => {
  if (b.n === 0n) throw new DevError('Cannot divide by zero.')
  return rat(a.n * b.d, a.d * b.n)
}
const add = (a: Rat, b: Rat) => rat(a.n * b.d + b.n * a.d, a.d * b.d)
const sub = (a: Rat, b: Rat) => rat(a.n * b.d - b.n * a.d, a.d * b.d)

export type PercentOp = 'of' | 'what' | 'change' | 'increase' | 'decrease'

/**
 * of:       a% of b
 * what:     a is what % of b
 * change:   percentage change from a to b
 * increase: b increased by a%      decrease: b decreased by a%
 */
export function percent(op: PercentOp, aText: string, bText: string, digits = 6): string {
  const a = parseDecimal(aText)
  const b = parseDecimal(bText)
  if (!Number.isInteger(digits) || digits < 0 || digits > 15)
    throw new DevError('Decimals must be from 0 to 15.')
  let r: Rat
  switch (op) {
    case 'of':
      r = mul(div(a, HUNDRED), b)
      break
    case 'what':
      r = mul(div(a, b), HUNDRED)
      break
    case 'change':
      r = mul(div(sub(b, a), a), HUNDRED)
      break
    case 'increase':
      r = mul(b, add(rat(1n), div(a, HUNDRED)))
      break
    case 'decrease':
      r = mul(b, sub(rat(1n), div(a, HUNDRED)))
      break
  }
  return formatRat(r, digits)
}

// ---------------------------------------------------------------- calendar dates (no time zones)

export interface Ymd {
  y: number
  m: number
  d: number
}

export function parseYmd(text: string): Ymd {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim())
  if (!m) throw new DevError('Enter a date as YYYY-MM-DD, for example 2024-02-29.')
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  if (y < 1 || mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo))
    throw new DevError(`"${text.trim()}" is not a real calendar date.`)
  return { y, m: mo, d }
}
export const formatYmd = ({ y, m, d }: Ymd) =>
  `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`

export const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
export function daysInMonth(y: number, m: number): number {
  return [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1] as number
}

/** Days since 1970-01-01 in the proleptic Gregorian calendar (integer arithmetic only). */
export function toDayNumber({ y, m, d }: Ymd): number {
  const yy = m <= 2 ? y - 1 : y
  const era = Math.floor(yy / 400)
  const yoe = yy - era * 400
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy
  return era * 146097 + doe - 719468
}
export function fromDayNumber(n: number): Ymd {
  const z = n + 719468
  const era = Math.floor(z / 146097)
  const doe = z - era * 146097
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365,
  )
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100))
  const mp = Math.floor((5 * doy + 2) / 153)
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1
  const m = mp < 10 ? mp + 3 : mp - 9
  return { y: yoe + era * 400 + (m <= 2 ? 1 : 0), m, d }
}

/** 0 = Sunday ... 6 = Saturday. */
export const weekday = (d: Ymd) => (((toDayNumber(d) + 4) % 7) + 7) % 7
export const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
]

/** Add whole months, clamping the day to the end of a shorter month (31 Jan + 1 month = 28/29 Feb). */
export function addMonths({ y, m, d }: Ymd, months: number): Ymd {
  const t = y * 12 + (m - 1) + months
  const ny = Math.floor(t / 12)
  const nm = (((t % 12) + 12) % 12) + 1
  if (ny < 1 || ny > 9999) throw new DevError('The result is outside the years 1 to 9999.')
  return { y: ny, m: nm, d: Math.min(d, daysInMonth(ny, nm)) }
}

export interface DateDelta {
  years: number
  months: number
  days: number
}

/** Years, months and days to add to `from` to reach `to` (from <= to); months are applied first with end-of-month clamping. */
export function dateDiff(from: Ymd, to: Ymd): DateDelta & { totalDays: number } {
  const a = toDayNumber(from)
  const b = toDayNumber(to)
  if (b < a) throw new DevError('The end date is before the start date.')
  let months = (to.y - from.y) * 12 + (to.m - from.m)
  let anchor = addMonths(from, months)
  if (toDayNumber(anchor) > b) {
    months -= 1
    anchor = addMonths(from, months)
  }
  return {
    years: Math.floor(months / 12),
    months: months % 12,
    days: b - toDayNumber(anchor),
    totalDays: b - a,
  }
}

export function addToDate(from: Ymd, delta: Partial<DateDelta>): Ymd {
  const withMonths = addMonths(from, (delta.years ?? 0) * 12 + (delta.months ?? 0))
  const n = toDayNumber(withMonths) + (delta.days ?? 0)
  const r = fromDayNumber(n)
  if (r.y < 1 || r.y > 9999) throw new DevError('The result is outside the years 1 to 9999.')
  return r
}

/** Business days from `from` (counted) up to `to` (not counted); `weekend` lists weekday numbers (0 = Sunday). No holidays. */
export function businessDays(from: Ymd, to: Ymd, weekend: number[] = [0, 6]): number {
  const a = toDayNumber(from)
  const b = toDayNumber(to)
  if (b < a) throw new DevError('The end date is before the start date.')
  if (weekend.some((w) => !Number.isInteger(w) || w < 0 || w > 6))
    throw new DevError('Weekend days must be 0 to 6.')
  let n = 0
  for (let d = a; d < b; d++) if (!weekend.includes((((d + 4) % 7) + 7) % 7)) n++
  return n
}
