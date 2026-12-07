import { describe, expect, it } from 'vitest'
import type { ChatermMessage } from '@shared/ExtensionMessage'

import { formatSubagentDuration, parseSubagents, toSubagentSteps } from '../subagents'

describe('parseSubagents', () => {
  it('reads every agent, dropping fields with the wrong type', () => {
    const payload = [
      { taskId: 't1', host: '10.0.0.1', task: 'check disk', status: 'success', durationMs: 1200 },
      { taskId: 't2', host: '10.0.0.2', task: 7, status: 'running', durationMs: 'soon' }
    ]

    expect(parseSubagents(JSON.stringify(payload))).toEqual([
      { taskId: 't1', host: '10.0.0.1', task: 'check disk', status: 'success', durationMs: 1200 },
      { taskId: 't2', host: '10.0.0.2', task: '', status: 'running', durationMs: undefined }
    ])
  })

  it.each([
    [undefined],
    ['not json'],
    ['{}'],
    ['[]'],
    ['[null]'],
    [JSON.stringify([{ host: 'a', status: 'running' }])],
    [JSON.stringify([{ taskId: 't1', status: 'running' }])],
    [JSON.stringify([{ taskId: 't1', host: 'a', status: 'paused' }])]
  ])('returns null for %j', (content) => {
    expect(parseSubagents(content)).toBeNull()
  })
})

describe('toSubagentSteps', () => {
  const say = (kind: string, text?: string): ChatermMessage => ({ ts: 1, type: 'say', say: kind as ChatermMessage['say'], text })
  const ask = (kind: string, text?: string): ChatermMessage => ({ ts: 1, type: 'ask', ask: kind as ChatermMessage['ask'], text })

  it('keeps what the subagent ran, what came back and what it concluded', () => {
    const steps = toSubagentSteps([
      say('text', 'the task itself'),
      say('api_req_started', '{"request":"..."}'),
      say('reasoning', 'thinking'),
      say('text', ' I will check the disk. '),
      say('command', 'df -h'),
      say('command_output', 'Filesystem  Use%\n/dev/sda1   91%'),
      ask('command', 'du -sh /var'),
      say('command_output', '   '),
      say('command_blocked', 'Refused: rm -rf /var/log'),
      ask('ssh_con_failed', 'unreachable'),
      ask('api_req_failed', '401'),
      say('error', 'boom'),
      say('text'),
      say('completion_result', 'The disk is 91% full.')
    ])

    expect(steps).toEqual([
      { kind: 'text', text: 'I will check the disk.' },
      { kind: 'command', text: 'df -h' },
      { kind: 'output', text: 'Filesystem  Use%\n/dev/sda1   91%' },
      { kind: 'command', text: 'du -sh /var' },
      { kind: 'error', text: 'Refused: rm -rf /var/log' },
      { kind: 'error', text: 'unreachable' },
      { kind: 'error', text: '401' },
      { kind: 'error', text: 'boom' },
      { kind: 'report', text: 'The disk is 91% full.' }
    ])
  })

  it('has no steps for a subagent that has only received its task', () => {
    expect(toSubagentSteps([say('text', 'the task itself')])).toEqual([])
    expect(toSubagentSteps([])).toEqual([])
  })
})

describe('formatSubagentDuration', () => {
  it.each([
    [400, '0s'],
    [42_400, '42s'],
    [59_600, '1m 00s'],
    [185_000, '3m 05s']
  ])('formats %d ms as %s', (durationMs, expected) => {
    expect(formatSubagentDuration(durationMs)).toBe(expected)
  })
})
