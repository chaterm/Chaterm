import { describe, expect, it } from 'vitest'

import { cronMatches, nextRunAfter, parseCron, scheduleToCron } from '../schedule'

// Local-time helper: month is 1-based.
const at = (year: number, month: number, day: number, hour = 0, minute = 0) => new Date(year, month - 1, day, hour, minute, 30)

describe('scheduleToCron', () => {
  it.each([
    [{ kind: 'hourly', minute: 15 }, '15 * * * *'],
    [{ kind: 'daily', time: '08:30' }, '30 8 * * *'],
    [{ kind: 'weekly', weekday: 1, time: '23:05' }, '5 23 * * 1'],
    [{ kind: 'cron', expression: '  */10 9-17 * * 1-5 ' }, '*/10 9-17 * * 1-5']
  ] as const)('converts %j to %s', (schedule, expected) => {
    expect(scheduleToCron(schedule)).toBe(expected)
  })

  it.each([
    [{ kind: 'hourly', minute: 60 }],
    [{ kind: 'daily', time: '24:00' }],
    [{ kind: 'daily', time: '8am' }],
    [{ kind: 'weekly', weekday: 8, time: '08:00' }],
    [{ kind: 'cron', expression: '* * * *' }],
    [{ kind: 'cron', expression: '*/0 * * * *' }],
    [{ kind: 'cron', expression: '5-1 * * * *' }],
    [{ kind: 'cron', expression: 'a * * * *' }],
    [{ kind: 'unknown' }]
  ])('rejects %j', (schedule) => {
    expect(() => scheduleToCron(schedule as never)).toThrow()
  })
})

describe('cronMatches', () => {
  it('matches lists, ranges and steps', () => {
    expect(cronMatches('0,30 9-17 * * *', at(2026, 12, 7, 9, 30))).toBe(true)
    expect(cronMatches('0,30 9-17 * * *', at(2026, 12, 7, 18, 30))).toBe(false)
    expect(cronMatches('5/15 * * * *', at(2026, 12, 7, 3, 35))).toBe(true)
    expect(cronMatches('5/15 * * * *', at(2026, 12, 7, 3, 30))).toBe(false)
  })

  it('treats 7 as Sunday', () => {
    // 2026-12-06 is a Sunday.
    expect(cronMatches('0 8 * * 7', at(2026, 12, 6, 8, 0))).toBe(true)
    expect(parseCron('0 8 * * 7').daysOfWeek.has(0)).toBe(true)
  })

  it('matches either day field when both are restricted, and both otherwise', () => {
    // 2026-12-07 is a Monday, the 7th.
    expect(cronMatches('0 8 1 * 1', at(2026, 12, 7, 8, 0))).toBe(true)
    expect(cronMatches('0 8 1 * 1', at(2026, 12, 1, 8, 0))).toBe(true)
    expect(cronMatches('0 8 1 * 1', at(2026, 12, 8, 8, 0))).toBe(false)
    expect(cronMatches('0 8 1 * *', at(2026, 12, 7, 8, 0))).toBe(false)
  })
})

describe('nextRunAfter', () => {
  it('returns the next matching minute strictly after the given time', () => {
    const next = nextRunAfter('30 8 * * *', at(2026, 12, 7, 8, 30))
    expect(next).toEqual(new Date(2026, 11, 8, 8, 30, 0, 0))
  })

  it('returns null when nothing matches within a year', () => {
    expect(nextRunAfter('0 0 31 2 *', at(2026, 12, 7))).toBeNull()
  })
})
