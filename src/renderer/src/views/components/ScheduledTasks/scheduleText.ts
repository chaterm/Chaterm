import type { ScheduleSpec } from '@shared/scheduled-task'

type Translate = (key: string) => string

/** One-line description of a schedule, e.g. "Every week Monday 08:00". */
export function describeSchedule(schedule: ScheduleSpec, t: Translate): string {
  switch (schedule.kind) {
    case 'hourly':
      return `${t('scheduledTask.kind.hourly')} :${String(schedule.minute).padStart(2, '0')}`
    case 'daily':
      return `${t('scheduledTask.kind.daily')} ${schedule.time}`
    case 'weekly':
      return `${t('scheduledTask.kind.weekly')} ${t(`scheduledTask.weekday.${schedule.weekday}`)} ${schedule.time}`
    case 'once':
      return `${t('scheduledTask.kind.once')} ${schedule.at}`
    default:
      return schedule.expression
  }
}

export const formatTime = (timestamp: number): string => new Date(timestamp).toLocaleString()

/** Electron prefixes IPC errors; keep only the reason the main process gave. */
export const ipcErrorMessage = (error: unknown): string =>
  String(error instanceof Error ? error.message : error).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
