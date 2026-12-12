import { DevError } from './errors'
import { parseDecimal, rat, type Rat } from './units'

export const PERIODS_PER_YEAR = [12, 26, 52, 4, 2, 1] as const
export type Ppy = (typeof PERIODS_PER_YEAR)[number]

export interface LoanInput {
  /** Amount borrowed, e.g. "250000.00". */
  principal: string
  /** Nominal annual rate in percent, e.g. "6.5". Interest per period is rate / payments per year. */
  annualRate: string
  /** Number of payments. */
  periods: number
  perYear: Ppy
}

export interface Row {
  n: number
  payment: string
  interest: string
  principal: string
  balance: string
}

export interface LoanResult {
  payment: string
  totalPaid: string
  totalInterest: string
  lastPayment: string
  rows: Row[]
}

const mul = (a: Rat, b: Rat) => rat(a.n * b.n, a.d * b.d)
const div = (a: Rat, b: Rat) => rat(a.n * b.d, a.d * b.n)
const add = (a: Rat, b: Rat) => rat(a.n * b.d + b.n * a.d, a.d * b.d)
const sub = (a: Rat, b: Rat) => rat(a.n * b.d - b.n * a.d, a.d * b.d)
const pow = (a: Rat, k: number): Rat => {
  let r = rat(1n)
  let b = a
  let e = k
  while (e > 0) {
    if (e & 1) r = mul(r, b)
    b = mul(b, b)
    e >>= 1
  }
  return r
}

/** Round a non-negative rational to a whole number, halves up. */
const roundHalfUp = (x: Rat): bigint => (2n * x.n + x.d) / (2n * x.d)

const money = (cents: bigint): string => {
  const neg = cents < 0n
  const a = neg ? -cents : cents
  return `${neg ? '-' : ''}${a / 100n}.${String(a % 100n).padStart(2, '0')}`
}

export const MAX_PERIODS = 1200

/**
 * Level-payment loan. The payment is the exact annuity payment rounded to the cent (halves up); each period's interest
 * is the exact balance x rate rounded to the cent; the last payment is whatever clears the balance, so the loan ends at
 * exactly 0.00 and the rows add up (principal repaid = amount borrowed).
 */
export function loan(input: LoanInput): LoanResult {
  const P = parseDecimal(input.principal)
  const rate = parseDecimal(input.annualRate)
  if (!Number.isInteger(input.periods) || input.periods < 1 || input.periods > MAX_PERIODS)
    throw new DevError(`The number of payments must be a whole number from 1 to ${MAX_PERIODS}.`)
  if (!PERIODS_PER_YEAR.includes(input.perYear))
    throw new DevError('Choose how often payments are made.')
  if (P.n <= 0n) throw new DevError('The amount borrowed must be more than zero.')
  if (rate.n < 0n) throw new DevError('The interest rate cannot be negative.')
  if (rate.n > 0n && rate.n * 1n > 100n * rate.d * 100n)
    throw new DevError('The interest rate is limited to 10,000 %.')
  const centsRat = mul(P, rat(100n))
  if (centsRat.d !== 1n) throw new DevError('The amount can have at most 2 decimal places.')
  if (centsRat.n > 10n ** 15n) throw new DevError('The amount is too large.')
  const r = div(div(rate, rat(100n)), rat(BigInt(input.perYear)))
  const n = input.periods
  const exact =
    r.n === 0n
      ? div(P, rat(BigInt(n)))
      : div(mul(P, r), sub(rat(1n), div(rat(1n), pow(add(rat(1n), r), n))))
  const pay = roundHalfUp(mul(exact, rat(100n)))
  if (pay <= 0n) throw new DevError('The payment would be less than one cent.')
  let bal = centsRat.n
  const rows: Row[] = []
  let paid = 0n
  for (let k = 1; k <= n; k++) {
    const interest = roundHalfUp(mul(rat(bal), r))
    let payment = pay
    let principal = payment - interest
    if (k === n || principal >= bal) {
      principal = bal
      payment = bal + interest
    }
    if (principal < 0n)
      throw new DevError(
        'The payment does not even cover the interest; use a shorter term or a lower rate.',
      )
    bal -= principal
    paid += payment
    rows.push({
      n: k,
      payment: money(payment),
      interest: money(interest),
      principal: money(principal),
      balance: money(bal),
    })
    if (bal === 0n) break
  }
  return {
    payment: money(pay),
    totalPaid: money(paid),
    totalInterest: money(paid - centsRat.n),
    lastPayment: (rows[rows.length - 1] as Row).payment,
    rows,
  }
}

export function scheduleCsv(rows: Row[]): string {
  return [
    'Payment number,Payment,Interest,Principal,Balance',
    ...rows.map((r) => [r.n, r.payment, r.interest, r.principal, r.balance].join(',')),
  ].join('\r\n')
}
