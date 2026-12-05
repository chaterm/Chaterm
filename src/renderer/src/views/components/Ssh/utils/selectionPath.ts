const MAX_PATH_LENGTH = 4096

const stripQuotes = (value: string): string => {
  const first = value[0]
  if (value.length >= 2 && (first === '"' || first === "'") && value[value.length - 1] === first) {
    return value.slice(1, -1)
  }
  return value
}

/**
 * Decide whether a terminal selection is a POSIX path. Only selections that
 * contain a slash qualify: a bare word such as "README" is as likely to be
 * ordinary output as a file name. "~" paths are left out because expanding them
 * needs the remote home directory.
 */
export const parseSelectedPath = (selection: string): { path: string; isAbsolute: boolean } | null => {
  const candidate = stripQuotes(selection.trim())
  if (!candidate || candidate.length > MAX_PATH_LENGTH) return null
  if (/\s/.test(candidate) || !candidate.includes('/')) return null
  if (candidate.startsWith('~') || candidate.includes('://')) return null
  if (/^\/+$/.test(candidate)) return null
  return { path: candidate, isAbsolute: candidate.startsWith('/') }
}

/** Join a path onto a working directory and collapse "." and ".." segments. */
export const resolveRemotePath = (path: string, cwd: string | null): string | null => {
  const isAbsolute = path.startsWith('/')
  if (!isAbsolute && !cwd?.startsWith('/')) return null

  const segments: string[] = []
  for (const segment of `${isAbsolute ? '' : cwd}/${path}`.split('/')) {
    if (!segment || segment === '.') continue
    if (segment === '..') {
      segments.pop()
    } else {
      segments.push(segment)
    }
  }
  return '/' + segments.join('/')
}

export const getPathBaseName = (path: string): string => path.split('/').filter(Boolean).pop() ?? ''
