//  Copyright (c) 2025-present, chaterm.ai  All rights reserved.
//  This source code is licensed under the GPL-3.0

import type { ScheduleSpec } from '@shared/scheduled-task'

interface CronFields {
  minutes: Set<number>
  hours: Set<number>
  daysOfMonth: Set<number>
  months: Set<number>
  daysOfWeek: Set<number>
  dayOfMonthRestricted: boolean
  dayOfWeekRestricted: boolean
}

const FIELD_RANGES: Array<[name: string, min: number, max: number]> = [
  ['minute', 0, 59],
  ['hour', 0, 23],
  ['day of month', 1, 31],
  ['month', 1, 12],
  ['day of week', 0, 7]
]

function parseField(field: string, name: string, min: number, max: number): Set<number> {
  const values = new Set<number>()
  for (const part of field.split(',')) {
    const match = /^(\*|\d+(?:-\d+)?)(?:\/(\d+))?$/.exec(part)
    if (!match) throw new Error(`Invalid ${name} field: "${field}"`)
    const [, range, stepText] = match
    const step = stepText === undefined ? 1 : Number(stepText)
    if (step < 1) throw new Error(`Invalid step in ${name} field: "${field}"`)
    let start = min
    let end = max
    if (range !== '*') {
      const [from, to] = range.split('-').map(Number)
      start = from
      // "5/15" means "from 5 to the end, every 15".
      end = to ?? (stepText === undefined ? from : max)
    }
    if (start < min || end > max || start > end) throw new Error(`${name} field out of range (${min}-${max}): "${field}"`)
    for (let value = start; value <= end; value += step) values.add(value)
  }
  return values
}

export function parseCron(expression: string): CronFields {
  const fields = expression.trim().split(/\s+/)
  if (fields.length !== 5) throw new Error('A cron expression needs five fields: minute hour day-of-month month day-of-week')
  const [minutes, hours, daysOfMonth, months, daysOfWeek] = fields.map((field, index) => parseField(field, ...FIELD_RANGES[index]))
  // Both 0 and 7 mean Sunday.
  if (daysOfWeek.delete(7)) daysOfWeek.add(0)
  return {
    minutes,
    hours,
    daysOfMonth,
    months,
    daysOfWeek,
    dayOfMonthRestricted: fields[2] !== '*',
    dayOfWeekRestricted: fields[4] !== '*'
  }
}

function matches(fields: CronFields, date: Date): boolean {
  if (!fields.minutes.has(date.getMinutes()) || !fields.hours.has(date.getHours()) || !fields.months.has(date.getMonth() + 1)) return false
  const dayOfMonth = fields.daysOfMonth.has(date.getDate())
  const dayOfWeek = fields.daysOfWeek.has(date.getDay())
  // Standard cron: when both day fields are restricted, either one matching is enough.
  return fields.dayOfMonthRestricted && fields.dayOfWeekRestricted ? dayOfMonth || dayOfWeek : dayOfMonth && dayOfWeek
}

/** True when the expression fires in the minute that contains `date` (local time). */
export function cronMatches(expression: string, date: Date): boolean {
  return matches(parseCron(expression), date)
}

const SEARCH_LIMIT_MINUTES = 366 * 24 * 60

/** First minute strictly after `after` at which the expression fires, or null if none within a year. */
export function nextRunAfter(expression: string, after: Date): Date | null {
  const fields = parseCron(expression)
  const candidate = new Date(after)
  candidate.setSeconds(0, 0)
  for (let i = 0; i < SEARCH_LIMIT_MINUTES; i++) {
    candidate.setMinutes(candidate.getMinutes() + 1)
    if (matches(fields, candidate)) return candidate
  }
  return null
}

function parseTime(time: string): { hour: number; minute: number } {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time)
  const hour = Number(match?.[1])
  const minute = Number(match?.[2])
  if (!match || hour > 23 || minute > 59) throw new Error(`Invalid time: "${time}"`)
  return { hour, minute }
}

/** Convert a schedule to a validated cron expression. Throws with a readable reason when invalid. */
export function scheduleToCron(schedule: ScheduleSpec): string {
  let expression: string
  switch (schedule.kind) {
    case 'hourly':
      expression = `${schedule.minute} * * * *`
      break
    case 'daily': {
      const { hour, minute } = parseTime(schedule.time)
      expression = `${minute} ${hour} * * *`
      break
    }
    case 'weekly': {
      const { hour, minute } = parseTime(schedule.time)
      expression = `${minute} ${hour} * * ${schedule.weekday}`
      break
    }
    case 'cron':
      expression = schedule.expression.trim()
      break
    default:
      throw new Error('Unknown schedule kind')
  }
  parseCron(expression)
  return expression
}
