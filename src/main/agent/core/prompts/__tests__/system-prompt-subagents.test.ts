import { describe, it, expect } from 'vitest'
import { SYSTEM_PROMPT, SYSTEM_PROMPT_CN } from '../system'
import { MAX_SUBAGENTS } from '../../task/subagents'

describe('system prompt spawn_agents guidance', () => {
  it('states the subagent limit enforced by the tool', () => {
    expect(MAX_SUBAGENTS).toBe(16)
    expect(SYSTEM_PROMPT).toContain(`A JSON array of up to ${MAX_SUBAGENTS} objects`)
    expect(SYSTEM_PROMPT_CN).toContain(`最多 ${MAX_SUBAGENTS} 个对象`)
  })

  it('prefers subagents for read-only work on several hosts', () => {
    expect(SYSTEM_PROMPT).toContain('This is the preferred way to work on two or more hosts')
    expect(SYSTEM_PROMPT).toContain('spawn them in batches')
    expect(SYSTEM_PROMPT_CN).toContain('处理两台及以上主机时优先使用它')
    expect(SYSTEM_PROMPT_CN).toContain('分批启动')
  })
})
