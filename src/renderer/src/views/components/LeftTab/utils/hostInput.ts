export interface ParsedHostInput {
  host: string
  username?: string
  port?: number
}

// Splits "user@host:port", "host:port", "ssh://user@host:port" or "ssh user@host -p 22" into its fields.
// Returns null for anything else, including a bare host, so that a normal paste goes through untouched.
export const parseHostInput = (text: string): ParsedHostInput | null => {
  let rest = text.trim().replace(/^ssh:\/\//i, '')
  let port: number | undefined

  const command = rest.match(/^ssh\s+(.+)$/i)
  if (command) {
    rest = command[1]
    const flag = rest.match(/(?:^|\s)-p\s*(\d+)(?=\s|$)/)
    if (flag) {
      port = Number(flag[1])
      rest = rest.replace(flag[0], ' ').trim()
    }
  }

  const match = rest.match(/^(?:([^@\s]+)@)?([^@\s:]+)(?::(\d+))?$/)
  if (!match) return null

  const [, username, host, inlinePort] = match
  if (inlinePort) port = Number(inlinePort)
  if (!username && port === undefined) return null
  if (port !== undefined && (port < 1 || port > 65535)) return null

  return { host, username, port }
}
