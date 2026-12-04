//  Copyright (c) 2025-present, chaterm.ai  All rights reserved.
//  This source code is licensed under the GPL-3.0

export const DSML_PARAM_PREFIX = '__chaterm_dsml_b64__'

export function encodeDsmlParam(value: string): string {
  return `${DSML_PARAM_PREFIX}${Buffer.from(value, 'utf8').toString('base64')}`
}

export function decodeDsmlParam(value: string): string {
  if (!value.startsWith(DSML_PARAM_PREFIX)) return value
  return Buffer.from(value.slice(DSML_PARAM_PREFIX.length), 'base64').toString('utf8')
}

/**
 * Text-mode port of DeepSeek's official `OutputParser` DSML state machine
 * (`deepseek-ai/deepseek-recipe`, `src/stream/output_parser.rs`).
 *
 * The official parser normally receives token IDs so it can distinguish a DSML
 * special token from ordinary text that merely spells the same characters.
 * Chaterm only receives text chunks, so this port matches markers by spelling,
 * which is the official parser's documented `ChunkKind::Text` behaviour.
 *
 * It recognizes the tool-call block grammar and emits Chaterm XML:
 *
 *   <｜DSML｜tool_calls>
 *     <｜DSML｜invoke name="execute_command">
 *       <｜DSML｜parameter name="command" string="true">ls -la</｜DSML｜parameter>
 *     </｜DSML｜invoke>
 *   </｜DSML｜tool_calls>
 *
 * Parameter values are base64-framed because DSML values can contain XML-like
 * text; the assistant-message parser decodes them before dispatch.
 */

export interface DsmlConversionResult {
  text: string
  converted: boolean
}

interface ParsedParam {
  name: string
  value: string
}

interface ParsedTool {
  name: string
  params: ParsedParam[]
}

interface BlockResult {
  tools: ParsedTool[]
  end: number
}

const DSML = '(?:[｜|‖]\\s*)+DSML\\s*(?:[｜|‖]\\s*)+'

const TOOL_CALLS_OPEN = new RegExp(`\\n*<${DSML}(?:tool_calls|calls)>`, 'i')
const TOOL_CALLS_CLOSE = new RegExp(`^</${DSML}(?:tool_calls|calls)>`, 'i')
const INVOKE_OPEN = new RegExp(`^<${DSML}invoke\\s+name="([^"<>]+)"\\s*>`, 'i')
const INVOKE_CLOSE = new RegExp(`^</${DSML}invoke>`, 'i')
const PARAM_OPEN = new RegExp(`^<${DSML}parameter\\s+name="([^"<>]+)"\\s+string="(?:true|false)"\\s*>`, 'i')
const PARAM_CLOSE = new RegExp(`^</${DSML}parameter>`, 'i')
const LEADING_WHITESPACE = /^\s+/

/**
 * Parse one tool-call block strictly. Anything outside the official grammar
 * (XML parameters, stray text, missing closers) returns null so the caller can
 * hand the untouched message to the lenient parser.
 */
function parseBlock(message: string, start: number): BlockResult | null {
  let cursor = start
  let currentTool: ParsedTool | undefined
  let currentParam: ParsedParam | undefined
  const tools: ParsedTool[] = []

  while (cursor < message.length) {
    const rest = message.slice(cursor)

    // Inside a parameter value only the parameter closer is a marker; every
    // other byte, including text that spells a DSML opener, is kept verbatim.
    if (currentParam) {
      const paramClose = PARAM_CLOSE.exec(rest)
      if (paramClose) {
        currentParam = undefined
        cursor += paramClose[0].length
      } else {
        currentParam.value += message[cursor]
        cursor += 1
      }
      continue
    }

    const whitespace = LEADING_WHITESPACE.exec(rest)
    if (whitespace) {
      cursor += whitespace[0].length
      continue
    }

    if (!currentTool) {
      const close = TOOL_CALLS_CLOSE.exec(rest)
      if (close) return { tools, end: cursor + close[0].length }
      const invoke = INVOKE_OPEN.exec(rest)
      if (!invoke) return null
      currentTool = { name: invoke[1], params: [] }
      tools.push(currentTool)
      cursor += invoke[0].length
      continue
    }

    const invokeClose = INVOKE_CLOSE.exec(rest)
    if (invokeClose) {
      currentTool = undefined
      cursor += invokeClose[0].length
      continue
    }

    const param = PARAM_OPEN.exec(rest)
    if (!param) return null
    currentParam = { name: param[1], value: '' }
    currentTool.params.push(currentParam)
    cursor += param[0].length
  }

  return null
}

/**
 * Return whether a registered XML tool call is still open at the end of `text`.
 * Like the assistant-message parser, an open parameter ends only at its own
 * closer and a tool only at its closer outside parameters, so tags inside
 * parameter values do not change the state.
 */
function endsInsideXmlTool(text: string, toolNames: readonly string[], paramNames: readonly string[]): boolean {
  let openTool: string | undefined
  let openParam: string | undefined
  for (const [, slash, name] of text.matchAll(/<(\/?)(\w+)>/g)) {
    if (!openTool) {
      if (!slash && toolNames.includes(name)) openTool = name
    } else if (openParam) {
      if (slash && name === openParam) openParam = undefined
    } else if (!slash && paramNames.includes(name)) {
      openParam = name
    } else if (slash && name === openTool) {
      openTool = undefined
    }
  }
  return openTool !== undefined
}

function toolToXml(tool: ParsedTool, paramNames: readonly string[]): string {
  const params = tool.params
    .filter((param) => paramNames.includes(param.name))
    .map((param) => `<${param.name}>${encodeDsmlParam(param.value)}</${param.name}>`)
    .join('')
  return `<${tool.name}>${params}</${tool.name}>`
}

export function convertDsmlToolCalls(message: string, toolNames: readonly string[], paramNames: readonly string[]): DsmlConversionResult {
  // Fast path: no DSML marker spelling.
  if (!/DSML/i.test(message)) return { text: message, converted: false }

  let cursor = 0
  let output = ''
  let converted = false

  while (cursor < message.length) {
    const openMatch = TOOL_CALLS_OPEN.exec(message.slice(cursor))
    if (!openMatch) {
      output += message.slice(cursor)
      break
    }

    const blockStart = cursor + openMatch.index
    if (endsInsideXmlTool(message.slice(cursor, blockStart), toolNames, paramNames)) {
      // The block sits inside an XML tool call (for example a DSML example in
      // write_to_file content). It is data, not protocol, so leave the whole
      // message to the existing parser.
      return { text: message, converted: false }
    }

    output += message.slice(cursor, blockStart)
    const parsed = parseBlock(message, blockStart + openMatch[0].length)

    if (!parsed) {
      // Keep Chaterm's existing lenient DSML/mangled-opener compatibility for
      // variants the official grammar rejects. The generic parser handles them
      // and the recovery layer protects against residue.
      return { text: message, converted: false }
    }

    if (parsed.tools.some((tool) => !toolNames.includes(tool.name))) {
      // An unregistered tool in this block; leave the whole message to
      // Chaterm's existing parser, which preserves unregistered DSML as
      // ordinary text instead of dropping it.
      return { text: message, converted: false }
    }
    output += parsed.tools.map((tool) => toolToXml(tool, paramNames)).join('')
    converted = true
    cursor = parsed.end
  }

  return { text: output, converted }
}
