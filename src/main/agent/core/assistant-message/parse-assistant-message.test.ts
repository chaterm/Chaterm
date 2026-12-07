import { describe, expect, it } from 'vitest'
import { hasUsableAssistantContent, parseAssistantMessageV2 } from './parse-assistant-message'
import { DSML_PARAM_PREFIX } from './dsml-output-parser'
import type { AssistantMessageContent, ToolUse } from '.'
import { encodeNativeParam } from '../../shared/native-tools'

const issueMessage = `The service list was offloaded. Let me read it to understand the topology.
<｜｜DSML｜｜ calls>
<｜｜DSML｜｜ invoke name="read_file">
<｜｜DSML｜｜ parameter name="path">offload/bdeba49e-89e7-45e1-bb9c-5c5675b7f875.txt</｜｜DSML｜｜ parameter>
<｜｜DSML｜｜ parameter name="limit>200</｜｜DSML｜｜ parameter>
<｜｜DSML｜｜ parameter name="offset>0</｜｜DSML｜｜ parameter>
</｜｜DSML｜｜ invoke>
</｜｜DSML｜｜ calls>`

const expectedRead = {
  type: 'tool_use',
  name: 'read_file',
  params: { path: 'offload/bdeba49e-89e7-45e1-bb9c-5c5675b7f875.txt', limit: '200', offset: '0' },
  partial: false
}

const issue2627Todos =
  '[{"id":"t1","content":"确认 MetaTube 运行状态与配置","status":"in_progress","priority":"high"},{"id":"t2","content":"分析 MetaTube 日志中的数据库连接错误","status":"pending","priority":"high"},{"id":"t3","content":"检查 Emby 刮削调用链与 MediaWarp","status":"pending","priority":"medium"},{"id":"t4","content":"验证修复并给出结论","status":"pending","priority":"medium"}]'
const issue2627Message = `<tool_name>todo_write</tool_name> <｜｜DSML｜｜ parameter name="todos">${issue2627Todos}</｜｜DSML｜｜ parameter> </｜｜DSML｜｜ invoke>`
const expectedTodoWrite = { type: 'tool_use', name: 'todo_write', params: { todos: issue2627Todos }, partial: false }

describe('parseAssistantMessageV2 DSML compatibility', () => {
  it('parses the exact issue #2627 hybrid tool header and DSML parameters', () => {
    expect(parseAssistantMessageV2(issue2627Message)).toEqual([expectedTodoWrite])
  })

  it.each(['｜｜DSML｜｜', '||DSML||'])('accepts hybrid %s calls with whitespace and multiple parameters', (marker) => {
    const message = `<tool_name>\n read_file \n</tool_name>\n<${marker} parameter name="path">a.txt</${marker} parameter><${marker} parameter name="limit" string="false">200</${marker} parameter></${marker} invoke>`
    expect(parseAssistantMessageV2(message)).toEqual([
      { type: 'tool_use', name: 'read_file', params: { path: 'a.txt', limit: '200' }, partial: false }
    ])
  })

  it('keeps hybrid calls partial at every streaming split until invoke closes', () => {
    const parameterStart = issue2627Message.indexOf('>[') + 1
    for (let end = 1; end <= issue2627Message.length; end++) {
      const blocks = parseAssistantMessageV2(issue2627Message.slice(0, end))
      const tools = blocks.filter((block) => block.type === 'tool_use')
      expect(tools).toHaveLength(end < parameterStart ? 0 : 1)
      if (tools.length > 0) {
        expect(tools[0]).toMatchObject({ name: 'todo_write', partial: end < issue2627Message.length })
        expect(blocks.some((block) => block.type === 'text')).toBe(false)
      }
    }
  })

  it('continues parsing hybrid, DSML and XML calls with surrounding text', () => {
    expect(parseAssistantMessageV2(`Plan: ${issue2627Message}${issueMessage}<read_file><path>b.txt</path></read_file>Done`)).toEqual([
      { type: 'text', content: 'Plan:', partial: false },
      expectedTodoWrite,
      { type: 'text', content: issueMessage.split('\n')[0], partial: false },
      expectedRead,
      { type: 'tool_use', name: 'read_file', params: { path: 'b.txt' }, partial: false },
      { type: 'text', content: 'Done', partial: true }
    ])
  })

  it('does not interpret standalone tool_name text or unregistered hybrid names as tools', () => {
    for (const message of ['<tool_name>todo_write</tool_name>', issue2627Message.replace('todo_write', 'unknown_tool')]) {
      expect(parseAssistantMessageV2(message)).toEqual([{ type: 'text', content: message, partial: true }])
    }
    const literalHeader = '<tool_name>todo_write</tool_name>'
    expect(parseAssistantMessageV2(`${literalHeader} is a header. ${issue2627Message}${literalHeader}`)).toEqual([
      { type: 'text', content: `${literalHeader} is a header.`, partial: false },
      expectedTodoWrite,
      { type: 'text', content: literalHeader, partial: true }
    ])
  })

  it('parses consecutive hybrid calls without merging their parameters', () => {
    expect(parseAssistantMessageV2(`${issue2627Message}${issue2627Message}`)).toEqual([expectedTodoWrite, expectedTodoWrite])
  })

  it('preserves hybrid-looking parameter contents and MCP tool_name parameters', () => {
    expect(parseAssistantMessageV2(`<write_to_file><path>a.txt</path><content>${issue2627Message}</content></write_to_file>`)).toEqual([
      { type: 'tool_use', name: 'write_to_file', params: { path: 'a.txt', content: issue2627Message }, partial: false }
    ])
    const content = '<tool_name>todo_write</tool_name><todos>[]</todos><read_file><path>example</path></read_file>'
    expect(
      parseAssistantMessageV2(
        `<tool_name>write_to_file</tool_name><｜｜DSML｜｜ parameter name="path">a.txt</｜｜DSML｜｜ parameter><｜｜DSML｜｜ parameter name="content">${content}</｜｜DSML｜｜ parameter></｜｜DSML｜｜ invoke>`
      )
    ).toEqual([{ type: 'tool_use', name: 'write_to_file', params: { path: 'a.txt', content }, partial: false }])
    expect(
      parseAssistantMessageV2(
        '<use_mcp_tool><server_name>test</server_name><tool_name>todo_write</tool_name><arguments>{}</arguments></use_mcp_tool>'
      )
    ).toEqual([{ type: 'tool_use', name: 'use_mcp_tool', params: { server_name: 'test', tool_name: 'todo_write', arguments: '{}' }, partial: false }])
  })

  it('parses the exact issue #2556 response, including missing parameter quotes', () => {
    expect(parseAssistantMessageV2(issueMessage)).toEqual([{ type: 'text', content: issueMessage.split('\n')[0], partial: false }, expectedRead])
  })

  it.each(['｜｜DSML｜｜', '||DSML||'])('accepts valid %s calls and parameter attributes', (marker) => {
    const message = issueMessage
      .replaceAll('｜｜DSML｜｜', marker)
      .replace('name="limit>', 'name="limit" string="false">')
      .replace('name="offset>', 'name="offset">')
    expect(parseAssistantMessageV2(message)[1]).toEqual(expectedRead)
  })

  it('accepts DSML markers rendered with spaces between the bars', () => {
    const message = issueMessage.replaceAll('｜｜DSML｜｜', '| DSML |')
    expect(parseAssistantMessageV2(message)).toEqual([{ type: 'text', content: issueMessage.split('\n')[0], partial: false }, expectedRead])
  })

  it.each(['tool_calls', 'function_calls'])('strips the %s wrapper and parses the invoke block', (wrapper) => {
    const message = issueMessage.replaceAll('calls', wrapper)
    expect(parseAssistantMessageV2(message)).toEqual([{ type: 'text', content: issueMessage.split('\n')[0], partial: false }, expectedRead])
  })

  it('accepts unspaced and three-pipe DSML markers', () => {
    const message = issueMessage.replaceAll('｜｜DSML｜｜ ', '|||DSML|||')
    expect(parseAssistantMessageV2(message)).toEqual([{ type: 'text', content: issueMessage.split('\n')[0], partial: false }, expectedRead])
  })

  it('keeps streamed calls partial until the invoke closes and hides DSML text at every split', () => {
    const invocationEnd = issueMessage.indexOf('</｜｜DSML｜｜ invoke>') + '</｜｜DSML｜｜ invoke>'.length
    for (let end = 1; end <= issueMessage.length; end++) {
      const blocks = parseAssistantMessageV2(issueMessage.slice(0, end))
      expect(
        blocks
          .filter((block) => block.type === 'text')
          .map((block) => block.content)
          .join('')
      ).toBe(issueMessage.split('\n')[0].slice(0, end).trim())
      for (const block of blocks) {
        if (block.type === 'tool_use') expect(block.partial).toBe(end < invocationEnd)
      }
    }
  })

  it('handles calls without introductory text, multiple invocations and trailing text', () => {
    const invocation =
      '<｜｜DSML｜｜ invoke name="read_file"><｜｜DSML｜｜ parameter name="path">a.txt</｜｜DSML｜｜ parameter></｜｜DSML｜｜ invoke>'
    expect(parseAssistantMessageV2(`<｜｜DSML｜｜ calls>${invocation}${invocation}</｜｜DSML｜｜ calls>Done`)).toEqual([
      { type: 'tool_use', name: 'read_file', params: { path: 'a.txt' }, partial: false },
      { type: 'tool_use', name: 'read_file', params: { path: 'a.txt' }, partial: false },
      { type: 'text', content: 'Done', partial: true }
    ])
  })

  it('does not execute unregistered DSML tool names', () => {
    const blocks = parseAssistantMessageV2('<｜｜DSML｜｜ calls><｜｜DSML｜｜ invoke name="unknown_tool"></｜｜DSML｜｜ invoke></｜｜DSML｜｜ calls>')
    expect(blocks.some((block) => block.type === 'tool_use')).toBe(false)
    expect(blocks[0]).toMatchObject({ type: 'text', content: '<｜｜DSML｜｜ invoke name="unknown_tool"></｜｜DSML｜｜ invoke>' })
  })

  it('preserves XML-like text inside DSML parameter values', () => {
    const content = '<content>literal</content><read_file><path>example</path></read_file>'
    expect(
      parseAssistantMessageV2(
        `<｜｜DSML｜｜ invoke name="write_to_file"><｜｜DSML｜｜ parameter name="path">a.txt</｜｜DSML｜｜ parameter><｜｜DSML｜｜ parameter name="content">${content}</｜｜DSML｜｜ parameter></｜｜DSML｜｜ invoke>`
      )
    ).toEqual([{ type: 'tool_use', name: 'write_to_file', params: { path: 'a.txt', content }, partial: false }])
  })

  it('preserves DSML-like file contents in ordinary XML calls', () => {
    const content =
      '<｜｜DSML｜｜ calls><｜｜DSML｜｜ invoke name="read_file"><｜｜DSML｜｜ parameter name="path">example</｜｜DSML｜｜ parameter></｜｜DSML｜｜ invoke></｜｜DSML｜｜ calls>'
    expect(parseAssistantMessageV2(`<write_to_file><path>a.txt</path><content>${content}</content></write_to_file>`)).toEqual([
      { type: 'tool_use', name: 'write_to_file', params: { path: 'a.txt', content }, partial: false }
    ])
  })

  it('continues parsing ordinary XML calls after DSML calls', () => {
    expect(parseAssistantMessageV2(`${issueMessage}<read_file><path>b.txt</path></read_file>`).at(-1)).toEqual({
      type: 'tool_use',
      name: 'read_file',
      params: { path: 'b.txt' },
      partial: false
    })
  })

  it('retains existing XML and plain-text behavior', () => {
    expect(parseAssistantMessageV2('Hello <read_file><path>a.txt</path></read_file>Done')).toEqual([
      { type: 'text', content: 'Hello', partial: false },
      { type: 'tool_use', name: 'read_file', params: { path: 'a.txt' }, partial: false },
      { type: 'text', content: 'Done', partial: true }
    ])
    expect(parseAssistantMessageV2('<read_file><path>a')).toEqual([{ type: 'tool_use', name: 'read_file', params: { path: 'a' }, partial: true }])
  })

  const malformedInvocation = `<execute_command">
<command>uname -a</command>
<interactive>false</interactive>
<ip>69.12.64.21</ip>
<requires_approval>false</requires_approval>
</execute_command>`

  it('parses mangled tool openers with stray attribute remnants', () => {
    expect(parseAssistantMessageV2(malformedInvocation)).toEqual([
      {
        type: 'tool_use',
        name: 'execute_command',
        params: { command: 'uname -a', interactive: 'false', ip: '69.12.64.21', requires_approval: 'false' },
        partial: false
      }
    ])
    expect(parseAssistantMessageV2(`Plan first.\n${malformedInvocation}Done`)).toEqual([
      { type: 'text', content: 'Plan first.', partial: false },
      {
        type: 'tool_use',
        name: 'execute_command',
        params: { command: 'uname -a', interactive: 'false', ip: '69.12.64.21', requires_approval: 'false' },
        partial: false
      },
      { type: 'text', content: 'Done', partial: true }
    ])
  })

  it('accepts DSML closers inside mangled-opener calls', () => {
    const message = `<execute_command">
<command>uname -a</command>
</｜｜DSML｜｜ parameter>
</｜｜DSML｜｜ invoke>`
    expect(parseAssistantMessageV2(message)).toEqual([{ type: 'tool_use', name: 'execute_command', params: { command: 'uname -a' }, partial: false }])
  })

  it('accepts DSML parameters inside mangled-opener calls', () => {
    const message = `<execute_command"><｜｜DSML｜｜ parameter name="command">uname -a</｜｜DSML｜｜ parameter></｜｜DSML｜｜ invoke>`
    expect(parseAssistantMessageV2(message)).toEqual([{ type: 'tool_use', name: 'execute_command', params: { command: 'uname -a' }, partial: false }])
  })

  it('keeps streamed mangled-opener calls partial until the invoke closes', () => {
    const message = '<execute_command"><command>uname -a</command></｜｜DSML｜｜ invoke>'
    const openerEnd = message.indexOf('>') + 1
    for (let end = 1; end <= message.length; end++) {
      const blocks = parseAssistantMessageV2(message.slice(0, end))
      const tools = blocks.filter((block) => block.type === 'tool_use')
      expect(tools).toHaveLength(end < openerEnd ? 0 : 1)
      if (tools.length > 0) {
        expect(tools[0]).toMatchObject({ name: 'execute_command', partial: end < message.length })
      }
    }
  })

  it('keeps unregistered mangled tags as ordinary text', () => {
    const message = '<div">hello</div">'
    expect(parseAssistantMessageV2(message)).toEqual([{ type: 'text', content: message, partial: true }])
  })

  const executeParams = { ip: '10.0.0.1', command: 'cat /etc/nginx/conf.d/app.conf', requires_approval: 'false', interactive: 'false' }

  it('accepts DSML parameters inside an XML tool opener', () => {
    const message = `Plan first.\n\n<todo_write>\n<｜DSML｜ parameter name="todos">[{"id":"t1"}]</｜DSML｜ parameter>\n</｜DSML｜ invoke>\n</｜DSML｜ calls>`
    expect(parseAssistantMessageV2(message)).toEqual([
      { type: 'text', content: 'Plan first.', partial: false },
      { type: 'tool_use', name: 'todo_write', params: { todos: '[{"id":"t1"}]' }, partial: false }
    ])
  })

  it('accepts XML closers and XML parameters mixed into DSML calls', () => {
    const message = `<｜DSML｜ calls>
<｜DSML｜ invoke name="execute_command">
<｜DSML｜ parameter name="ip">10.0.0.1</｜DSML｜ parameter>
<｜DSML｜ parameter name="command">cat /etc/nginx/conf.d/app.conf</command>
<requires_approval>false</requires_approval>
<interactive>false</interactive>
</execute_command>
</｜DSML｜ parameter>
</｜DSML｜ invoke>
</｜DSML｜ calls>`
    expect(parseAssistantMessageV2(message)).toEqual([{ type: 'tool_use', name: 'execute_command', params: executeParams, partial: false }])
  })

  it('accepts a DSML parameter whose opener lost its closing quote and XML closer', () => {
    const message = `Use the shell.\n\n<｜DSML｜ calls>
<｜DSML｜ invoke name="execute_command">
<｜DSML｜ parameter name="ip>10.0.0.1</ip>
<command>cat /etc/nginx/conf.d/app.conf</command>
<requires_approval>false</requires_approval>
<interactive>false</interactive>
</execute_command>
</｜DSML｜ parameter>
</｜DSML｜ invoke>
</｜DSML｜ calls>`
    expect(parseAssistantMessageV2(message)).toEqual([
      { type: 'text', content: 'Use the shell.', partial: false },
      { type: 'tool_use', name: 'execute_command', params: executeParams, partial: false }
    ])
  })

  it('keeps balanced XML text inside DSML parameters that are closed by an XML closer', () => {
    const message = `<｜DSML｜ invoke name="write_to_file"><｜DSML｜ parameter name="path">a.txt</path><｜DSML｜ parameter name="content"><content>x</content></｜DSML｜ parameter></｜DSML｜ invoke>`
    expect(parseAssistantMessageV2(message)).toEqual([
      { type: 'tool_use', name: 'write_to_file', params: { path: 'a.txt', content: '<content>x</content>' }, partial: false }
    ])
  })

  it('decodes base64 parameter values produced by native tool calls', () => {
    const command = `printf "<&>" && echo 'done'`
    const message = `<execute_command><command>${encodeNativeParam(command)}</command><interactive>${encodeNativeParam('false')}</interactive></execute_command>`
    expect(parseAssistantMessageV2(message, { nativeToolCall: true })).toEqual([
      {
        type: 'tool_use',
        name: 'execute_command',
        params: { command, interactive: 'false' },
        partial: false
      }
    ])
  })

  it('keeps ordinary XML values that look like the native encoding', () => {
    const literal = '__chaterm_native_b64__SGVsbG8='
    const message = `<execute_command><command>${literal}</command></execute_command>`
    expect(parseAssistantMessageV2(message)).toEqual([
      {
        type: 'tool_use',
        name: 'execute_command',
        params: { command: literal },
        partial: false
      }
    ])
  })

  it('keeps literal bridge-like markers inside XML parameter values', () => {
    const content = '<!--chaterm-native-tool-->\n__chaterm_native_b64__SGVsbG8='
    const message = `<write_to_file><path>notes.md</path><content>${content}</content></write_to_file>`
    expect(parseAssistantMessageV2(message)).toEqual([
      {
        type: 'tool_use',
        name: 'write_to_file',
        params: { path: 'notes.md', content },
        partial: false
      }
    ])
  })

  it('preserves literal markers and prefix-like values carried through the native bridge', () => {
    const content = '<!--chaterm-native-tool-->__chaterm_native_b64__SGVsbG8='
    const message = `<write_to_file><path>${encodeNativeParam('notes.md')}</path><content>${encodeNativeParam(content)}</content></write_to_file>`
    expect(parseAssistantMessageV2(message, { nativeToolCall: true })).toEqual([
      {
        type: 'tool_use',
        name: 'write_to_file',
        params: { path: 'notes.md', content },
        partial: false
      }
    ])
  })
})

describe('official DSML output parser port', () => {
  it('converts a standard DSML tool-call block and preserves surrounding text', () => {
    const message = `Before.

<｜DSML｜tool_calls>
<｜DSML｜invoke name="execute_command">
<｜DSML｜parameter name="command" string="true">printf "<&>"</｜DSML｜parameter>
<｜DSML｜parameter name="ip" string="true">10.0.0.1</｜DSML｜parameter>
</｜DSML｜invoke>
</｜DSML｜tool_calls>

After.`

    const blocks = parseAssistantMessageV2(message)
    expect(blocks).toContainEqual({
      type: 'tool_use',
      name: 'execute_command',
      params: { command: 'printf "<&>"', ip: '10.0.0.1' },
      partial: false
    })
    const text = blocks
      .filter((block) => block.type === 'text')
      .map((block) => block.content)
      .join('')
    expect(text).toContain('Before.')
    expect(text).toContain('After.')
  })

  it('converts multiple invokes in one tool-call block', () => {
    const message = `<｜DSML｜tool_calls>
<｜DSML｜invoke name="read_file">
<｜DSML｜parameter name="path" string="true">a.txt</｜DSML｜parameter>
</｜DSML｜invoke>
<｜DSML｜invoke name="read_file">
<｜DSML｜parameter name="path" string="true">b.txt</｜DSML｜parameter>
</｜DSML｜invoke>
</｜DSML｜tool_calls>`

    const tools = parseAssistantMessageV2(message).filter((block) => block.type === 'tool_use')
    expect(tools).toEqual([
      { type: 'tool_use', name: 'read_file', params: { path: 'a.txt' }, partial: false },
      { type: 'tool_use', name: 'read_file', params: { path: 'b.txt' }, partial: false }
    ])
  })

  const D = '｜DSML｜'
  const dsmlBlock = (inner: string) => `<${D}tool_calls>
<${D}invoke name="execute_command">
${inner}
</${D}invoke>
</${D}tool_calls>`
  // Re-parse every prefix the way streaming chunks arrive.
  const parsePrefixes = (message: string): AssistantMessageContent[][] =>
    Array.from({ length: message.length }, (_, i) => parseAssistantMessageV2(message.slice(0, i + 1)))
  const toolUses = (blocks: AssistantMessageContent[]): ToolUse[] => blocks.filter((block): block is ToolUse => block.type === 'tool_use')
  const expectNoBridgeLeak = (blocks: AssistantMessageContent[]) => {
    for (const tool of toolUses(blocks)) {
      for (const value of Object.values(tool.params)) expect(value).not.toContain(DSML_PARAM_PREFIX)
    }
  }

  it('streams a standard DSML call without leaking bridge encoding', () => {
    const message = dsmlBlock(`<${D}parameter name="command" string="true">echo "</command>"</${D}parameter>`)
    const expected = { type: 'tool_use', name: 'execute_command', params: { command: 'echo "</command>"' }, partial: false }
    for (const blocks of parsePrefixes(message)) {
      expectNoBridgeLeak(blocks)
      for (const tool of toolUses(blocks)) expect(tool.name).toBe('execute_command')
    }
    expect(parseAssistantMessageV2(message)).toEqual([expected])
  })

  it('keeps DSML opener text inside a parameter value verbatim', () => {
    const message = dsmlBlock(
      `<${D}parameter name="command" string="true">printf 'invoke name="todo_read"'</${D}parameter>
<${D}parameter name="requires_approval" string="true">false</${D}parameter>`
    )
    const expected = {
      type: 'tool_use',
      name: 'execute_command',
      params: { command: `printf 'invoke name="todo_read"'`, requires_approval: 'false' },
      partial: false
    }
    for (const blocks of parsePrefixes(message)) {
      expectNoBridgeLeak(blocks)
      for (const tool of toolUses(blocks)) {
        expect(tool.name).toBe('execute_command')
        if (!tool.partial) expect(tool).toEqual(expected)
      }
    }
    expect(parseAssistantMessageV2(message)).toEqual([expected])
  })

  it('preserves XML parameters mixed into a DSML invoke', () => {
    const message = dsmlBlock(`<${D}parameter name="command" string="true">ls</${D}parameter>
<ip>10.0.0.1</ip>
<requires_approval>false</requires_approval>`)
    const expected = {
      type: 'tool_use',
      name: 'execute_command',
      params: { command: 'ls', ip: '10.0.0.1', requires_approval: 'false' },
      partial: false
    }
    for (const blocks of parsePrefixes(message)) {
      expectNoBridgeLeak(blocks)
      for (const tool of toolUses(blocks)) {
        expect(tool.name).toBe('execute_command')
        if (!tool.partial) expect(tool).toEqual(expected)
      }
    }
    expect(parseAssistantMessageV2(message)).toEqual([expected])
  })

  it('converts a DSML block that follows a closed XML tool call', () => {
    const message = `<read_file><path>a.txt</path></read_file>
${dsmlBlock(`<${D}parameter name="command" string="true">echo "</command>"</${D}parameter>`)}`
    expect(toolUses(parseAssistantMessageV2(message))).toEqual([
      { type: 'tool_use', name: 'read_file', params: { path: 'a.txt' }, partial: false },
      { type: 'tool_use', name: 'execute_command', params: { command: 'echo "</command>"' }, partial: false }
    ])
  })

  it('keeps an unregistered invoke as text when a block mixes it with a registered tool', () => {
    const unregistered = `<${D}invoke name="foo_tool">
<${D}parameter name="x" string="true">1</${D}parameter>
</${D}invoke>`
    const message = `<${D}tool_calls>
${unregistered}
<${D}invoke name="read_file">
<${D}parameter name="path" string="true">a.txt</${D}parameter>
</${D}invoke>
</${D}tool_calls>`
    for (const blocks of parsePrefixes(message)) {
      expectNoBridgeLeak(blocks)
      for (const tool of toolUses(blocks)) expect(tool.name).toBe('read_file')
    }
    expect(parseAssistantMessageV2(message)).toEqual([
      { type: 'text', content: unregistered, partial: false },
      { type: 'tool_use', name: 'read_file', params: { path: 'a.txt' }, partial: false }
    ])
  })

  it('does not convert a DSML example inside an XML parameter value', () => {
    const example = dsmlBlock(`<${D}parameter name="command" string="true">ls</${D}parameter>`)
    const message = `<write_to_file>
<path>doc.md</path>
<content>Example:
${example}
</content>
</write_to_file>`
    for (const blocks of parsePrefixes(message)) {
      expectNoBridgeLeak(blocks)
      for (const tool of toolUses(blocks)) expect(tool.name).toBe('write_to_file')
    }
    expect(parseAssistantMessageV2(message)).toEqual([
      { type: 'tool_use', name: 'write_to_file', params: { path: 'doc.md', content: `Example:\n${example}` }, partial: false }
    ])
  })

  it('does not convert a DSML example after a literal tool closer inside XML content', () => {
    const example = dsmlBlock(`<${D}parameter name="command" string="true">ls</${D}parameter>`)
    const content = `Use </write_to_file> to close. Example:\n${example}`
    const message = `<write_to_file>
<path>doc.md</path>
<content>${content}</content>
</write_to_file>`
    for (const blocks of parsePrefixes(message)) {
      expectNoBridgeLeak(blocks)
      for (const tool of toolUses(blocks)) expect(tool.name).toBe('write_to_file')
    }
    expect(parseAssistantMessageV2(message)).toEqual([
      { type: 'tool_use', name: 'write_to_file', params: { path: 'doc.md', content }, partial: false }
    ])
  })

  it('preserves a literal bridge marker inside XML parameter values', () => {
    const content = 'A<!--chaterm-dsml-tool-->B'
    const xml = `<write_to_file><path>a.txt</path><content>${content}</content></write_to_file>`
    expect(parseAssistantMessageV2(xml)).toEqual([{ type: 'tool_use', name: 'write_to_file', params: { path: 'a.txt', content }, partial: false }])
    const mixed = `${xml}\n${dsmlBlock(`<${D}parameter name="command" string="true">ls</${D}parameter>`)}`
    expect(toolUses(parseAssistantMessageV2(mixed))).toEqual([
      { type: 'tool_use', name: 'write_to_file', params: { path: 'a.txt', content }, partial: false },
      { type: 'tool_use', name: 'execute_command', params: { command: 'ls' }, partial: false }
    ])
  })

  it('keeps earlier DSML conversions when a later block falls back', () => {
    const command = { type: 'tool_use', name: 'execute_command', params: { command: 'printf "</command>"' }, partial: false }
    const first = dsmlBlock(`<${D}parameter name="command" string="true">printf "</command>"</${D}parameter>`)
    const example = dsmlBlock(`<${D}parameter name="command" string="true">ls</${D}parameter>`)
    const content = `Example:\n${example}`
    const insideXml = `${first}\n<write_to_file><path>doc.md</path><content>${content}</content></write_to_file>`
    expect(toolUses(parseAssistantMessageV2(insideXml))).toEqual([
      command,
      { type: 'tool_use', name: 'write_to_file', params: { path: 'doc.md', content }, partial: false }
    ])
    const lenient = `${first}\n<${D}calls>\n<${D}invoke name="read_file">\n<${D}parameter name="path">a.txt</${D}parameter>\n</${D}invoke>\n</${D}calls>`
    expect(toolUses(parseAssistantMessageV2(lenient))).toEqual([
      command,
      { type: 'tool_use', name: 'read_file', params: { path: 'a.txt' }, partial: false }
    ])
    const unregistered = `<${D}invoke name="foo_tool">\n<${D}parameter name="x" string="true">1</${D}parameter>\n</${D}invoke>`
    const blocks = parseAssistantMessageV2(`${first}\n<${D}tool_calls>\n${unregistered}\n</${D}tool_calls>`)
    expect(toolUses(blocks)).toEqual([command])
    expect(blocks).toContainEqual({ type: 'text', content: unregistered, partial: true })
  })

  it('decodes only parameters produced by DSML conversion', () => {
    const content = `${DSML_PARAM_PREFIX}YQ==`
    const message = `<write_to_file><path>a.txt</path><content>${content}</content></write_to_file>
${dsmlBlock(`<${D}parameter name="command" string="true">ls</${D}parameter>`)}`
    expect(toolUses(parseAssistantMessageV2(message))).toEqual([
      { type: 'tool_use', name: 'write_to_file', params: { path: 'a.txt', content }, partial: false },
      { type: 'tool_use', name: 'execute_command', params: { command: 'ls' }, partial: false }
    ])
  })

  it('trims newlines around standard DSML parameter values', () => {
    const message = `<${D}tool_calls>
<${D}invoke name="read_file">
<${D}parameter name="path" string="true">
a.txt
</${D}parameter>
</${D}invoke>
</${D}tool_calls>`
    expect(parseAssistantMessageV2(message)).toEqual([{ type: 'tool_use', name: 'read_file', params: { path: 'a.txt' }, partial: false }])
  })
})

describe('parseAssistantMessageV2 stray closing tags', () => {
  it('returns no content for a lone tool closing tag', () => {
    expect(parseAssistantMessageV2('</execute_command>')).toEqual([])
  })

  it('strips a stray closer while keeping surrounding prose', () => {
    expect(parseAssistantMessageV2('Done.\n</execute_command>')).toMatchObject([{ type: 'text', content: 'Done.' }])
  })

  it('treats a turn containing only markup residue as unusable', () => {
    expect(hasUsableAssistantContent(parseAssistantMessageV2('</execute_command>'))).toBe(false)
    expect(hasUsableAssistantContent(parseAssistantMessageV2('</execute_command>\nWorking on it.'))).toBe(true)
  })

  it('treats truncated or DSML-only markup as unusable', () => {
    expect(hasUsableAssistantContent(parseAssistantMessageV2('</execute_comman'))).toBe(false)
    expect(hasUsableAssistantContent(parseAssistantMessageV2('</｜｜DSML｜｜ invoke>'))).toBe(false)
    expect(hasUsableAssistantContent(parseAssistantMessageV2('Use <div> here'))).toBe(true)
  })

  it('preserves tool closers inside Markdown code', () => {
    expect(parseAssistantMessageV2('To close it, write `</execute_command>`.')).toMatchObject([
      { type: 'text', content: 'To close it, write `</execute_command>`.' }
    ])
    expect(parseAssistantMessageV2('```xml\n</execute_command>\n```')).toMatchObject([{ type: 'text', content: '```xml\n</execute_command>\n```' }])
  })

  it('keeps ordinary angle-bracket text substantive', () => {
    expect(hasUsableAssistantContent(parseAssistantMessageV2('x < 5 and y > 2'))).toBe(true)
    expect(hasUsableAssistantContent(parseAssistantMessageV2('<div>'))).toBe(true)
  })

  it('treats bare DSML closers as unusable', () => {
    expect(parseAssistantMessageV2('</parameter>\n</invoke>')).toEqual([])
    expect(hasUsableAssistantContent(parseAssistantMessageV2('</parameter>\n</invoke>'))).toBe(false)
  })
})

describe('parseAssistantMessageV2 inline reasoning blocks', () => {
  const command = '<execute_command>\n<ip>10.0.0.1</ip>\n<command>df -h</command>\n<requires_approval>false</requires_approval>\n</execute_command>'
  const expectedCommand = {
    type: 'tool_use',
    name: 'execute_command',
    params: { ip: '10.0.0.1', command: 'df -h', requires_approval: 'false' },
    partial: false
  }

  it('keeps a leading think block as text before the tool call', () => {
    expect(parseAssistantMessageV2(`<think>\nCheck disk usage first.\n</think>\n\n${command}`)).toEqual([
      { type: 'text', content: '<think>\nCheck disk usage first.\n</think>', partial: false },
      expectedCommand
    ])
  })

  it('does not parse tool tags mentioned while thinking', () => {
    const message = `<think>\nI should call <execute_command> with df -h, then <attempt_completion>.\n</think>\n${command}`
    expect(parseAssistantMessageV2(message)).toEqual([
      { type: 'text', content: '<think>\nI should call <execute_command> with df -h, then <attempt_completion>.\n</think>', partial: false },
      expectedCommand
    ])
  })

  it('keeps an unclosed think block as partial text', () => {
    expect(parseAssistantMessageV2('<think>\nNext I will run <execute_command>')).toEqual([
      { type: 'text', content: '<think>\nNext I will run <execute_command>', partial: true }
    ])
  })

  it('treats a turn that only thinks as unusable', () => {
    expect(hasUsableAssistantContent(parseAssistantMessageV2('<think>\nNext I need to check the logs.\n</think>'))).toBe(false)
    expect(hasUsableAssistantContent(parseAssistantMessageV2('  <thinking>\nStill reasoning'))).toBe(false)
  })

  it('treats a think block followed by an answer or a tool call as usable', () => {
    expect(hasUsableAssistantContent(parseAssistantMessageV2('<think>\nDisk is fine.\n</think>\nAll disks are below 50%.'))).toBe(true)
    expect(hasUsableAssistantContent(parseAssistantMessageV2(`<think>\nCheck disk.\n</think>\n${command}`))).toBe(true)
  })

  it('only treats a think block at the start of the message as reasoning', () => {
    expect(hasUsableAssistantContent(parseAssistantMessageV2('Use the <think> tag for reasoning.'))).toBe(true)
  })
})

describe('parseAssistantMessageV2 create_scheduled_task', () => {
  it('parses the name, prompt, hosts, schedule and write flag', () => {
    const message = `<create_scheduled_task>
<name>Restart nginx</name>
<prompt>Restart nginx with systemctl and report the result.</prompt>
<ip>10.0.0.1,10.0.0.2</ip>
<schedule>2026-12-06 02:00</schedule>
<allow_writes>true</allow_writes>
</create_scheduled_task>`

    expect(parseAssistantMessageV2(message)).toEqual([
      {
        type: 'tool_use',
        name: 'create_scheduled_task',
        params: {
          name: 'Restart nginx',
          prompt: 'Restart nginx with systemctl and report the result.',
          ip: '10.0.0.1,10.0.0.2',
          schedule: '2026-12-06 02:00',
          allow_writes: 'true'
        },
        partial: false
      }
    ])
  })
})
