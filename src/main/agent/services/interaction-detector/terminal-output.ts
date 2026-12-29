import { redactUrlUserInfo } from '@utils/string'

/**
 * An authority may span reads, including a timeout before the '@' arrives.
 * Only release it once we know whether it contains user info. Bound the
 * lookahead independently of the detector's (possibly much smaller) buffers.
 */
export class UrlCredentialRedactor {
  private tail = ''
  private authority: string | undefined
  private overflow = false

  filter(chunk: string): string {
    let result = ''
    while (chunk) {
      if (this.authority === undefined) {
        const text = this.tail + chunk
        const start = text.indexOf('://')
        if (start < 0) {
          this.tail = text.slice(-2)
          return result + chunk
        }
        result += chunk.slice(0, start + 3 - this.tail.length)
        chunk = text.slice(start + 3)
        this.tail = ''
        this.authority = ''
      }

      const end = chunk.search(/[\s/@?#]/)
      const part = end < 0 ? chunk : chunk.slice(0, end)
      if (this.authority.length + part.length > 2048) this.overflow = true
      if (!this.overflow) this.authority += part
      if (end < 0) break

      const delimiter = chunk[end]
      const authority = this.overflow ? '***' : this.authority
      result += (delimiter === '@' ? redactUrlUserInfo(authority) : authority) + delimiter
      this.authority = undefined
      this.overflow = false
      chunk = chunk.slice(end + 1)
    }
    return result
  }

  finish(): string {
    const rest = this.overflow ? '***' : (this.authority ?? '')
    this.authority = undefined
    this.overflow = false
    this.tail = ''
    return rest
  }
}

/** One instance per command, upstream of all output collectors and event listeners. */
export class TerminalOutputRedactor {
  private readonly secrets = new Set<string>()
  private pending = ''
  private readonly urls = new UrlCredentialRedactor()

  // Register before writing, including on retries. A program may echo the same input more than once.
  protect(input: string): void {
    for (const value of input.split(/[\r\n]/)) {
      if (value) this.secrets.add(value)
    }
  }

  filter(chunk: string): string {
    if (!this.secrets.size) return this.urls.filter(chunk)

    const text = this.pending + chunk
    this.pending = ''
    let result = ''
    let offset = 0
    while (offset < text.length) {
      // Find the earliest complete match or a prefix still awaiting the next read.
      let start = text.length
      let length = 0
      for (const secret of this.secrets) {
        let pos = text.indexOf(secret[0], offset)
        while (pos >= 0 && pos <= start) {
          if (text.startsWith(secret, pos) || (pos + secret.length > text.length && secret.startsWith(text.slice(pos)))) {
            if (pos < start || secret.length > length) {
              start = pos
              length = secret.length
            }
            break
          }
          pos = text.indexOf(secret[0], pos + 1)
        }
      }
      result += text.slice(offset, start)
      if (!length) break
      if (start + length > text.length) {
        this.pending = text.slice(start)
        break
      }
      result += '***'
      offset = start + length
    }
    return this.urls.filter(result)
  }

  finish(): string {
    // A process can be killed in the middle of an echo. Never flush that prefix verbatim.
    const rest = this.urls.finish() + (this.pending ? '***' : '')
    this.pending = ''
    this.secrets.clear()
    return rest
  }
}
