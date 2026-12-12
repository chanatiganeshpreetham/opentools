import { DevError } from './errors'
import { formatInZone, isValidZone, offsetMinutes, type Fields, formatOffset } from './timestamp'

/** Result of reading a wall-clock time in a zone. */
export interface WallResolution {
  /** 'ok' = one instant, 'ambiguous' = clocks go back (two instants), 'gap' = clocks jump forward (none). */
  kind: 'ok' | 'ambiguous' | 'gap'
  /** Candidate instants in epoch ms, earliest first. For a gap this holds the shifted-forward instant. */
  epochs: number[]
}

function utcMs(f: Fields): number {
  const d = new Date(0)
  d.setUTCFullYear(f.year, f.month - 1, f.day)
  d.setUTCHours(f.hour, f.minute, 0, 0)
  return d.getTime()
}

/** Finds every instant at which the zone's wall clock reads `f`. */
export function resolveWall(f: Fields, zone: string): WallResolution {
  if (!isValidZone(zone)) throw new DevError(`"${zone}" is not a time zone this browser knows.`)
  const naive = utcMs(f)
  const offsets = new Set<number>()
  for (const probe of [naive - 36 * 3600_000, naive, naive + 36 * 3600_000])
    offsets.add(offsetMinutes(probe, zone))
  const hits = [...offsets]
    .map((o) => naive - o * 60000)
    .filter((t) => offsetMinutes(t, zone) * 60000 === naive - t)
    .sort((a, b) => a - b)
  if (hits.length === 1) return { kind: 'ok', epochs: hits }
  if (hits.length > 1) return { kind: 'ambiguous', epochs: hits }
  // Gap: apply the offset in force before the jump, so 02:30 becomes 03:30 (same as Python fold=0).
  const before = offsetMinutes(naive - 36 * 3600_000, zone)
  return { kind: 'gap', epochs: [naive - before * 60000] }
}

export interface Wall {
  date: string
  time: string
}

export function parseWall(w: Wall): Fields {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(w.date.trim())
  const t = /^(\d{2}):(\d{2})$/.exec(w.time.trim())
  if (!d) throw new DevError('Choose a date (YYYY-MM-DD).')
  if (!t) throw new DevError('Choose a time (HH:MM, 24-hour).')
  const f: Fields = {
    year: Number(d[1]),
    month: Number(d[2]),
    day: Number(d[3]),
    hour: Number(t[1]),
    minute: Number(t[2]),
    second: 0,
  }
  const probe = new Date(Date.UTC(2000, 0, 1))
  probe.setUTCFullYear(f.year, f.month - 1, f.day)
  if (
    probe.getUTCFullYear() !== f.year ||
    probe.getUTCMonth() !== f.month - 1 ||
    probe.getUTCDate() !== f.day ||
    f.year < 1900 ||
    f.year > 2200
  )
    throw new DevError('That date does not exist, or is outside 1900 to 2200.')
  if (f.hour > 23 || f.minute > 59) throw new DevError('That time does not exist.')
  return f
}

export interface ZoneRow {
  zone: string
  /** "2024-03-10 03:00" local time in that zone */
  local: string
  offset: string
  /** Day relative to the source zone's calendar day: -1, 0 or +1 (or more near odd offsets). */
  dayShift: number
  epoch: number
}

export interface Conversion {
  kind: WallResolution['kind']
  /** Instant used for the rows. */
  epoch: number
  /** The other instant when the time is ambiguous. */
  alternative?: number
  notes: string[]
  rows: ZoneRow[]
}

const dayNumber = (s: string) => Date.parse(`${s.slice(0, 10)}T00:00:00Z`) / 86_400_000

/** Converts a wall-clock time in `from` to the listed zones. `pick` chooses between the two instants of an ambiguous time. */
export function convertWall(
  wall: Wall,
  from: string,
  to: string[],
  pick: 'earlier' | 'later' = 'earlier',
): Conversion {
  const f = parseWall(wall)
  const res = resolveWall(f, from)
  const epoch =
    res.kind === 'ambiguous' && pick === 'later'
      ? (res.epochs[res.epochs.length - 1] as number)
      : (res.epochs[0] as number)
  const alternative =
    res.kind === 'ambiguous'
      ? pick === 'later'
        ? res.epochs[0]
        : res.epochs[res.epochs.length - 1]
      : undefined
  const notes: string[] = []
  if (res.kind === 'gap')
    notes.push(
      `${wall.time} does not exist in ${from} on ${wall.date} (clocks jump forward). It was moved forward by the length of the gap.`,
    )
  if (res.kind === 'ambiguous')
    notes.push(
      `${wall.time} happens twice in ${from} on ${wall.date} (clocks go back). Showing the ${pick} one; the other is available.`,
    )
  const srcDay = dayNumber(formatInZone(epoch, from).local)
  const rows = to.map((zone): ZoneRow => {
    if (!isValidZone(zone)) throw new DevError(`"${zone}" is not a time zone this browser knows.`)
    const z = formatInZone(epoch, zone)
    return {
      zone,
      local: z.local.slice(0, 16),
      offset: z.offset,
      dayShift: dayNumber(z.local) - srcDay,
      epoch,
    }
  })
  return { kind: res.kind, epoch, alternative, notes, rows }
}

export { formatOffset }

/** All zone names this browser knows, or a short built-in list when the browser cannot enumerate them. */
export function knownZones(): string[] {
  const fn = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf
  const list = fn ? fn('timeZone') : []
  const set = new Set(list)
  set.add('UTC')
  return [...set].sort()
}
