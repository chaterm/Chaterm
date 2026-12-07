import { describe, expect, it } from 'vitest'

import { sanitizeSecret } from '../sanitize-secret'

describe('sanitizeSecret', () => {
  it('removes a byte order mark, zero-width characters and surrounding whitespace', () => {
    expect(sanitizeSecret('\uFEFFsk-ab\u200Bcd\u200D\u2060 \n')).toBe('sk-abcd')
  })

  it('keeps a clean key unchanged', () => {
    expect(sanitizeSecret('sk-abc_DEF-123')).toBe('sk-abc_DEF-123')
  })
})
