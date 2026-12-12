import { DevError } from './errors'

/** Unix time <-> ISO 8601, with IANA time zones through Intl.DateTimeFormat (no library). */

export type Unit = 's' | 'ms' | 'us' | 'ns'
export const UNITS: [Unit | 'auto', string][] = [
  ['auto', 'Auto-detect'],
  ['s', 'Seconds'],
  ['ms', 'Milliseconds'],
  ['us', 'Microseconds'],
  ['ns', 'Nanoseconds'],
]

/** Date's valid range is +/- 8.64e15 ms (years -271821 to 275760). */
export const MAX_MS = 8_640_000_000_000_000n

const NS_PER: Record<Unit, bigint> = { s: 1_000_000_000n, ms: 1_000_000n, us: 1_000n, ns: 1n }

/**
 * Guess the unit from the number of integer digits: up to 11 digits is seconds (to year 5138),
 * 12-14 milliseconds, 15-17 microseconds, more is nanoseconds. A guess is only a guess: the UI shows
 * the unit used and lets the user override it.
 */
export function detectUnit(intDigits: number): Unit {
  if (intDigits <= 11) return 's'
  if (intDigits <= 14) return 'ms'
  if (intDigits <= 17) return 'us'
  return 'ns'
}

export interface ParsedEpoch {
  /** Milliseconds since the epoch (floor). */
  ms: bigint
  unit: Unit
  detected: boolean
}

function floorDiv(a: bigint, b: bigint): bigint {
  const q = a / b
  return a % b !== 0n && a < 0n !== b < 0n ? q - 1n : q
}

export function isEpochText(s: string): boolean {
  return /^\s*[+-]?\d+(\.\d+)?\s*$/.test(s)
}

export function parseEpoch(text: string, unit: Unit | 'auto' = 'auto'): ParsedEpoch {
  const m = /^\s*([+-]?)(\d+)(?:\.(\d+))?\s*$/.exec(text)
  if (!m) throw new DevError('Enter a whole or decimal number, for example 1700000000.')
  const neg = m[1] === '-'
  const int = m[2] as string
  const frac = m[3] ?? ''
  if (int.length > 25) throw new DevError('That number is too large.')
  const used: Unit = unit === 'auto' ? detectUnit(int.replace(/^0+(?=\d)/, '').length) : unit
  const scale = NS_PER[used]
  const intNs = BigInt(int) * scale
  // The fractional digits beyond nanoseconds are truncated toward zero.
  const fracNs = frac === '' ? 0n : (BigInt(frac) * scale) / 10n ** BigInt(frac.length)
  let ns = intNs + fracNs
  if (neg) ns = -ns
  const ms = floorDiv(ns, 1_000_000n)
  if (ms > MAX_MS || ms < -MAX_MS)
    throw new DevError(
      'That time is outside the range browsers can represent (years -271821 to 275760).',
    )
  return { ms, unit: used, detected: unit === 'auto' }
}

// ---------- zones ----------

export function isValidZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone })
    return true
  } catch {
    return false
  }
}

export function localZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
}

const fmtCache = new Map<string, Intl.DateTimeFormat>()
function formatter(zone: string): Intl.DateTimeFormat {
  let f = fmtCache.get(zone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      calendar: 'gregory',
      numberingSystem: 'latn',
      hourCycle: 'h23',
      era: 'short',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
    fmtCache.set(zone, f)
  }
  return f
}

export interface Fields {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

function fieldsAt(epochMs: number, zone: string): Fields {
  const parts = formatter(zone).formatToParts(new Date(epochMs))
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value)
  let year = get('year')
  const era = parts.find((p) => p.type === 'era')?.value ?? 'AD'
  if (/^B/i.test(era)) year = 1 - year // 1 BC is astronomical year 0
  return {
    year,
    month: get('month'),
    day: get('day'),
    hour: get('hour'),
    minute: get('minute'),
    second: get('second'),
  }
}

function utcMs(f: Fields): number {
  const d = new Date(0)
  d.setUTCFullYear(f.year, f.month - 1, f.day)
  d.setUTCHours(f.hour, f.minute, f.second, 0)
  return d.getTime()
}

/** Offset of the zone from UTC at an instant, in minutes (east positive). */
export function offsetMinutes(epochMs: number, zone: string): number {
  const sec = Math.floor(epochMs / 1000) * 1000
  return Math.round((utcMs(fieldsAt(sec, zone)) - sec) / 60000)
}

const pad = (n: number, w = 2) => String(Math.abs(n)).padStart(w, '0')

export function formatOffset(min: number): string {
  const s = min < 0 ? '-' : '+'
  return `${s}${pad(Math.floor(Math.abs(min) / 60))}:${pad(Math.abs(min) % 60)}`
}

function yearText(y: number): string {
  return y >= 0 && y <= 9999 ? pad(y, 4) : `${y < 0 ? '-' : '+'}${pad(y, 6)}`
}

export interface ZonedText {
  /** "2024-03-10 03:00:00.123" */
  local: string
  /** "+01:00" */
  offset: string
  /** "2024-03-10T03:00:00.123+01:00" */
  iso: string
}

export function formatInZone(epochMs: number, zone: string): ZonedText {
  const f = fieldsAt(epochMs, zone)
  const msPart = pad(((epochMs % 1000) + 1000) % 1000, 3)
  const date = `${yearText(f.year)}-${pad(f.month)}-${pad(f.day)}`
  const time = `${pad(f.hour)}:${pad(f.minute)}:${pad(f.second)}.${msPart}`
  const offset = formatOffset(offsetMinutes(epochMs, zone))
  return { local: `${date} ${time}`, offset, iso: `${date}T${time}${offset}` }
}

export function formatUtcIso(epochMs: number): string {
  return formatInZone(epochMs, 'UTC').iso.replace('+00:00', 'Z')
}

// ---------- date text -> epoch ----------

export interface ParsedDate {
  fields: Fields
  ms: number
  /** Explicit offset in minutes, or null when the text has none (then a zone is needed). */
  offsetMin: number | null
}

const DATE_RE =
  /^\s*([+-]?\d{4,6})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,9}))?)?)?\s*(Z|[+-]\d{2}(?::?\d{2})?)?\s*$/i

export function parseDateText(text: string): ParsedDate {
  const m = DATE_RE.exec(text)
  if (!m) throw new DevError('Use the form 2024-03-10 14:30:00 or 2024-03-10T14:30:00+01:00.')
  const [year, month, day, hour, minute, second] = [
    m[1],
    m[2],
    m[3],
    m[4] ?? '0',
    m[5] ?? '0',
    m[6] ?? '0',
  ].map(Number) as [number, number, number, number, number, number]
  const msFrac = Math.floor(Number(`0.${m[7] ?? '0'}`) * 1000 + 1e-9)
  if (month < 1 || month > 12) throw new DevError(`The month ${month} does not exist.`)
  if (hour > 23 || minute > 59 || second > 59)
    throw new DevError('The time is not valid (use 00:00:00 to 23:59:59).')
  const probe = new Date(0)
  probe.setUTCFullYear(year, month - 1, 1)
  probe.setUTCHours(0, 0, 0, 0)
  const dim = new Date(Date.UTC(2000, month, 0)).getUTCDate() // month length, leap-aware below
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
  const maxDay = month === 2 ? (leap ? 29 : 28) : dim
  if (day < 1 || day > maxDay)
    throw new DevError(`${yearText(year)}-${pad(month)} has no day ${day}.`)
  let offsetMin: number | null = null
  const z = m[8]
  if (z) {
    if (z.toUpperCase() === 'Z') offsetMin = 0
    else {
      const sign = z.startsWith('-') ? -1 : 1
      const digits = z.slice(1).replace(':', '')
      const oh = Number(digits.slice(0, 2))
      const om = Number(digits.slice(2) || '0')
      if (oh > 23 || om > 59) throw new DevError('The UTC offset is not valid.')
      offsetMin = sign * (oh * 60 + om)
    }
  }
  const fields = { year, month, day, hour, minute, second }
  const ms = utcMs(fields) + msFrac
  return { fields, ms, offsetMin }
}

/**
 * Local wall-clock time in a zone -> epoch milliseconds.
 * Ambiguous times (clocks go back) resolve to the earlier instant, like Python's fold=0;
 * non-existent times (clocks jump forward) resolve forward by the gap length.
 */
export function zonedToEpoch(
  f: Fields,
  zone: string,
  msFrac = 0,
): { ms: number; ambiguous: boolean; skipped: boolean } {
  const naive = utcMs(f)
  const offsets = new Set<number>()
  for (const probe of [naive - 36 * 3600_000, naive, naive + 36 * 3600_000])
    offsets.add(offsetMinutes(probe, zone))
  const candidates = [...offsets]
    .map((o) => naive - o * 60000)
    .filter((t) => offsetMinutes(t, zone) * 60000 === naive - t)
    .sort((a, b) => a - b)
  if (candidates.length > 0)
    return {
      ms: (candidates[0] as number) + msFrac,
      ambiguous: candidates.length > 1,
      skipped: false,
    }
  // Gap: use the offset in force before the transition (so 02:30 becomes 03:30).
  const before = offsetMinutes(naive - 36 * 3600_000, zone)
  return { ms: naive - before * 60000 + msFrac, ambiguous: false, skipped: true }
}

/** Parse date text, using `zone` when the text has no explicit offset. */
export function dateTextToEpoch(
  text: string,
  zone: string,
): { ms: number; note: string; usedZone: boolean } {
  const p = parseDateText(text)
  const msFrac = ((p.ms % 1000) + 1000) % 1000
  if (p.offsetMin !== null) return { ms: p.ms - p.offsetMin * 60000, note: '', usedZone: false }
  const r = zonedToEpoch(p.fields, zone, msFrac)
  const note = r.ambiguous
    ? 'This local time happens twice (clocks go back); the earlier one is used.'
    : r.skipped
      ? 'This local time does not exist (clocks jump forward); it was moved forward.'
      : ''
  return { ms: r.ms, note, usedZone: true }
}

export function relativeTime(epochMs: number, nowMs = Date.now()): string {
  const diff = Math.round((epochMs - nowMs) / 1000)
  const a = Math.abs(diff)
  const units: [number, string][] = [
    [365 * 86400, 'year'],
    [30 * 86400, 'month'],
    [86400, 'day'],
    [3600, 'hour'],
    [60, 'minute'],
    [1, 'second'],
  ]
  for (const [n, u] of units)
    if (a >= n) {
      const v = Math.floor(a / n)
      const t = `${v} ${u}${v === 1 ? '' : 's'}`
      return diff < 0 ? `${t} ago` : `in ${t}`
    }
  return 'now'
}
