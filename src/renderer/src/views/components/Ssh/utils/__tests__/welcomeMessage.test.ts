import { describe, expect, it } from 'vitest'
import { formatWelcomeLine } from '../welcomeMessage'

describe('formatWelcomeLine', () => {
  it('uses the brand blue when the foreground is light (dark theme)', () => {
    expect(formatWelcomeLine('hi', '#f5f5f5')).toBe('\x1b[1;38;2;22;119;255mhi \x1b[m\r\n')
  })

  it('uses a darker blue when the foreground is dark (light theme)', () => {
    expect(formatWelcomeLine('hi', '#141414')).toBe('\x1b[1;38;2;0;62;179mhi \x1b[m\r\n')
  })

  it('accepts short hex foregrounds', () => {
    expect(formatWelcomeLine('hi', '#000')).toBe('\x1b[1;38;2;0;62;179mhi \x1b[m\r\n')
  })

  it('falls back to the brand blue for missing or non-hex foregrounds', () => {
    expect(formatWelcomeLine('hi')).toBe('\x1b[1;38;2;22;119;255mhi \x1b[m\r\n')
    expect(formatWelcomeLine('hi', 'rgb(0, 0, 0)')).toBe('\x1b[1;38;2;22;119;255mhi \x1b[m\r\n')
  })

  it('drops the leading separator when the username is empty', () => {
    expect(formatWelcomeLine(', Welcome to use Chaterm')).toBe('\x1b[1;38;2;22;119;255mWelcome to use Chaterm \x1b[m\r\n')
  })
})
