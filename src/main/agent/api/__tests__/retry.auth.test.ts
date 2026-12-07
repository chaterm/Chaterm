import { describe, expect, it } from 'vitest'

import { isAuthenticationError } from '../retry'

describe('isAuthenticationError', () => {
  it('is true for 401 and 403 wherever the status is reported', () => {
    expect(isAuthenticationError({ status: 401 })).toBe(true)
    expect(isAuthenticationError({ statusCode: 403 })).toBe(true)
    expect(isAuthenticationError({ response: { status: 401 } })).toBe(true)
  })

  it('is false for other errors', () => {
    expect(isAuthenticationError({ status: 429 })).toBe(false)
    expect(isAuthenticationError(new Error('Unauthorized'))).toBe(false)
    expect(isAuthenticationError(undefined)).toBe(false)
  })
})
