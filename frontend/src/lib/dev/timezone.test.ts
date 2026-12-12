// @vitest-environment node
import fx from './timezone.fixtures.json'
import { DevError } from './errors'
import { convertWall, knownZones, parseWall, resolveWall } from './timezone'

const fails = (fn: () => unknown): string => {
  try {
    fn()
  } catch (e) {
    if (e instanceof DevError) return e.message
    throw e
  }
  throw new Error('expected a DevError')
}

type Case = {
  zone: string
  date: string
  time: string
  kind: 'ok' | 'ambiguous' | 'gap'
  epochs: number[]
  rows: [string, string, string, number][]
}

describe('time zone conversion (oracle: Python zoneinfo, tzdata fixture build)', () => {
  const cases = fx.cases as Case[]
  it('has ok, ambiguous and gap cases across 14 zones', () => {
    expect(new Set(cases.map((c) => c.zone)).size).toBe(14)
    expect(cases.filter((c) => c.kind === 'gap').length).toBeGreaterThanOrEqual(40)
    expect(cases.filter((c) => c.kind === 'ambiguous').length).toBeGreaterThanOrEqual(40)
  })
  it('classifies every wall time and finds the same instants as Python', () => {
    const bad: unknown[] = []
    for (const c of cases) {
      const f = parseWall({ date: c.date, time: c.time })
      const r = resolveWall(f, c.zone)
      const got = [r.kind, r.epochs.map((e) => e / 1000)]
      if (JSON.stringify(got) !== JSON.stringify([c.kind, c.epochs])) bad.push([c, got])
    }
    expect(bad.slice(0, 3)).toEqual([])
  })
  it('converts to every target zone with the same local time, offset and day shift', () => {
    const bad: unknown[] = []
    for (const c of cases) {
      const conv = convertWall({ date: c.date, time: c.time }, c.zone, fx.targets)
      const got = conv.rows.map((r) => [r.zone, r.local, r.offset, r.dayShift])
      if (JSON.stringify(got) !== JSON.stringify(c.rows)) bad.push([c, got])
    }
    expect(bad.slice(0, 3)).toEqual([])
  })
  it('the later instant of an ambiguous time can be chosen', () => {
    const c = cases.find((x) => x.kind === 'ambiguous' && x.zone === 'America/New_York') as Case
    const later = convertWall({ date: c.date, time: c.time }, c.zone, ['UTC'], 'later')
    expect(later.epoch / 1000).toBe(c.epochs[1])
    expect(later.alternative! / 1000).toBe(c.epochs[0])
    expect(later.notes[0]).toContain('happens twice')
  })
})

describe('named DST edge cases', () => {
  it('US spring forward 2024-03-10 02:30 does not exist in New York', () => {
    const c = convertWall({ date: '2024-03-10', time: '02:30' }, 'America/New_York', ['UTC'])
    expect(c.kind).toBe('gap')
    expect(c.rows[0]?.local).toBe('2024-03-10 07:30') // 03:30 EDT = 07:30 UTC
    expect(c.notes[0]).toContain('does not exist')
  })
  it('US fall back 2024-11-03 01:30 happens twice', () => {
    const c = convertWall({ date: '2024-11-03', time: '01:30' }, 'America/New_York', ['UTC'])
    expect(c.kind).toBe('ambiguous')
    expect(c.rows[0]?.local).toBe('2024-11-03 05:30')
  })
  it('half-hour DST (Lord Howe) and India (no DST)', () => {
    const lh = convertWall({ date: '2024-10-06', time: '12:00' }, 'Australia/Lord_Howe', ['UTC'])
    expect(lh.rows[0]?.local).toBe('2024-10-06 01:00') // +11:00 after the 02:00 jump
    const ind = convertWall({ date: '2024-06-01', time: '09:00' }, 'Asia/Kolkata', ['UTC'])
    expect(ind.rows[0]).toMatchObject({ local: '2024-06-01 03:30', offset: '+00:00' })
  })
  it('date line: Auckland morning is the previous day in New York', () => {
    const c = convertWall({ date: '2024-07-01', time: '08:00' }, 'Pacific/Auckland', [
      'America/New_York',
    ])
    expect(c.rows[0]).toMatchObject({ local: '2024-06-30 16:00', dayShift: -1 })
  })
})

describe('input checks', () => {
  it('refuses bad dates, times and zones', () => {
    expect(fails(() => parseWall({ date: '', time: '10:00' }))).toContain('Choose a date')
    expect(fails(() => parseWall({ date: '2024-01-01', time: '' }))).toContain('Choose a time')
    expect(fails(() => parseWall({ date: '2023-02-29', time: '10:00' }))).toContain(
      'does not exist',
    )
    expect(fails(() => parseWall({ date: '2024-13-01', time: '10:00' }))).toContain(
      'does not exist',
    )
    expect(fails(() => parseWall({ date: '1800-01-01', time: '10:00' }))).toContain('1900 to 2200')
    expect(fails(() => parseWall({ date: '2024-01-01', time: '24:00' }))).toContain(
      'time does not exist',
    )
    expect(
      fails(() => convertWall({ date: '2024-01-01', time: '10:00' }, 'Mars/Base', ['UTC'])),
    ).toContain('Mars/Base')
    expect(
      fails(() => convertWall({ date: '2024-01-01', time: '10:00' }, 'UTC', ['Nowhere/X'])),
    ).toContain('Nowhere/X')
  })
  it('lists zones including UTC', () => {
    const z = knownZones()
    expect(z).toContain('UTC')
    expect(z).toContain('Europe/London')
    expect(z.length).toBeGreaterThan(100)
  })
})
