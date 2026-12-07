// Copyright (c) 2025-present, chaterm.ai  All rights reserved.
// This source code is licensed under the GPL-3.0

/**
 * Native tool-call parameter transport.
 *
 * Providers that support native function calling return tool arguments as a
 * JSON string, but Chaterm's agent loop consumes tool parameters through its
 * XML parser. To bridge the two without escaping problems (commands routinely
 * contain `<`, `>`, `&` and even the tool's own closing tag), native parameter
 * values are base64 encoded with this prefix and decoded by the parser.
 */
export const NATIVE_PARAM_PREFIX = '__chaterm_native_b64__'

export function encodeNativeParam(value: string): string {
  return `${NATIVE_PARAM_PREFIX}${Buffer.from(value, 'utf8').toString('base64')}`
}

export function decodeNativeParam(value: string): string {
  if (!value.startsWith(NATIVE_PARAM_PREFIX)) return value
  try {
    return Buffer.from(value.slice(NATIVE_PARAM_PREFIX.length), 'base64').toString('utf8')
  } catch {
    return value
  }
}

const ENCODED_NATIVE_PARAM = new RegExp(`${NATIVE_PARAM_PREFIX}[A-Za-z0-9+/=]*`, 'g')

/**
 * Turn bridged tool-call XML back into readable text. Used before a turn is
 * stored in the conversation history, so the model reads its earlier calls as
 * plain parameters instead of base64.
 */
export function decodeNativeParamsInText(text: string): string {
  return text.replace(ENCODED_NATIVE_PARAM, decodeNativeParam)
}
