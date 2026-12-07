import { describe, expect, it } from 'vitest'
import { ASSET_COLOR_TAGS, getAssetColorTagColor, normalizeAssetColorTag } from '../assetColorTag'

describe('assetColorTag', () => {
  it('keeps a known tag id', () => {
    expect(normalizeAssetColorTag('red')).toBe('red')
  })

  it('turns unknown, empty and non-string values into null', () => {
    expect(normalizeAssetColorTag('#ff0000')).toBeNull()
    expect(normalizeAssetColorTag('')).toBeNull()
    expect(normalizeAssetColorTag(undefined)).toBeNull()
    expect(normalizeAssetColorTag({ id: 'red' })).toBeNull()
  })

  it('returns the CSS color of a known tag and an empty string otherwise', () => {
    expect(getAssetColorTagColor('red')).toBe(ASSET_COLOR_TAGS[0].color)
    expect(getAssetColorTagColor('teal')).toBe('')
    expect(getAssetColorTagColor(undefined)).toBe('')
  })
})
