import cronstrue from 'cronstrue'
import { CronExpressionParser } from 'cron-parser'
import { DevError } from './errors'
import { isValidZone } from './timestamp'

export const MAX_RUNS = 20

export interface CronResult {
  /** English explanation. */
  text: string
  /** Next run times as instants (ISO 8601 UTC). */
  runs: string[]
  dialect: string
  /** Set when fewer runs than requested could be computed. */
  note?: string
}

export const DIALECT =
  'Standard 5-field cron (minute hour day-of-month month day-of-week). When both day-of-month and day-of-week are restricted, a day matches if EITHER matches (as in Vixie cron). Seconds, years, and Quartz symbols (L, W, #, ?) are not supported.'

export function cleanExpression(expr: string): string {
  const e = expr.trim().replace(/\s+/g, ' ')
  if (e === '') throw new DevError('Enter a cron expression such as 0 9 * * 1-5.')
  if (e.length > 200) throw new DevError('That expression is too long.')
  const n = e.split(' ').length
  if (n !== 5)
    throw new DevError(
      `A cron expression needs exactly 5 fields (minute hour day-of-month month day-of-week); this has ${n}. Seconds and years are not supported.`,
    )
  if (
    /[?LW#]/.test(
      e.replace(
        /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|sun|mon|tue|wed|thu|fri|sat)\b/gi,
        '',
      ),
    )
  )
    throw new DevError('The symbols ? L W # belong to Quartz cron and are not supported here.')
  return e
}

export function explainCron(expr: string, runs: number, zone: string, from: Date): CronResult {
  const e = cleanExpression(expr)
  if (!Number.isInteger(runs) || runs < 1 || runs > MAX_RUNS)
    throw new DevError(`Show between 1 and ${MAX_RUNS} runs.`)
  if (!isValidZone(zone))
    throw new DevError(
      `"${zone}" is not a time zone name this browser knows (for example Europe/Paris).`,
    )
  let text: string
  try {
    text = cronstrue.toString(e, { throwExceptionOnParseError: true, verbose: false })
  } catch (err) {
    throw new DevError(typeof err === 'string' ? err : 'That is not a valid cron expression.')
  }
  try {
    const it = CronExpressionParser.parse(e, { currentDate: from, tz: zone })
    const list = it.take(runs).map((d) => d.toDate().toISOString())
    return {
      text,
      runs: list,
      dialect: DIALECT,
      note:
        list.length < runs
          ? `Only ${list.length} of ${runs} runs could be computed. The expression may never fire again, or the time zone has an unusual daylight-saving rule that this calculator cannot step through.`
          : undefined,
    }
  } catch {
    throw new DevError('That is not a valid cron expression.')
  }
}
