//  Copyright (c) 2025-present, chaterm.ai  All rights reserved.
//  This source code is licensed under the GPL-3.0
//
// Copyright (c) 2025 cline Authors, All rights reserved.
// Licensed under the Apache License, Version 2.0

import { AssistantMessageContent, TextContent, ToolUse, ToolParamName, toolParamNames, toolUseNames, ToolUseName } from '.' // Assuming types are defined in index.ts or a similar file
import { convertDsmlToolCalls, decodeDsmlParam } from './dsml-output-parser'
import { decodeNativeParam } from '../../shared/native-tools'

const DSML_PREFIX = '(?:[｜|‖]\\s*)+DSML\\s*(?:[｜|‖]\\s*)+'
const DSML_MARKUP_TAG = new RegExp(`<\\s*/?\\s*${DSML_PREFIX}\\s*(?:calls|tool_calls|function_calls|invoke|parameter)\\b[^<>]*>?`, 'gi')
// DeepSeek sometimes drops the DSML special token itself and leaves only the
// XML-looking closer, e.g. "</parameter>\n</invoke>".
const BARE_DSML_CLOSE_TAG = /<\s*\/\s*(?:invoke|parameter)\s*>/gi
const MARKDOWN_CODE_SEGMENT = /(```[\s\S]*?```|`[^`\n]*`)/g
// MiniMax and GLM models can return their reasoning inline as a leading
// <think> block instead of a separate reasoning field. An unclosed block means
// the stream is still (or was cut) inside the reasoning.
const LEADING_THINK_BLOCK = /^\s*<(think|thinking)>[\s\S]*?(?:<\/\1>|$)/

// `toolUseNames` is initialized by the barrel module after this file loads, so
// these patterns are built lazily instead of at module scope.
const strayToolCloseTag = (): RegExp => new RegExp(`<\\s*/\\s*(?:${toolUseNames.join('|')})\\s*>`, 'gi')
const toolMarkupTag = (): RegExp => new RegExp(`<\\s*/?\\s*(?:${toolUseNames.join('|')})(?:\\s[^<>]*|["'][^<>]*)?>?`, 'gi')

/**
 * Remove stray registered-tool closers outside Markdown code. A closer inside a
 * code span or fence is documentation, not protocol residue.
 */
function stripStrayToolClosers(text: string): string {
  return text
    .split(MARKDOWN_CODE_SEGMENT)
    .map((part, index) => (index % 2 === 1 ? part : part.replace(strayToolCloseTag(), '').replace(BARE_DSML_CLOSE_TAG, '')))
    .join('')
}

/**
 * @description **Version 1**
 * Parses an assistant message string potentially containing mixed text and tool usage blocks
 * marked with XML-like tags into an array of structured content objects.
 *
 * This version iterates through the message character by character, building an accumulator string.
 * It maintains state to track whether it's currently parsing text, a tool use block, or a specific tool parameter.
 * It detects the start and end of tool uses and parameters by checking if the accumulator ends with
 * the corresponding opening or closing tags.
 * Special handling is included for `write_to_file` and `new_rule` tool uses to correctly parse
 * the `content` parameter, which might contain the closing tag itself, by looking for the *last*
 * occurrence of the closing tag.
 * If the input string ends mid-tag or mid-content, the last block (text or tool use) is marked as partial.
 *
 * @param assistantMessage The raw string output from the assistant.
 * @returns An array of `AssistantMessageContent` objects, which can be `TextContent` or `ToolUse`.
 *          Blocks that were not fully closed by the end of the input string will have their `partial` flag set to `true`.
 */
export function parseAssistantMessageV1(assistantMessage: string): AssistantMessageContent[] {
  const contentBlocks: AssistantMessageContent[] = []
  let currentTextContent: TextContent | undefined = undefined
  let currentTextContentStartIndex = 0
  let currentToolUse: ToolUse | undefined = undefined
  let currentToolUseStartIndex = 0
  let currentParamName: ToolParamName | undefined = undefined
  let currentParamValueStartIndex = 0
  let accumulator = ''

  for (let i = 0; i < assistantMessage.length; i++) {
    const char = assistantMessage[i]
    accumulator += char

    // --- State: Parsing a Tool Parameter ---
    // there should not be a param without a tool use
    if (currentToolUse && currentParamName) {
      const currentParamValue = accumulator.slice(currentParamValueStartIndex)
      const paramClosingTag = `</${currentParamName}>`
      if (currentParamValue.endsWith(paramClosingTag)) {
        // End of param value found
        currentToolUse.params[currentParamName] = currentParamValue.slice(0, -paramClosingTag.length).trim()
        currentParamName = undefined // Go back to parsing tool content or looking for next param
        continue // Move to next character
      } else {
        // Partial param value is accumulating
        continue // Move to next character
      }
    }

    // --- State: Parsing a Tool Use (but not a specific parameter) ---
    // no currentParamName
    if (currentToolUse) {
      const currentToolValue = accumulator.slice(currentToolUseStartIndex)
      const toolUseClosingTag = `</${currentToolUse.name}>`

      if (currentToolValue.endsWith(toolUseClosingTag)) {
        // End of a tool use found
        currentToolUse.partial = false
        contentBlocks.push(currentToolUse)
        currentToolUse = undefined // Go back to parsing text or looking for next tool
        // Reset text start index in case text follows immediately
        currentTextContentStartIndex = i + 1
        continue // Move to next character
      } else {
        // Check if starting a new parameter within the current tool use
        const possibleParamOpeningTags = toolParamNames.map((name) => `<${name}>`)
        let foundParamStart = false
        for (const paramOpeningTag of possibleParamOpeningTags) {
          if (accumulator.endsWith(paramOpeningTag)) {
            // Start of a new parameter found
            currentParamName = paramOpeningTag.slice(1, -1) as ToolParamName
            currentParamValueStartIndex = accumulator.length
            foundParamStart = true
            break
          }
        }
        if (foundParamStart) {
          continue // Move to next character
        }

        // Special case for write_to_file/new_rule content param allowing nested tags
        // Check if a </content> tag appears, potentially indicating the end of the content param
        // even if the main tool closing tag hasn't been seen yet.
        const contentParamName: ToolParamName = 'content'
        if (currentToolUse.name === 'write_to_file' && accumulator.endsWith(`</${contentParamName}>`)) {
          const toolContent = accumulator.slice(currentToolUseStartIndex)
          const contentStartTag = `<${contentParamName}>`
          const contentEndTag = `</${contentParamName}>`
          const contentStartIndex = toolContent.indexOf(contentStartTag) + contentStartTag.length
          // Use lastIndexOf to handle cases where </content> might appear within the content itself
          const contentEndIndex = toolContent.lastIndexOf(contentEndTag)

          // Ensure we found valid start/end tags and end is after start
          if (
            contentStartIndex !== -1 &&
            contentEndIndex !== -1 &&
            contentEndIndex > contentStartIndex - contentStartTag.length // Ensure end tag is after start tag begins
          ) {
            // Check if this content param was already being parsed. If so, update it.
            // If not, and we just found the closing tag, assign it.
            // This handles cases where the </content> detection might fire before
            // the <content> tag detection logic, or if the content is very short.
            if (currentParamName === contentParamName) {
              // Already parsing content, now we found the end tag
              currentToolUse.params[contentParamName] = toolContent.slice(contentStartIndex, contentEndIndex).trim()
              currentParamName = undefined // Finished with this param
            } else if (currentParamName === undefined) {
              // Not parsing a param, but found </content>. Assume it closes the content block.
              currentToolUse.params[contentParamName] = toolContent.slice(contentStartIndex, contentEndIndex).trim()
              // We stay in the "parsing tool use" state, looking for more params or the tool end tag.
            }
          }
        }

        // If none of the above, partial tool value is accumulating
        continue // Move to next character
      }
    }

    // --- State: Parsing Text (or looking for start of a tool use) ---
    // no currentToolUse
    let didStartToolUse = false
    const possibleToolUseOpeningTags = toolUseNames.map((name) => `<${name}>`)
    for (const toolUseOpeningTag of possibleToolUseOpeningTags) {
      if (accumulator.endsWith(toolUseOpeningTag)) {
        // Start of a new tool use found
        const toolName = toolUseOpeningTag.slice(1, -1) as ToolUseName
        currentToolUse = {
          type: 'tool_use',
          name: toolName,
          params: {},
          partial: true
        }
        currentToolUseStartIndex = accumulator.length

        // This also indicates the end of the current text content block (if any)
        if (currentTextContent) {
          currentTextContent.partial = false
          // Extract text content, removing the part that formed the tool opening tag
          const textEndIndex = accumulator.length - toolUseOpeningTag.length
          currentTextContent.content = accumulator.slice(currentTextContentStartIndex, textEndIndex).trim()
          // Only add if there's actual content
          if (currentTextContent.content.length > 0) {
            contentBlocks.push(currentTextContent)
          }
          currentTextContent = undefined
        } else {
          // Check if there was text before this tool use started
          const textEndIndex = accumulator.length - toolUseOpeningTag.length
          const potentialText = accumulator.slice(currentTextContentStartIndex, textEndIndex).trim()
          if (potentialText.length > 0) {
            contentBlocks.push({
              type: 'text',
              content: potentialText,
              partial: false // Ended because tool use started
            })
          }
        }

        didStartToolUse = true
        break // Found tool start, stop checking for others
      }
    }

    if (!didStartToolUse) {
      // No tool use started, so it must be text content accumulating
      // (or continuing after a closed tool use)
      if (currentTextContent === undefined) {
        // Start of a new text block
        currentTextContentStartIndex = i - (accumulator.length - currentTextContentStartIndex - 1) // Adjust start index based on how much we've accumulated since the last block ended or the beginning
        // If accumulator starts from 0, start index is i
        if (contentBlocks.length === 0 && currentToolUse === undefined) {
          currentTextContentStartIndex = accumulator.length - 1 // i
        } else {
          // Re-calculate based on the actual start of the current text segment
          // Find the end of the last block
          if (contentBlocks.length > 0) {
            // Approximation: find where the accumulator matches the end of the message string representation of the last block. This is complex.
            // Simpler: Assume text starts right after the last block ended implicitly at index i.
            // Need a more robust way to track the end index of the *raw string* corresponding to the last block.
            // Let's stick to the accumulator slice approach for simplicity in this version.
            // The start index should be where the current *unmatched* text began.
            if (contentBlocks.length > 0) {
              // This requires knowing the raw string length of the previous block, which V1 doesn't explicitly track easily.
              // We'll approximate based on the current accumulator and start index logic.
              // The issue arises if a tool tag was just closed. accumulator contains everything up to i.
              // lastBlockEndIndex should point to the character *after* the closing tag of the last block.
            }
            // Reset start index to the beginning of the *current* potential text block
            currentTextContentStartIndex = accumulator.length - 1 // Start accumulating from the current character `i`
          }

          // If we just closed a tool, text starts *after* its closing tag
          // The logic needs refinement here for accurate start index after a tool closure.
          // Let's assume for now the start index logic inside the loop handles it via slicing.
        }

        currentTextContent = {
          type: 'text',
          content: '', // Content will be filled by slicing accumulator
          partial: true
        }
      }
      // Update text content based on the accumulator from its start index
      currentTextContent.content = accumulator.slice(currentTextContentStartIndex).trimStart() // Trim start to avoid leading space if text follows tool
    }
  } // End of loop

  // --- Finalization after loop ---

  // If a tool use was open at the end
  if (currentToolUse) {
    // If a parameter was open within that tool use
    if (currentParamName) {
      // The remaining accumulator content belongs to this partial parameter
      currentToolUse.params[currentParamName] = accumulator.slice(currentParamValueStartIndex).trim()
    }
    // Add the potentially partial tool use block
    contentBlocks.push(currentToolUse)
  }
  // If text content was being accumulated at the end
  // Note: Only one of currentToolUse or currentTextContent can be defined here,
  // as starting a tool use finalizes the preceding text block.
  else if (currentTextContent) {
    // Update content one last time
    currentTextContent.content = accumulator.slice(currentTextContentStartIndex).trim()
    // Add the potentially partial text block only if it contains content
    if (currentTextContent.content.length > 0) {
      contentBlocks.push(currentTextContent)
    }
  }

  return contentBlocks
}

/**
 * @description **Version 2**
 * Parses an assistant message string potentially containing mixed text and tool usage blocks
 * marked with XML-like tags into an array of structured content objects.
 *
 * This version aims for efficiency by avoiding the character-by-character accumulator of V1.
 * It iterates through the string using an index `i`. At each position, it checks if the substring
 * *ending* at `i` matches any known opening or closing tags for tools or parameters using `startsWith`
 * with an offset.
 * It uses pre-computed Maps (`toolUseOpenTags`, `toolParamOpenTags`) for quick tag lookups.
 * State is managed using indices (`currentTextContentStart`, `currentToolUseStart`, `currentParamValueStart`)
 * pointing to the start of the current block within the original `assistantMessage` string.
 * Slicing is used to extract content only when a block (text, parameter, or tool use) is completed.
 * Special handling for `write_to_file` and `new_rule` content parameters is included, using `indexOf`
 * and `lastIndexOf` on the relevant slice to handle potentially nested closing tags.
 * If the input string ends mid-block, the last open block is added and marked as partial.
 *
 * @param assistantMessage The raw string output from the assistant.
 * @returns An array of `AssistantMessageContent` objects, which can be `TextContent` or `ToolUse`.
 *          Blocks that were not fully closed by the end of the input string will have their `partial` flag set to `true`.
 */
export function parseAssistantMessageV2(assistantMessage: string, options: { nativeToolCall?: boolean } = {}): AssistantMessageContent[] {
  // GLM models wrap tool calls with <tool_call>/<tool_call>, strip them so
  // the standard XML parser can find the actual tool tags directly.
  assistantMessage = assistantMessage.replace(/<\/?tool_call>/g, '')

  // Normalize standard DeepSeek DSML tool-call blocks with the text-mode port
  // of the official state machine before the generic XML parser runs.
  const dsmlConversion = convertDsmlToolCalls(assistantMessage, toolUseNames, toolParamNames)
  assistantMessage = dsmlConversion.text
  const dsmlBridge = dsmlConversion.converted

  // DeepSeek-compatible endpoints can leak DSML tool calls into the text stream.
  // Recognize them here so they use the same registry, approval and dispatch path
  // as XML calls. Never rewrite parameter values (commands/file contents).
  // DeepSeek and compatible relays may render the marker with fullwidth bars,
  // ASCII pipes, or spaces between the marker characters.
  const dsmlPrefix = DSML_PREFIX
  const dsmlTags = new Map<number, RegExpMatchArray>()
  for (const match of assistantMessage.matchAll(
    new RegExp(`<\\s*(/?)\\s*${dsmlPrefix}\\s*(calls|tool_calls|function_calls|invoke|parameter)\\b([^>]*)>`, 'gi')
  )) {
    dsmlTags.set(match.index + match[0].length - 1, match)
  }
  // Issue #2627: DeepSeek can replace the invoke opener with <tool_name>name</tool_name>.
  // Require a following DSML parameter before treating this header as a tool, and
  // match by position so standalone tool_name text elsewhere remains ordinary text.
  const hybridToolTags = new Map<number, RegExpMatchArray>()
  const hybridToolPattern = new RegExp(`<tool_name>\\s*(\\w+)\\s*</tool_name>(?=\\s*<${dsmlPrefix}\\s*parameter\\b[^>]*>)`, 'gi')
  for (const match of assistantMessage.matchAll(hybridToolPattern)) {
    if (toolUseNames.includes(match[1] as ToolUseName)) {
      hybridToolTags.set(match.index + match[0].length - 1, match)
    }
  }
  // DeepSeek can also mangle the opener itself, merging the XML tag with DSML
  // attribute remnants, e.g. `<execute_command">` (observed in issue reports).
  // Only openers whose tag name is a registered tool are recognized, so
  // ordinary text like `<div">` stays untouched. Parameters inside such a tool
  // may use either XML or DSML style, so closers of both flavors are accepted.
  const malformedToolTags = new Map<number, { tag: string; name: ToolUseName }>()
  for (const match of assistantMessage.matchAll(/<(\w+)["'][^<>]*>/g)) {
    const name = match[1] as ToolUseName
    if (toolUseNames.includes(name)) {
      malformedToolTags.set(match.index + match[0].length - 1, { tag: match[0], name })
    }
  }
  // A closing tag that reaches the text state has no matching opener, because
  // real tool closers are consumed by the tool-state parser. DeepSeek sometimes
  // emits only the closer (e.g. a lone `</execute_command>`); leaving it as text
  // makes the task treat the turn as a final answer.
  const cleanText = (text: string): string =>
    stripStrayToolClosers(text)
      .replace(new RegExp(`<\\s*/?\\s*${dsmlPrefix}\\s*(?:calls|tool_calls|function_calls)\\s*>`, 'gi'), '')
      // Hold back incomplete DSML tags across streaming chunks.
      .replace(/<\/?\s*(?:(?:[｜|‖]\s*){0,8}(?:D(?:S(?:M(?:L[^>]*)?)?)?)?)?$/i, '')
      .trim()

  const contentBlocks: AssistantMessageContent[] = []
  let currentTextContentStart = 0 // Index where the current text block started
  let currentTextContent: TextContent | undefined = undefined
  let currentToolUseStart = 0 // Index *after* the opening tag of the current tool use
  let currentToolUse: ToolUse | undefined = undefined
  let currentParamValueStart = 0 // Index *after* the opening tag of the current param
  let currentParamName: ToolParamName | undefined = undefined
  let isDsmlTool = false
  let lenientDsml = false
  let isDsmlParam = false

  // Precompute tags for faster lookups
  const toolUseOpenTags = new Map<string, ToolUseName>()
  const toolParamOpenTags = new Map<string, ToolParamName>()
  for (const name of toolUseNames) {
    toolUseOpenTags.set(`<${name}>`, name)
  }
  for (const name of toolParamNames) {
    toolParamOpenTags.set(`<${name}>`, name)
  }

  // Tool tags mentioned while the model is thinking are not tool calls, so the
  // reasoning block is kept as plain text without being scanned for tags.
  const thinkBlockEnd = assistantMessage.match(LEADING_THINK_BLOCK)?.[0].length ?? 0

  const len = assistantMessage.length
  for (let i = 0; i < len; i++) {
    if (i === 0 && thinkBlockEnd > 0) {
      currentTextContentStart = 0
      currentTextContent = { type: 'text', content: '', partial: true }
      i = thinkBlockEnd - 1
      continue
    }
    const currentCharIndex = i
    const dsmlTag = dsmlTags.get(i)
    // Some responses omit the closing quote in name="limit> / name="offset>.
    const dsmlName = dsmlTag?.[3].match(/^\s+name\s*=\s*["']([\w]+)(?:["'](?=\s|$)|$)/)?.[1]
    if (dsmlTag?.[1] === '' && dsmlTag[2] === 'invoke' && toolUseNames.includes(dsmlName as ToolUseName)) {
      toolUseOpenTags.set(dsmlTag[0], dsmlName as ToolUseName)
    }
    if (dsmlTag?.[1] === '' && dsmlTag[2] === 'parameter' && toolParamNames.includes(dsmlName as ToolParamName)) {
      toolParamOpenTags.set(dsmlTag[0], dsmlName as ToolParamName)
    }

    // --- State: Parsing a Tool Parameter ---
    if (currentToolUse && currentParamName) {
      const dsmlParamClose = dsmlTag?.[1] === '/' && dsmlTag[2] === 'parameter' ? dsmlTag[0] : ''
      const xmlParamClose = `</${currentParamName}>`
      let closeTag = ''
      if (isDsmlParam) {
        // DeepSeek can close a DSML parameter with an XML closer. Accept it only
        // when the value has no matching XML opener, so literal XML is preserved.
        if (dsmlParamClose) {
          closeTag = dsmlParamClose
        } else if (
          assistantMessage.startsWith(xmlParamClose, currentCharIndex - xmlParamClose.length + 1) &&
          !assistantMessage.slice(currentParamValueStart, currentCharIndex).includes(`<${currentParamName}>`)
        ) {
          closeTag = xmlParamClose
        }
      } else {
        // XML parameters inside DSML or mangled-opener tools also accept DSML closers;
        // XML parameters inside XML tools only accept XML closers.
        closeTag = (isDsmlTool || lenientDsml) && dsmlParamClose ? dsmlParamClose : xmlParamClose
      }
      // Check if the string *ending* at index `i` matches the closing tag
      if (
        closeTag &&
        currentCharIndex >= closeTag.length - 1 &&
        assistantMessage.startsWith(
          closeTag,
          currentCharIndex - closeTag.length + 1 // Start checking from potential start of tag
        )
      ) {
        // Found the closing tag for the parameter
        const value = assistantMessage
          .slice(
            currentParamValueStart, // Start after the opening tag
            currentCharIndex - closeTag.length + 1 // End before the closing tag
          )
          .trim()
        currentToolUse.params[currentParamName] = value
        currentParamName = undefined // Go back to parsing tool content
        // We don't continue loop here, need to check for tool close or other params at index i
      } else {
        continue // Still inside param value, move to next char
      }
    }

    // --- State: Parsing a Tool Use (but not a specific parameter) ---
    if (currentToolUse && !currentParamName) {
      // Ensure we are not inside a parameter already
      // Check if starting a new parameter
      let startedNewParam = false
      // DeepSeek can mix XML and DSML parameters within one call, so both
      // opener flavors are accepted here (outside of parameter values only).
      for (const [tag, paramName] of toolParamOpenTags.entries()) {
        if (currentCharIndex >= tag.length - 1 && assistantMessage.startsWith(tag, currentCharIndex - tag.length + 1)) {
          currentParamName = paramName
          isDsmlParam = tag !== `<${paramName}>`
          currentParamValueStart = currentCharIndex + 1 // Value starts after the tag
          startedNewParam = true
          break
        }
      }
      if (startedNewParam) {
        continue // Handled start of param, move to next char
      }

      // Check if closing the current tool use
      // DSML tools only close on a DSML invoke closer (stray XML closers inside
      // mixed calls are skipped); XML and mangled-opener tools accept both.
      const dsmlInvokeClose = dsmlTag?.[1] === '/' && dsmlTag[2] === 'invoke' ? dsmlTag[0] : ''
      const toolCloseTag = isDsmlTool ? dsmlInvokeClose : dsmlInvokeClose || `</${currentToolUse.name}>`
      if (
        toolCloseTag &&
        currentCharIndex >= toolCloseTag.length - 1 &&
        assistantMessage.startsWith(toolCloseTag, currentCharIndex - toolCloseTag.length + 1)
      ) {
        // End of the tool use found
        // Special handling for content params *before* finalizing the tool
        const toolContentSlice = assistantMessage.slice(
          currentToolUseStart, // From after the tool opening tag
          currentCharIndex - toolCloseTag.length + 1 // To before the tool closing tag
        )

        // Check if content parameter needs special handling (write_to_file/new_rule)
        // This check is important if the closing </content> tag was missed by the parameter parsing logic
        // (e.g., if content is empty or parsing logic prioritizes tool close)
        const contentParamName: ToolParamName = 'content'
        if (
          currentToolUse.name === 'write_to_file' &&
          !(contentParamName in currentToolUse.params) && // Only if not already parsed
          toolContentSlice.includes(`<${contentParamName}>`) // Check if tag exists
        ) {
          const contentStartTag = `<${contentParamName}>`
          const contentEndTag = `</${contentParamName}>`
          const contentStart = toolContentSlice.indexOf(contentStartTag)
          // Use lastIndexOf for robustness against nested tags
          const contentEnd = toolContentSlice.lastIndexOf(contentEndTag)

          if (contentStart !== -1 && contentEnd !== -1 && contentEnd > contentStart) {
            const contentValue = toolContentSlice.slice(contentStart + contentStartTag.length, contentEnd).trim()
            currentToolUse.params[contentParamName] = contentValue
          }
        }

        currentToolUse.partial = false // Mark as complete
        contentBlocks.push(currentToolUse)
        currentToolUse = undefined // Reset state
        currentTextContentStart = currentCharIndex + 1 // Potential text starts after this tag
        continue // Move to next char
      }
      // If not starting a param and not closing the tool, continue accumulating tool content implicitly
      continue
    }

    // --- State: Parsing Text / Looking for Tool Start ---
    if (!currentToolUse) {
      // Check if starting a new tool use
      let startedNewTool = false
      const malformedTool = malformedToolTags.get(i)
      const hybridTool = hybridToolTags.get(i)
      const openingTags = malformedTool
        ? ([[malformedTool.tag, malformedTool.name]] as const)
        : hybridTool
          ? ([[hybridTool[0], hybridTool[1] as ToolUseName]] as const)
          : toolUseOpenTags.entries()
      for (const [tag, toolName] of openingTags) {
        if (currentCharIndex >= tag.length - 1 && assistantMessage.startsWith(tag, currentCharIndex - tag.length + 1)) {
          // End current text block if one was active
          if (currentTextContent) {
            currentTextContent.content = assistantMessage
              .slice(
                currentTextContentStart, // From where text started
                currentCharIndex - tag.length + 1 // To before the tool tag starts
              )
              .trim()
            currentTextContent.partial = false // Ended because tool started
            currentTextContent.content = cleanText(currentTextContent.content)
            if (currentTextContent.content.length > 0) {
              contentBlocks.push(currentTextContent)
            }
            currentTextContent = undefined
          } else {
            // Check for any text between the last block and this tag
            const potentialText = cleanText(
              assistantMessage
                .slice(
                  currentTextContentStart, // From where text *might* have started
                  currentCharIndex - tag.length + 1 // To before the tool tag starts
                )
                .trim()
            )
            if (potentialText.length > 0) {
              contentBlocks.push({
                type: 'text',
                content: potentialText,
                partial: false
              })
            }
          }

          isDsmlTool = !!hybridTool || dsmlTag?.[2] === 'invoke'
          lenientDsml = !!malformedTool

          // Start the new tool use
          currentToolUse = {
            type: 'tool_use',
            name: toolName,
            params: {},
            partial: true // Assume partial until closing tag is found
          }
          currentToolUseStart = currentCharIndex + 1 // Tool content starts after the opening tag
          startedNewTool = true
          break
        }
      }

      if (startedNewTool) {
        continue // Handled start of tool, move to next char
      }

      // If not starting a tool, it must be text content
      if (!currentTextContent) {
        // Start a new text block if we aren't already in one
        currentTextContentStart = currentCharIndex // Text starts at the current character
        // Check if the current char is the start of potential text *immediately* after a tag
        // This needs the previous state - simpler to let slicing handle it later.
        // Resetting start index accurately is key.
        // It should be the index *after* the last processed tag.
        // The logic managing currentTextContentStart after closing tags handles this.

        currentTextContent = {
          type: 'text',
          content: '', // Will be determined by slicing at the end or when a tool starts
          partial: true
        }
      }
      // Continue accumulating text implicitly; content is extracted later.
    }
  } // End of loop

  // --- Finalization after loop ---

  // Finalize any open parameter within an open tool use
  if (currentToolUse && currentParamName) {
    currentToolUse.params[currentParamName] = assistantMessage
      .slice(currentParamValueStart) // From param start to end of string
      .trim()
    // Tool use remains partial
  }

  // Finalize any open tool use (which might contain the finalized partial param)
  if (currentToolUse) {
    // Tool use is partial because the loop finished before its closing tag
    contentBlocks.push(currentToolUse)
  }
  // Finalize any trailing text content
  // Only possible if a tool use wasn't open at the very end
  else if (currentTextContent) {
    currentTextContent.content = assistantMessage
      .slice(currentTextContentStart) // From text start to end of string
      .trim()
    // Text is partial because the loop finished
    currentTextContent.content = cleanText(currentTextContent.content)
    if (currentTextContent.content.length > 0) {
      contentBlocks.push(currentTextContent)
    }
  }

  if (dsmlBridge) {
    for (const block of contentBlocks) {
      if (block.type !== 'tool_use') continue
      for (const key of Object.keys(block.params) as ToolParamName[]) {
        const value = block.params[key]
        if (value !== undefined) block.params[key] = decodeDsmlParam(value, dsmlConversion.paramPrefix).trim()
      }
    }
  }

  // Native tool calls are bridged into XML with base64 parameter values so
  // commands and file contents survive transport unchanged. The caller passes
  // the bridge provenance out of band, so message text is never inspected for
  // a marker and ordinary XML values are left untouched.
  if (options.nativeToolCall) {
    for (const block of contentBlocks) {
      if (block.type !== 'tool_use') continue
      for (const key of Object.keys(block.params) as ToolParamName[]) {
        const value = block.params[key]
        if (value !== undefined) block.params[key] = decodeNativeParam(value)
      }
    }
  }

  return contentBlocks
}

/**
 * True when a text block still has something the agent can act on after
 * removing recognized Chaterm/DSML protocol markup. Ordinary angle-bracket
 * text (comparisons, HTML examples) stays substantive. A turn that only
 * contains markup residue (for example `</execute_command>` or a stream cut in
 * the middle of a tool tag) must not be treated as a final answer. Neither
 * must a turn that only contains a leading reasoning block.
 */
export function hasUsableTextContent(content: string): boolean {
  const stripped = content
    .replace(LEADING_THINK_BLOCK, '')
    .replace(toolMarkupTag(), '')
    .replace(DSML_MARKUP_TAG, '')
    .replace(BARE_DSML_CLOSE_TAG, '')
    .trim()
  if (stripped.length === 0) return false

  const truncated = stripped.match(/^<\/?([a-z_]+)$/i)
  if (truncated && toolUseNames.some((name) => name.startsWith(truncated[1]))) return false

  return true
}

/**
 * True when a parsed turn contains something the agent can act on.
 *
 * A turn that only produced markup residue must be treated as an empty
 * response so the task loop retries instead of silently completing with an
 * empty result.
 */
export function hasUsableAssistantContent(blocks: AssistantMessageContent[]): boolean {
  return blocks.some((block) => block.type === 'tool_use' || (block.type === 'text' && hasUsableTextContent(block.content)))
}
