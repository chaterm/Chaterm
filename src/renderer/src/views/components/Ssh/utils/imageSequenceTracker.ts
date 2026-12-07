const ESC = '\x1b'
// Sixel images arrive as a DCS string, iTerm inline images as OSC 1337.
const DCS_START = `${ESC}P`
const IIP_START = `${ESC}]1337;`
const ST = `${ESC}\\`
const BEL = '\x07'
// A stray introducer in binary output (for example `cat` on a binary file) may
// never be terminated. Stop protecting the stream after this much payload so
// output throttling can take over again.
export const MAX_PROTECTED_LENGTH = 32 * 1024 * 1024

type SequenceKind = 'dcs' | 'iip'

const findEnd = (text: string, kind: SequenceKind, from: number): number => {
  const st = text.indexOf(ST, from)
  if (kind === 'dcs') return st === -1 ? -1 : st + ST.length
  const bel = text.indexOf(BEL, from)
  if (bel !== -1 && (st === -1 || bel < st)) return bel + BEL.length
  return st === -1 ? -1 : st + ST.length
}

const findStart = (text: string, from: number): { index: number; kind: SequenceKind } | null => {
  const dcs = text.indexOf(DCS_START, from)
  const iip = text.indexOf(IIP_START, from)
  if (dcs === -1 && iip === -1) return null
  if (iip === -1 || (dcs !== -1 && dcs < iip)) return { index: dcs, kind: 'dcs' }
  return { index: iip, kind: 'iip' }
}

// The end of `text` that could still grow into an introducer once the next
// chunk arrives, for example a lone ESC or "ESC ]13".
const partialIntroducer = (text: string): string => {
  for (let length = Math.min(IIP_START.length - 1, text.length); length > 0; length--) {
    const suffix = text.slice(-length)
    if (IIP_START.startsWith(suffix) || DCS_START.startsWith(suffix)) return suffix
  }
  return ''
}

/**
 * Follows terminal output chunk by chunk and tells whether a chunk carries
 * part of an inline image. Image payloads must reach xterm byte for byte:
 * keyword highlighting would inject colour codes into them and the write queue
 * would drop pieces of them under load.
 */
export const createImageSequenceTracker = (maxProtectedLength = MAX_PROTECTED_LENGTH) => {
  let active: SequenceKind | null = null
  let protectedLength = 0
  let carry = ''

  return {
    /** Returns true when any part of `data` belongs to an image sequence. */
    feed(data: string): boolean {
      if (!data) return active !== null
      const text = carry + data
      let position = 0
      let touched = active !== null

      while (position < text.length) {
        if (active) {
          const end = findEnd(text, active, position)
          if (end === -1) break
          active = null
          protectedLength = 0
          position = end
          continue
        }
        const start = findStart(text, position)
        if (!start) break
        active = start.kind
        touched = true
        position = start.index + 1
      }

      if (active) {
        protectedLength += data.length
        if (protectedLength > maxProtectedLength) {
          active = null
          protectedLength = 0
        }
      }
      // Inside a sequence only a split "ESC \" terminator can straddle chunks.
      carry = active ? (text.endsWith(ESC) ? ESC : '') : partialIntroducer(text)
      return touched
    }
  }
}
