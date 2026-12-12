import { DevError } from '../dev/errors'

const ONES = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen',
  'nineteen',
] // prettier-ignore
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
const SCALES = [
  '', 'thousand', 'million', 'billion', 'trillion', 'quadrillion', 'quintillion', 'sextillion',
] // prettier-ignore

/** Largest magnitude supported: 10^24 - 1 (999 sextillion ..., short scale). */
export const WORDS_LIMIT = 10n ** 24n - 1n

export type WordStyle = 'american' | 'british'

function below100(n: number): string {
  if (n < 20) return ONES[n] as string
  const t = TENS[Math.floor(n / 10)] as string
  return n % 10 ? `${t}-${ONES[n % 10]}` : t
}

function group(n: number, british: boolean, needAnd: boolean): string {
  const h = Math.floor(n / 100)
  const r = n % 100
  const parts: string[] = []
  if (h) parts.push(`${ONES[h]} hundred`)
  if (r) {
    if (h && british) parts.push('and')
    else if (!h && british && needAnd) parts.push('and')
    parts.push(below100(r))
  }
  return parts.join(' ')
}

/** Parses an integer typed with optional sign and comma/underscore/space grouping. */
export function parseWholeNumber(text: string): bigint {
  const t = text.trim().replace(/[,_ ]/g, '')
  if (t === '') throw new DevError('Enter a whole number such as 1234.')
  if (/[.]/.test(t) && /^[+-]?\d*\.\d*$/.test(t))
    throw new DevError('Only whole numbers are supported. Remove the decimal part.')
  if (!/^[+-]?\d+$/.test(t)) throw new DevError(`"${text.trim()}" is not a whole number.`)
  const n = BigInt(t)
  if (n > WORDS_LIMIT || n < -WORDS_LIMIT)
    throw new DevError(
      'That number is too large. The limit is 999 sextillion and so on, 24 digits.',
    )
  return n
}

export function numberToWords(n: bigint, style: WordStyle = 'american'): string {
  if (n > WORDS_LIMIT || n < -WORDS_LIMIT) throw new DevError('That number is too large.')
  if (n === 0n) return 'zero'
  const british = style === 'british'
  const neg = n < 0n
  let rest = neg ? -n : n
  const groups: number[] = []
  while (rest > 0n) {
    groups.push(Number(rest % 1000n))
    rest /= 1000n
  }
  const parts: string[] = []
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i] as number
    if (g === 0) continue
    // British: "and" joins a final group below 100 to a higher group ("one thousand and five").
    const needAnd = i === 0 && groups.length > 1
    const w = group(g, british, needAnd)
    parts.push(SCALES[i] ? `${w} ${SCALES[i]}` : w)
  }
  return (neg ? 'minus ' : '') + parts.join(' ')
}

const ORD_IRREGULAR: Record<string, string> = {
  one: 'first',
  two: 'second',
  three: 'third',
  five: 'fifth',
  eight: 'eighth',
  nine: 'ninth',
  twelve: 'twelfth',
}

/** "twenty-one" -> "twenty-first"; only the last word changes. */
export function ordinalWords(cardinal: string): string {
  const m = /^(.*?)([a-z]+)$/.exec(cardinal)
  if (!m) return cardinal
  const [, head = '', last = ''] = m
  const irregular = ORD_IRREGULAR[last]
  if (irregular) return head + irregular
  if (last.endsWith('y')) return `${head}${last.slice(0, -1)}ieth`
  return `${head}${last}th`
}

/** Ordinal for a number: 1 -> first, 21 -> twenty-first, -3 -> minus third; 0 -> zeroth. */
export function numberToOrdinalWords(n: bigint, style: WordStyle = 'american'): string {
  return ordinalWords(numberToWords(n, style))
}

/** Ordinal digits: 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st. */
export function ordinalSuffix(n: bigint): string {
  const a = n < 0n ? -n : n
  const last2 = Number(a % 100n)
  const last = Number(a % 10n)
  const suffix =
    last2 >= 11 && last2 <= 13
      ? 'th'
      : last === 1
        ? 'st'
        : last === 2
          ? 'nd'
          : last === 3
            ? 'rd'
            : 'th'
  return `${n}${suffix}`
}
