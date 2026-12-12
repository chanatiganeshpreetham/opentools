// @vitest-environment node
import cases from './cron.fixtures.json'
import { cleanExpression, explainCron, MAX_RUNS } from './cron'
import { DevError } from './errors'

const err = (fn: () => unknown) => {
  try {
    fn()
  } catch (e) {
    if (e instanceof DevError) return e.message
    throw e
  }
  return ''
}

describe('next runs against an independent Python reference (440 cases)', () => {
  // Known, documented differences (see docs/TOOLS_DEVELOPER.md). Everything else must match exactly.
  const KNOWN: Record<string, string> = {
    '30 1 * * * | America/New_York | 2024-10-26T12:00:00+00:00':
      'autumn overlap: runs once, the reference runs at both instants',
    '30 2 * * * | Europe/Paris | 2024-10-26T12:00:00+00:00':
      'autumn overlap: runs once, the reference runs at both instants',
    '30 2 * * * | America/New_York | 2024-03-09T12:00:00+00:00':
      'spring gap: runs at 03:30, the reference skips the missing 02:30',
    '0 12 * * sun | Australia/Lord_Howe | 2024-03-09T12:00:00+00:00':
      'half-hour DST: the list stops at the change (a note is shown)',
  }
  const run = (c: (typeof cases)[number]) => {
    try {
      return explainCron(c.expr, 10, c.zone, new Date(c.from))
    } catch {
      return null
    }
  }
  it('matches every fixture except the documented DST differences', { timeout: 60000 }, () => {
    const bad: string[] = []
    const seen: string[] = []
    for (const c of cases) {
      const got = run(c)?.runs ?? []
      if (JSON.stringify(got) === JSON.stringify(c.runs ?? [])) continue
      const key = `${c.expr} | ${c.zone} | ${c.from}`
      seen.push(key)
      if (!KNOWN[key]) bad.push(key)
    }
    expect(bad).toEqual([])
    expect(seen.sort()).toEqual(Object.keys(KNOWN).sort()) // a documented difference that stopped differing must be removed
  })
  it('says so when fewer runs than requested could be computed', () => {
    const c = cases.find(
      (x) =>
        x.zone === 'Australia/Lord_Howe' &&
        x.expr === '0 12 * * sun' &&
        x.from.startsWith('2024-03-09'),
    )!
    expect(run(c)?.note).toContain('Only 4 of 10')
  })
})

describe('explanations', () => {
  it.each([
    ['0 9 * * 1-5', 'At 09:00 AM, Monday through Friday'],
    ['*/15 * * * *', 'Every 15 minutes'],
    ['0 0 1 * *', 'At 12:00 AM, on day 1 of the month'],
  ])('%s', (e, want) => expect(explainCron(e, 1, 'UTC', new Date(0)).text).toBe(want))
})

describe('validation', () => {
  it('requires exactly five fields and rejects Quartz symbols', () => {
    expect(err(() => cleanExpression('* * * *'))).toContain(
      'exactly 5 fields; this has 4'.replace('; this has 4', ''),
    )
    expect(err(() => cleanExpression('0 0 9 * * *'))).toContain('this has 6')
    expect(err(() => cleanExpression('0 0 L * *'))).toContain('Quartz')
    expect(err(() => cleanExpression('0 0 ? * *'))).toContain('Quartz')
    expect(err(() => cleanExpression('   '))).toContain('Enter a cron')
    expect(err(() => cleanExpression('x'.repeat(300)))).toContain('too long')
    expect(cleanExpression('  0   9 * *   mon ')).toBe('0 9 * * mon')
  })
  it('rejects out-of-range values, bad zones and bad run counts without throwing raw errors', () => {
    for (const e of [
      '61 * * * *',
      '* 25 * * *',
      '* * 32 * *',
      '* * * 13 *',
      '* * * * 9',
      'a b c d e',
    ])
      expect(err(() => explainCron(e, 3, 'UTC', new Date(0)))).not.toBe('')
    expect(err(() => explainCron('* * * * *', 3, 'Mars/Base', new Date(0)))).toContain('time zone')
    expect(err(() => explainCron('* * * * *', 0, 'UTC', new Date(0)))).toContain('between 1')
    expect(err(() => explainCron('* * * * *', MAX_RUNS + 1, 'UTC', new Date(0)))).toContain(
      'between 1',
    )
  })
  it('an expression that can never fire (Feb 30) gives an error or no runs, never a hang', () => {
    const t = Date.now()
    let runs: string[] = []
    try {
      runs = explainCron('0 0 30 2 *', 3, 'UTC', new Date(0)).runs
    } catch (e) {
      expect(e).toBeInstanceOf(DevError)
    }
    expect(runs).toEqual([])
    expect(Date.now() - t).toBeLessThan(3000)
  })
})
