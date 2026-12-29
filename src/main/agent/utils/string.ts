//  Copyright (c) 2025-present, chaterm.ai  All rights reserved.
//  This source code is licensed under the GPL-3.0
//
// Copyright (c) 2025 cline Authors, All rights reserved.
// Licensed under the Apache License, Version 2.0

/**
 * Fixes incorrectly escaped HTML entities in AI model outputs
 * @param text String potentially containing incorrectly escaped HTML entities from AI models
 * @returns String with HTML entities converted back to normal characters
 */
export function fixModelHtmlEscaping(text: string): string {
  const entityMap: Record<string, string> = {
    '&gt;': '>',
    '&lt;': '<',
    '&quot;': '"',
    '&amp;': '&',
    '&apos;': "'"
  }

  return text.replace(/&(gt|lt|quot|amp|apos);/g, (entity) => entityMap[entity] || entity)
}

/**
 * Removes invalid characters (like the replacement character �) from a string
 * @param text String potentially containing invalid characters
 * @returns String with invalid characters removed
 */
export function removeInvalidChars(text: string): string {
  return text.replace(/\uFFFD/g, '')
}

/**
 * Hide credentials embedded in URLs, e.g. the token in `https://user:token@host/repo.git`.
 * A password is always hidden. Without a password, the user part is hidden only when it is
 * long enough to be a token, so `ssh://git@host` stays readable.
 */
export function redactUrlCredentials(text: string): string {
  return text.replace(
    /\b([a-z][a-z0-9+.-]*:\/\/)([^\s/@]+)@/gi,
    (_match, scheme: string, userInfo: string) => scheme + redactUrlUserInfo(userInfo) + '@'
  )
}

/** Also used by streaming output when the scheme was in an earlier chunk. */
export function redactUrlUserInfo(userInfo: string): string {
  const separator = userInfo.indexOf(':')
  if (separator >= 0) return userInfo.slice(0, separator) + ':***'
  return userInfo.length >= 20 ? '***' : userInfo
}
