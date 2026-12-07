import { describe, expect, it } from 'vitest'
import { clampMenuTop } from '../contextMenuPosition'

describe('clampMenuTop', () => {
  it('keeps the top when the menu already fits', () => {
    expect(clampMenuTop(100, 200, 756)).toBe(100)
  })

  it('moves the menu up when it would run past the bottom edge', () => {
    expect(clampMenuTop(300, 496, 756)).toBe(252)
  })

  it('never places the menu above the top margin', () => {
    expect(clampMenuTop(300, 800, 756)).toBe(8)
    expect(clampMenuTop(2, 100, 756)).toBe(8)
  })

  it('honours a custom margin', () => {
    expect(clampMenuTop(300, 496, 756, 0)).toBe(260)
  })
})
