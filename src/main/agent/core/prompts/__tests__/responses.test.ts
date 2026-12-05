import { describe, expect, it } from 'vitest'
import { getFormatResponse } from '../responses'

describe('formatResponse', () => {
  it.each(['en-US', 'zh-CN'])('presents a denied tool as the user decision and names the tool (%s)', (language) => {
    const formatter = getFormatResponse(language)

    expect(formatter.toolDenied('execute_command')).toContain('execute_command')
    expect(formatter.toolDenied('execute_command')).not.toBe(formatter.toolDenied())
    expect(formatter.toolDenied()).not.toMatch(/tool: |工具：/)
  })

  it('keeps the phrases the system prompt refers to for a user rejection', () => {
    expect(getFormatResponse('en-US').toolDenied('execute_command')).toContain('The user denied this operation')
    expect(getFormatResponse('en-US').toolDenied()).toContain("the user's decision, not a tool error")
    expect(getFormatResponse('zh-CN').toolDenied()).toContain('这是用户的决定，不是工具错误')
  })

  it.each(['en-US', 'zh-CN'])('names both modes in the mode switch notice (%s)', (language) => {
    const notice = getFormatResponse(language).modeSwitched('agent', 'chat')

    expect(notice).toContain('agent')
    expect(notice).toContain('chat')
  })
})
