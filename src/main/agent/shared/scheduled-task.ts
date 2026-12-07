//  Copyright (c) 2025-present, chaterm.ai  All rights reserved.
//  This source code is licensed under the GPL-3.0

import type { Host } from './WebviewMessage'

// When a scheduled task runs. Presets are stored as-is so the form can be reopened for editing.
export type ScheduleSpec =
  | { kind: 'hourly'; minute: number }
  | { kind: 'daily'; time: string } // HH:mm, local time
  | { kind: 'weekly'; weekday: number; time: string } // weekday 0 (Sunday) - 6
  | { kind: 'cron'; expression: string } // five fields: minute hour day-of-month month day-of-week
  | { kind: 'once'; at: string } // YYYY-MM-DD HH:mm, local time; runs a single time

export const DEFAULT_RUN_TIMEOUT_MINUTES = 15
export const MAX_RUN_TIMEOUT_MINUTES = 24 * 60

export type ScheduledRunStatus = 'running' | 'success' | 'failed' | 'timeout'

export interface ScheduledTaskInput {
  name: string
  prompt: string
  hosts: Host[]
  schedule: ScheduleSpec
  enabled: boolean
  // False (default): only read-only commands run and everything else is refused.
  allowWrites: boolean
  // Name of a configured model; empty or missing uses the default model.
  modelName?: string
  // A run still going after this many minutes is stopped and recorded as timed out.
  timeoutMinutes: number
}

export interface ScheduledTask extends ScheduledTaskInput {
  id: string
  createdAt: number
  updatedAt: number
  nextRunAt: number | null
  lastRun: ScheduledTaskRun | null
}

export interface ScheduledTaskRun {
  id: string
  scheduledTaskId: string
  // Id of the chat task that holds the conversation of this run.
  chatTaskId: string
  status: ScheduledRunStatus
  startedAt: number
  finishedAt: number | null
  error: string | null
  // The agent's report of a successful run.
  result: string | null
  // Commands the unattended policy refused to run.
  blockedCommands: string[]
}
