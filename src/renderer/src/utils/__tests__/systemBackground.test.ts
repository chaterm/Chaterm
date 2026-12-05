import { describe, expect, it } from 'vitest'
import { getSystemBackgroundIndex, getSystemBackgroundKey, getSystemBackgroundTuning } from '../systemBackground'

describe('systemBackground', () => {
  it('builds the stable storage key', () => {
    expect(getSystemBackgroundKey(3)).toBe('system-bg:3')
  })

  it('reads the index from a storage key', () => {
    expect(getSystemBackgroundIndex('system-bg:4')).toBe(4)
  })

  it('reads the index from a source asset path', () => {
    expect(getSystemBackgroundIndex('assets/backgroup/wall-1.jpg')).toBe(1)
    expect(getSystemBackgroundIndex('http://localhost:5173/src/assets/backgroup/wall-2.jpg?t=1')).toBe(2)
  })

  it('reads the index from a hashed production asset URL', () => {
    expect(getSystemBackgroundIndex('file:///opt/app.asar/out/renderer/assets/wall-3-BpvJNjHE.jpg')).toBe(3)
    expect(getSystemBackgroundIndex('file:///opt/app.asar/out/renderer/assets/wall-5-CmAxP45_.jpg')).toBe(5)
  })

  it('returns null for images that are not built-in backgrounds', () => {
    expect(getSystemBackgroundIndex('')).toBeNull()
    expect(getSystemBackgroundIndex('file:///Users/me/backgrounds/custom_bg.jpg?t=1')).toBeNull()
    expect(getSystemBackgroundIndex('file:///Users/me/firewall-1.jpg')).toBeNull()
    expect(getSystemBackgroundIndex('system-bg:abc')).toBeNull()
    expect(getSystemBackgroundIndex('system-bg:')).toBeNull()
  })

  it('returns per-image tuning for each theme appearance', () => {
    expect(getSystemBackgroundTuning(2, 'dark')).toEqual({ opacity: 0.6, brightness: 0.5 })
    expect(getSystemBackgroundTuning(2, 'light')).toEqual({ opacity: 0.7, brightness: 0.95 })
    expect(getSystemBackgroundTuning(5, 'dark')).toEqual({ opacity: 0.45, brightness: 1 })
  })

  it('falls back to generic tuning for unknown indexes', () => {
    expect(getSystemBackgroundTuning(99, 'dark')).toEqual({ opacity: 0.6, brightness: 0.6 })
    expect(getSystemBackgroundTuning(99, 'light')).toEqual({ opacity: 0.72, brightness: 1 })
  })
})
