// @vitest-environment node
import fixtures from './timestamp.fixtures.json'
import { DevError } from './errors'
import {
  dateTextToEpoch,
  detectUnit,
  formatInZone,
  formatUtcIso,
  isEpochText,
  isValidZone,
  offsetMinutes,
  parseDateText,
  parseEpoch,
  relativeTime,
} from './timestamp'

const fail = (fn: () => unknown): string => {
  try {
    fn()
  } catch (e) {
    if (e instanceof DevError) return e.message
    throw e
  }
  throw new Error('expected failure')
}

describe('Unix time -> zone (oracle: Python zoneinfo)', () => {
  const rows = fixtures.instants as [string, number, string, string][]
  it('has a meaningful fixture table', () => {
    expect(rows.length).toBeGreaterThan(100)
  })
  it.each(rows.map((r) => [`${r[0]} @ ${r[1]}`, r] as const))(
    '%s',
    (_, [zone, epoch, local, offset]) => {
      const z = formatInZone(epoch * 1000, zone)
      expect(z.local.slice(0, 19)).toBe(local)
      expect(z.offset).toBe(offset)
    },
  )
})

describe('local time -> Unix time (oracle: Python zoneinfo, fold=0)', () => {
  it.each(fixtures.local as [string, string, number][])('%s %s', (zone, text, epoch) => {
    expect(dateTextToEpoch(text, zone).ms).toBe(epoch * 1000)
  })
  it('reports DST gaps and overlaps instead of guessing silently', () => {
    expect(dateTextToEpoch('2024-03-10 02:30:00', 'America/New_York').note).toContain(
      'does not exist',
    )
    expect(dateTextToEpoch('2024-11-03 01:30:00', 'America/New_York').note).toContain('twice')
    expect(dateTextToEpoch('2024-06-01 12:00:00', 'America/New_York').note).toBe('')
  })
  it('an explicit offset or Z wins over the zone', () => {
    expect(dateTextToEpoch('2024-03-10T14:30:00+01:00', 'Asia/Tokyo').ms).toBe(
      Date.UTC(2024, 2, 10, 13, 30),
    )
    expect(dateTextToEpoch('2024-03-10T14:30:00Z', 'Asia/Tokyo').ms).toBe(
      Date.UTC(2024, 2, 10, 14, 30),
    )
    expect(dateTextToEpoch('2024-03-10T14:30:00-0530', 'UTC').ms).toBe(Date.UTC(2024, 2, 10, 20, 0))
  })
  it('keeps fractional seconds', () => {
    expect(dateTextToEpoch('2024-03-10T14:30:00.123Z', 'UTC').ms).toBe(
      Date.UTC(2024, 2, 10, 14, 30, 0, 123),
    )
    expect(dateTextToEpoch('2024-03-10T14:30:00.5Z', 'UTC').ms % 1000).toBe(500)
  })
})

describe('known instants in UTC', () => {
  it.each([
    [0, '1970-01-01T00:00:00.000Z'],
    [-1, '1969-12-31T23:59:59.000Z'],
    [1700000000, '2023-11-14T22:13:20.000Z'],
    [2 ** 31, '2038-01-19T03:14:08.000Z'],
    [253402300799, '9999-12-31T23:59:59.000Z'],
    [-62135596800, '0001-01-01T00:00:00.000Z'],
    [-2208988800, '1900-01-01T00:00:00.000Z'],
    [951782400, '2000-02-29T00:00:00.000Z'],
  ])('%d -> %s', (s, iso) => {
    expect(formatUtcIso(s * 1000)).toBe(iso)
  })
  it('agrees with Date.toISOString over a sweep of 2000 instants', () => {
    for (let i = 0; i < 2000; i++) {
      const ms = -2_000_000_000_000 + i * 2_345_678_901 + (i % 1000)
      expect(formatUtcIso(ms)).toBe(new Date(ms).toISOString())
    }
  })
  it('handles extended years', () => {
    expect(formatUtcIso(-62167219200000 - 86400000)).toBe('-000001-12-31T00:00:00.000Z')
    expect(formatUtcIso(253402300800000)).toBe('+010000-01-01T00:00:00.000Z')
  })
  it('negative sub-second values floor correctly', () => {
    expect(formatUtcIso(-1)).toBe('1969-12-31T23:59:59.999Z')
  })
})

describe('parseEpoch', () => {
  it('detects units from digit count and allows override', () => {
    expect(parseEpoch('1700000000').unit).toBe('s')
    expect(parseEpoch('1700000000000').unit).toBe('ms')
    expect(parseEpoch('1700000000000000').unit).toBe('us')
    expect(parseEpoch('1700000000000000000').unit).toBe('ns')
    expect(parseEpoch('1700000000000').ms).toBe(1700000000000n)
    expect(parseEpoch('1700000000000', 's').unit).toBe('s')
    expect(detectUnit(11)).toBe('s')
    expect(detectUnit(12)).toBe('ms')
  })
  it('converts every unit to the same instant exactly (BigInt, no float rounding)', () => {
    const want = 1700000000123n
    expect(parseEpoch('1700000000.123', 's').ms).toBe(want)
    expect(parseEpoch('1700000000123', 'ms').ms).toBe(want)
    expect(parseEpoch('1700000000123456', 'us').ms).toBe(want)
    expect(parseEpoch('1700000000123456789', 'ns').ms).toBe(want) // > 2^53: exact
  })
  it('floors negative fractions toward the past', () => {
    expect(parseEpoch('-0.5', 's').ms).toBe(-500n)
    expect(parseEpoch('-1', 's').ms).toBe(-1000n)
    expect(parseEpoch('-1.0001', 's').ms).toBe(-1001n)
    expect(parseEpoch('-1', 'ns').ms).toBe(-1n)
    expect(parseEpoch('0').ms).toBe(0n)
  })
  it('rejects text, out-of-range and absurd numbers', () => {
    for (const bad of ['', 'abc', '12x', '1e9', '--1', '1.', '.5'])
      expect(() => parseEpoch(bad), bad).toThrow(DevError)
    expect(fail(() => parseEpoch('99999999999999999', 's'))).toContain('outside the range')
    expect(fail(() => parseEpoch('9'.repeat(30)))).toContain('too large')
    expect(isEpochText(' -12.5 ')).toBe(true)
    expect(isEpochText('2024-01-01')).toBe(false)
  })
})

describe('parseDateText', () => {
  it('rejects impossible dates and times', () => {
    expect(fail(() => parseDateText('2023-02-29'))).toContain('no day 29')
    expect(parseDateText('2024-02-29').fields.day).toBe(29)
    expect(parseDateText('1900-02-28').fields.day).toBe(28)
    expect(fail(() => parseDateText('1900-02-29'))).toContain('no day 29')
    expect(parseDateText('2000-02-29').fields.day).toBe(29)
    expect(fail(() => parseDateText('2024-13-01'))).toContain('month')
    expect(fail(() => parseDateText('2024-04-31'))).toContain('no day 31')
    expect(fail(() => parseDateText('2024-01-01 24:00:00'))).toContain('time')
    expect(fail(() => parseDateText('2024-01-01 12:60'))).toContain('time')
    expect(fail(() => parseDateText('yesterday'))).toContain('Use the form')
    expect(fail(() => parseDateText('2024-01-01T10:00+25:00'))).toContain('offset')
  })
  it('accepts date only, T or space separators, and optional seconds', () => {
    expect(parseDateText('2024-03-10').ms).toBe(Date.UTC(2024, 2, 10))
    expect(parseDateText('2024-03-10T01:02').ms).toBe(Date.UTC(2024, 2, 10, 1, 2))
    expect(parseDateText('2024-03-10 01:02:03').ms).toBe(Date.UTC(2024, 2, 10, 1, 2, 3))
  })
})

describe('zones and helpers', () => {
  it('validates IANA zone names', () => {
    expect(isValidZone('Europe/London')).toBe(true)
    expect(isValidZone('Mars/Olympus')).toBe(false)
    expect(isValidZone('')).toBe(false)
  })
  it('half-hour and 45-minute zones', () => {
    expect(offsetMinutes(0, 'Asia/Kolkata')).toBe(330)
    expect(offsetMinutes(1.7e12, 'Asia/Kathmandu')).toBe(345)
    expect(offsetMinutes(0, 'Asia/Kathmandu')).toBe(330) // before 1986 Nepal used +05:30
  })
  it('relative time wording', () => {
    const now = 1_000_000_000_000
    expect(relativeTime(now - 90_000, now)).toBe('1 minute ago')
    expect(relativeTime(now + 3 * 3600_000, now)).toBe('in 3 hours')
    expect(relativeTime(now, now)).toBe('now')
  })
})

describe('offset note (QA D3)', () => {
  it('reports usedZone only when the text has no offset', () => {
    expect(dateTextToEpoch('2024-02-29T12:00:00Z', 'Asia/Kolkata').usedZone).toBe(false)
    expect(dateTextToEpoch('2024-02-29T12:00:00+01:00', 'Asia/Kolkata').usedZone).toBe(false)
    expect(dateTextToEpoch('2024-02-29T12:00:00-0530', 'Asia/Kolkata').usedZone).toBe(false)
    expect(dateTextToEpoch('2024-02-29 12:00:00', 'Asia/Kolkata').usedZone).toBe(true)
    expect(dateTextToEpoch('2024-02-29T12:00:00+01:00', 'Asia/Kolkata').ms).toBe(
      Date.UTC(2024, 1, 29, 11),
    )
  })
})
