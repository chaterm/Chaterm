import { describe, expect, it } from 'vitest'
import { createImageSequenceTracker } from '../imageSequenceTracker'

const ESC = '\x1b'
const SIXEL = `${ESC}Pq#0;2;100;0;0#0~~~~${ESC}\\`
const IIP = `${ESC}]1337;File=inline=1:aGVsbG8=\x07`

describe('createImageSequenceTracker', () => {
  it('leaves ordinary output alone', () => {
    const tracker = createImageSequenceTracker()

    expect(tracker.feed('total 8\r\n-rw-r--r-- 1 root root 12 error.log\r\n')).toBe(false)
    expect(tracker.feed(`${ESC}[1;31mfailed${ESC}[0m ${ESC}]0;window title\x07`)).toBe(false)
    expect(tracker.feed('')).toBe(false)
  })

  it('flags a chunk that contains a whole sixel or iTerm image', () => {
    const tracker = createImageSequenceTracker()

    expect(tracker.feed(`before ${SIXEL} after`)).toBe(true)
    expect(tracker.feed('plain again')).toBe(false)
    expect(tracker.feed(IIP)).toBe(true)
    expect(tracker.feed('plain again')).toBe(false)
  })

  it('accepts ST as the terminator of an iTerm image', () => {
    const tracker = createImageSequenceTracker()

    expect(tracker.feed(`${ESC}]1337;File=inline=1:aGVsbG8=`)).toBe(true)
    expect(tracker.feed(`aGVsbG8=${ESC}\\`)).toBe(true)
    expect(tracker.feed('prompt$ ')).toBe(false)
  })

  it('flags every chunk of an image that spans several chunks', () => {
    const tracker = createImageSequenceTracker()

    expect(tracker.feed(`$ img2sixel a.png\r\n${ESC}Pq#0;2;100;0;0`)).toBe(true)
    expect(tracker.feed('#0~~~~error~~~~')).toBe(true)
    expect(tracker.feed('')).toBe(true)
    expect(tracker.feed(`~~~~${ESC}\\prompt$ `)).toBe(true)
    expect(tracker.feed('ls\r\n')).toBe(false)
  })

  it('recognises an introducer split across two chunks', () => {
    const dcs = createImageSequenceTracker()
    expect(dcs.feed(`text${ESC}`)).toBe(false)
    expect(dcs.feed('Pq~~~~')).toBe(true)

    const iip = createImageSequenceTracker()
    expect(iip.feed(`text${ESC}]13`)).toBe(false)
    expect(iip.feed('37;File=inline=1:aGVs')).toBe(true)
  })

  it('recognises a terminator split across two chunks', () => {
    const tracker = createImageSequenceTracker()

    expect(tracker.feed(`${ESC}Pq~~~~${ESC}`)).toBe(true)
    expect(tracker.feed('\\prompt$ ')).toBe(true)
    expect(tracker.feed('ls\r\n')).toBe(false)
  })

  it('does not flag the chunk after a finished image again', () => {
    const tracker = createImageSequenceTracker()

    // The chunk ends right at the terminator of a short sequence.
    expect(tracker.feed(`${ESC}P${ESC}\\`)).toBe(true)
    expect(tracker.feed('next')).toBe(false)
  })

  it('handles two images in one chunk and stays active when the second is open', () => {
    const tracker = createImageSequenceTracker()

    expect(tracker.feed(`${SIXEL}${ESC}]1337;File=inline=1:aGVs`)).toBe(true)
    expect(tracker.feed('bG8=')).toBe(true)
    expect(tracker.feed('\x07')).toBe(true)
    expect(tracker.feed('done')).toBe(false)
  })

  it('gives up on a sequence that is never terminated', () => {
    const tracker = createImageSequenceTracker(10)

    expect(tracker.feed(`${ESC}Pq12345`)).toBe(true)
    // More than the limit has now been protected without a terminator.
    expect(tracker.feed('67890')).toBe(true)
    expect(tracker.feed('ordinary output')).toBe(false)
  })
})
