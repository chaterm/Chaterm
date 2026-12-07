import { describe, expect, it } from 'vitest'

import { extractMcpImageParts } from '../mcp'

describe('extractMcpImageParts', () => {
  it('returns the images a chat message can show, in order', () => {
    const parts = extractMcpImageParts({
      content: [
        { type: 'text', text: 'screenshot taken' },
        { type: 'image', data: 'AAAA', mimeType: 'image/png' },
        { type: 'image', data: 'BBBB', mimeType: 'image/tiff' },
        { type: 'image', data: '', mimeType: 'image/png' },
        { type: 'image', data: 'CCCC', mimeType: 'image/webp' }
      ]
    })

    expect(parts).toEqual([
      { type: 'image', mediaType: 'image/png', data: 'AAAA' },
      { type: 'image', mediaType: 'image/webp', data: 'CCCC' }
    ])
  })
})
