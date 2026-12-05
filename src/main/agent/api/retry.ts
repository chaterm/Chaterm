//  Copyright (c) 2025-present, chaterm.ai  All rights reserved.
//  This source code is licensed under the GPL-3.0
//
// Copyright (c) 2025 cline Authors, All rights reserved.
// Licensed under the Apache License, Version 2.0

interface RetryOptions {
  maxRetries?: number
  baseDelay?: number
  maxDelay?: number
  retryAllErrors?: boolean
}

const DEFAULT_OPTIONS: Required<RetryOptions> = {
  maxRetries: 3,
  baseDelay: 1_000,
  maxDelay: 10_000,
  retryAllErrors: false
}

export function withRetry(options: RetryOptions = {}) {
  const { maxRetries, baseDelay, maxDelay, retryAllErrors } = { ...DEFAULT_OPTIONS, ...options }

  return function (_target: any, _propertyKey: string, descriptor: PropertyDescriptor) {
    const originalMethod = descriptor.value

    descriptor.value = async function* (...args: any[]) {
      for (let attempt = 0; attempt < maxRetries; attempt++) {
        // Once a chunk has reached the caller, asking again would deliver the start of the response twice.
        let didYield = false
        try {
          for await (const chunk of originalMethod.apply(this, args)) {
            didYield = true
            yield chunk
          }
          return
        } catch (error: any) {
          const isRateLimit = error?.status === 429
          const isLastAttempt = attempt === maxRetries - 1

          if (didYield || (!isRateLimit && !retryAllErrors) || isLastAttempt) {
            throw error
          }

          // Get retry delay from header or calculate exponential backoff
          // Check various rate limit headers
          const retryAfter = error.headers?.['retry-after'] || error.headers?.['x-ratelimit-reset'] || error.headers?.['ratelimit-reset']

          let delay: number
          if (retryAfter) {
            // Handle both delta-seconds and Unix timestamp formats
            const retryValue = parseInt(retryAfter, 10)
            if (retryValue > Date.now() / 1000) {
              // Unix timestamp
              delay = retryValue * 1000 - Date.now()
            } else {
              // Delta seconds
              delay = retryValue * 1000
            }
          } else {
            // Use exponential backoff if no header
            delay = Math.min(maxDelay, baseDelay * Math.pow(2, attempt))
          }

          await new Promise((resolve) => setTimeout(resolve, delay))
        }
      }
    }

    return descriptor
  }
}

interface ApiErrorLike {
  status?: number
  statusCode?: number
  code?: string | number
  message?: string
  error?: { code?: string; type?: string }
  cause?: { code?: string }
}

const TRANSIENT_STATUS_CODES = new Set([408, 409, 425, 429, 500, 502, 503, 504, 520, 522, 524, 529])
const TRANSIENT_ERROR_CODES = new Set(['ECONNRESET', 'ECONNABORTED', 'ETIMEDOUT', 'EPIPE', 'EAI_AGAIN', 'UND_ERR_SOCKET', 'UND_ERR_BODY_TIMEOUT'])
const TRANSIENT_MESSAGE =
  /rate.?limit|too many requests|overloaded|server.?busy|temporarily unavailable|service unavailable|bad gateway|gateway time-?out|internal server error|timed? ?out|terminated|socket hang up|premature close|connection (error|reset|closed)|network error|fetch failed|stream (ended|closed)|ECONNRESET/i

/**
 * True for an error that is likely to go away when the same request is sent again:
 * rate limits, upstream outages and dropped connections. Gateways often relay these
 * in the middle of a stream without a status, so the message is checked as well.
 */
export function isTransientApiError(error: unknown): boolean {
  const err = (error ?? {}) as ApiErrorLike
  const status = err.status ?? err.statusCode
  if (typeof status === 'number') {
    return TRANSIENT_STATUS_CODES.has(status)
  }
  const code = err.code ?? err.cause?.code
  if (typeof code === 'string' && TRANSIENT_ERROR_CODES.has(code)) {
    return true
  }
  return TRANSIENT_MESSAGE.test(err.message ?? '')
}

/** True when the provider rejected the credentials (401) or denied them access (403). */
export function isAuthenticationError(error: unknown): boolean {
  const err = (error ?? {}) as ApiErrorLike & { response?: { status?: number } }
  const status = err.status ?? err.statusCode ?? err.response?.status
  return status === 401 || status === 403
}

const CONTEXT_WINDOW_MESSAGE =
  /context.?length|context.?window|maximum context|prompt is too long|input is too long|input length|too many (input )?tokens|exceeds? the (model's )?maximum|reduce the length|token limit|上下文长度/i

/** True when the provider rejected the request because the conversation no longer fits the model's context window. */
export function isContextWindowExceededError(error: unknown): boolean {
  const err = (error ?? {}) as ApiErrorLike
  const status = err.status ?? err.statusCode
  // Auth, quota and rate limit errors can mention tokens without being about the context size.
  if (status === 401 || status === 403 || status === 429) {
    return false
  }
  const code = err.error?.code ?? err.code
  return code === 'context_length_exceeded' || CONTEXT_WINDOW_MESSAGE.test(err.message ?? '')
}
