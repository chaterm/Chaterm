//  Copyright (c) 2025-present, chaterm.ai  All rights reserved.
//  This source code is licensed under the GPL-3.0
//
// Commands the user moved to the background: they keep running while the agent continues,
// and their new output is handed to the model with the next request.

import { randomUUID } from 'crypto'
import type { BackgroundCommandInfo } from '@shared/ExtensionMessage'

/** Unreported output kept per command; older output beyond this is dropped and counted */
const MAX_PENDING_CHARS = 4000

export interface BackgroundCommand {
  id: string
  command: string
  host: string
  startedAt: number
  running: boolean
  /** The user stopped the command from the background command list */
  stoppedByUser: boolean
  /** Output received since the last report */
  pending: string
  /** Characters dropped from the start of `pending` to keep it bounded */
  omitted: number
  /** Ends the command */
  stop: () => void
}

export interface BackgroundCommandLabels {
  running: string
  finished: string
  stopped: string
  /** Template with {{count}} for output dropped before the shown part */
  omitted: string
  noNewOutput: string
}

export class BackgroundCommandRegistry {
  private commands: BackgroundCommand[] = []

  /** @param onChange Called whenever the set of running commands changes */
  constructor(private readonly onChange: () => void = () => {}) {}

  get size(): number {
    return this.commands.length
  }

  /** The commands still running, for the list shown to the user */
  list(): BackgroundCommandInfo[] {
    return this.commands.filter((entry) => entry.running).map(({ id, command, host, startedAt }) => ({ id, command, host, startedAt }))
  }

  add(command: string, host: string, stop: () => void): BackgroundCommand {
    const entry: BackgroundCommand = {
      id: randomUUID(),
      command,
      host,
      startedAt: Date.now(),
      running: true,
      stoppedByUser: false,
      pending: '',
      omitted: 0,
      stop
    }
    this.commands.push(entry)
    this.onChange()
    return entry
  }

  append(entry: BackgroundCommand, text: string): void {
    entry.pending += text
    const overflow = entry.pending.length - MAX_PENDING_CHARS
    if (overflow > 0) {
      entry.omitted += overflow
      entry.pending = entry.pending.slice(overflow)
    }
  }

  /** Record that the command ended on its own */
  finish(entry: BackgroundCommand): void {
    if (!entry.running) return
    entry.running = false
    this.onChange()
  }

  /** Stop one command at the user's request. Returns false when it is not running any more. */
  stop(id: string): boolean {
    const entry = this.commands.find((candidate) => candidate.id === id && candidate.running)
    if (!entry) return false
    entry.stop()
    entry.stoppedByUser = true
    this.finish(entry)
    return true
  }

  /** Stop every command that is still running and forget them all */
  stopAll(): void {
    if (this.commands.length === 0) return
    for (const entry of this.commands) {
      if (entry.running) entry.stop()
    }
    this.commands = []
    this.onChange()
  }

  /**
   * Describe every background command with the output received since the previous report.
   * A command that ended is reported once and then forgotten. Returns undefined when there is nothing to report.
   */
  report(labels: BackgroundCommandLabels): string | undefined {
    if (this.commands.length === 0) return undefined

    const sections = this.commands.map((entry) => {
      const status = entry.running ? labels.running : entry.stoppedByUser ? labels.stopped : labels.finished
      const lines = [`- \`${entry.command}\` (${entry.host}): ${status}`]
      if (entry.omitted > 0) {
        lines.push(labels.omitted.replace('{{count}}', String(entry.omitted)))
      }
      lines.push(entry.pending.trim() || labels.noNewOutput)
      entry.pending = ''
      entry.omitted = 0
      return lines.join('\n')
    })

    this.commands = this.commands.filter((entry) => entry.running)
    return sections.join('\n\n')
  }
}
