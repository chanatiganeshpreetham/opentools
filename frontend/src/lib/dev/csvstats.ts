import { parseCsv, detectDelimiter, type Delimiter } from './csv'
import { DevError } from './errors'
import { formatRat, parseDecimal, rat, type Rat } from './units'

const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/

const add = (a: Rat, b: Rat) => rat(a.n * b.d + b.n * a.d, a.d * b.d)
const sub = (a: Rat, b: Rat) => rat(a.n * b.d - b.n * a.d, a.d * b.d)
const mul = (a: Rat, b: Rat) => rat(a.n * b.n, a.d * b.d)
const divN = (a: Rat, n: bigint) => rat(a.n, a.d * n)
const cmp = (a: Rat, b: Rat) => {
  const l = a.n * b.d
  const r = b.n * a.d
  return l < r ? -1 : l > r ? 1 : 0
}

function isqrt(n: bigint): bigint {
  if (n < 2n) return n
  let x = BigInt(Math.floor(Math.sqrt(Number(n)))) || 1n
  for (;;) {
    const y = (x + n / x) >> 1n
    if (y === x || y === x + 1n || y === x - 1n) {
      let z = y
      while (z * z > n) z--
      while ((z + 1n) * (z + 1n) <= n) z++
      return z
    }
    x = y
  }
}

/** Square root of a non-negative rational, rounded half up to `digits` decimals (as text, trailing zeros trimmed). */
function sqrtText(r: Rat, digits: number): string {
  const scale = 10n ** BigInt(digits)
  // floor(sqrt(r) * scale * 2) then round: work at one extra digit of precision
  const big = (r.n * scale * scale * 100n) / r.d
  const s = isqrt(big) // sqrt(r)*scale*10 (floored)
  const rounded = (s + 5n) / 10n
  return formatRat(rat(rounded, scale), digits)
}

export interface NumericStats {
  count: number
  sum: string
  mean: string
  median: string
  q1: string
  q3: string
  min: string
  max: string
  /** Population standard deviation. */
  stdevPop: string
  /** Sample standard deviation (n - 1); null with a single value. */
  stdevSample: string | null
}
export interface TextStats {
  shortest: number
  longest: number
  mostCommon: { value: string; count: number }[]
}
export interface ColumnStats {
  name: string
  kind: 'number' | 'text' | 'empty'
  rows: number
  empty: number
  distinct: number
  numeric?: NumericStats
  text?: TextStats
}

/** Linear interpolation between order statistics (the "inclusive" method, NumPy type 7). */
function quantile(sorted: Rat[], p: Rat): Rat {
  const n = sorted.length
  const pos = mul(p, rat(BigInt(n - 1)))
  const lo = pos.n / pos.d // floor, as pos >= 0
  const frac = sub(pos, rat(lo))
  const a = sorted[Number(lo)] as Rat
  const b = sorted[Math.min(Number(lo) + 1, n - 1)] as Rat
  return add(a, mul(frac, sub(b, a)))
}

export function columnStats(name: string, cells: string[], digits = 9): ColumnStats {
  const filled = cells.filter((c) => c.trim() !== '')
  const base = { name, rows: cells.length, empty: cells.length - filled.length }
  if (filled.length === 0) return { ...base, kind: 'empty', distinct: 0 }
  const distinct = new Set(filled).size
  if (!filled.every((c) => NUMBER.test(c.trim()))) {
    const counts = new Map<string, number>()
    for (const c of filled) counts.set(c, (counts.get(c) ?? 0) + 1)
    const top = [...counts.entries()]
      .sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))
      .slice(0, 5)
    const lens = filled.map((c) => [...c].length)
    return {
      ...base,
      kind: 'text',
      distinct,
      text: {
        shortest: Math.min(...lens),
        longest: Math.max(...lens),
        mostCommon: top.map(([value, count]) => ({ value, count })),
      },
    }
  }
  const nums = filled.map((c) => parseDecimal(c.trim())).sort(cmp)
  const n = BigInt(nums.length)
  const sum = nums.reduce(add, rat(0n))
  const mean = divN(sum, n)
  const sq = nums.reduce((acc, x) => add(acc, mul(sub(x, mean), sub(x, mean))), rat(0n))
  const f = (r: Rat) => formatRat(r, digits)
  const half = rat(1n, 2n)
  return {
    ...base,
    kind: 'number',
    distinct,
    numeric: {
      count: nums.length,
      sum: f(sum),
      mean: f(mean),
      median: f(quantile(nums, half)),
      q1: f(quantile(nums, rat(1n, 4n))),
      q3: f(quantile(nums, rat(3n, 4n))),
      min: f(nums[0] as Rat),
      max: f(nums[nums.length - 1] as Rat),
      stdevPop: sqrtText(divN(sq, n), digits),
      stdevSample: nums.length > 1 ? sqrtText(divN(sq, n - 1n), digits) : null,
    },
  }
}

export interface CsvStats {
  rows: number
  columns: ColumnStats[]
  warnings: string[]
}

export function csvStats(
  text: string,
  o: { delimiter?: Delimiter; header?: boolean; digits?: number } = {},
): CsvStats {
  const digits = o.digits ?? 9
  if (!Number.isInteger(digits) || digits < 0 || digits > 15)
    throw new DevError('Decimals must be from 0 to 15.')
  const table = parseCsv(text, o.delimiter ?? detectDelimiter(text))
  if (table.length === 0) throw new DevError('Enter some CSV.')
  const header = o.header ?? true
  const names = header
    ? (table[0] as string[])
    : (table[0] as string[]).map((_, i) => `column_${i + 1}`)
  const body = header ? table.slice(1) : table
  const width = Math.max(names.length, ...body.map((r) => r.length))
  const warnings: string[] = []
  if (body.some((r) => r.length !== width))
    warnings.push('Some rows have fewer cells than others; missing cells count as empty.')
  const columns: ColumnStats[] = []
  for (let c = 0; c < width; c++) {
    const name = (names[c] ?? '').trim() === '' ? `column_${c + 1}` : (names[c] as string)
    columns.push(
      columnStats(
        name,
        body.map((r) => r[c] ?? ''),
        digits,
      ),
    )
  }
  if (body.length === 0) warnings.push('There are no data rows below the header.')
  return { rows: body.length, columns, warnings }
}
