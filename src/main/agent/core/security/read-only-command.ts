//  Copyright (c) 2025-present, chaterm.ai  All rights reserved.
//  This source code is licensed under the GPL-3.0

/**
 * Conservative check used by unattended (scheduled) tasks: a command passes only when every
 * part of it is a known read-only program used in a read-only way. Anything not recognised is
 * rejected, so false rejections are expected and acceptable; false approvals are not.
 */

type Rule = (args: string[]) => boolean

const always: Rule = () => true
const noArgs: Rule = (args) => args.length === 0
const withoutArgs =
  (...denied: string[]): Rule =>
  (args) =>
    !args.some((arg) => denied.some((item) => arg === item || arg.startsWith(`${item}=`)))
const firstArgIn =
  (...allowed: string[]): Rule =>
  (args) =>
    args.length > 0 && allowed.includes(args[0])
const onlyOptions =
  (...allowed: string[]): Rule =>
  (args) =>
    args.every((arg) => allowed.includes(arg))

// Characters in a short-option cluster (e.g. the "O" in "-sO") that make curl write or send data.
const CURL_WRITE_FLAGS = /[oOTdFXK]/
const curlRule: Rule = (args) =>
  !args.some((arg) => {
    if (arg.startsWith('--')) {
      return /^--(output|remote-name|upload-file|data|form|request|config|json|post|ftp|quote|mail)/.test(arg)
    }
    return arg.startsWith('-') && CURL_WRITE_FLAGS.test(arg)
  })

// awk can run commands and write files from inside its program text.
const awkRule: Rule = (args) => !args.some((arg) => /^-[fiE]/.test(arg) || arg.startsWith('--') || /system\s*\(|getline|[|>@]/.test(arg))

// True when a short-option cluster such as "-no" contains one of the given flag letters.
const hasShortFlag = (args: string[], flags: RegExp): boolean => args.some((arg) => /^-[^-]/.test(arg) && flags.test(arg))

const dockerRule: Rule = (args) => {
  const [first, second] = args
  if (['ps', 'images', 'logs', 'inspect', 'stats', 'top', 'version', 'info', 'port', 'diff', 'history'].includes(first)) return true
  if (['network', 'volume', 'container', 'image', 'compose', 'system'].includes(first)) {
    return ['ls', 'inspect', 'logs', 'ps', 'df'].includes(second)
  }
  return false
}

const kubectlRule: Rule = (args) => {
  const [first, second] = args
  if (['get', 'describe', 'logs', 'top', 'version', 'cluster-info', 'api-resources', 'api-versions', 'explain', 'events'].includes(first)) return true
  return first === 'config' && ['view', 'current-context', 'get-contexts'].includes(second)
}

// Programs with no option that writes a file, changes system state or runs another program.
const ALWAYS_READ_ONLY = [
  // Plain readers and text filters
  'ls cat head tail tac nl grep egrep fgrep zgrep zcat wc cut tr column diff cmp strings jq stat md5sum sha1sum sha256sum',
  'readlink realpath basename dirname echo printf true test [ cd pwd which whereis type nproc getent printenv',
  // System state
  'df du free uptime uname whoami id who w last lastlog ps pgrep top vmstat iostat mpstat lscpu lsblk lsmem lspci lsusb lsof',
  'findmnt blkid',
  // Network state
  'netstat dig nslookup host ping traceroute'
].flatMap((group) => group.split(' '))

const RULES: Record<string, Rule> = {
  ...Object.fromEntries(ALWAYS_READ_ONLY.map((name) => [name, always])),
  env: noArgs,
  // These write a file when given an output option or a second file argument.
  sort: (args) => !hasShortFlag(args, /o/) && !args.some((arg) => arg.startsWith('--output')),
  uniq: (args) => args.filter((arg) => !arg.startsWith('-')).length <= 1,
  file: (args) => !hasShortFlag(args, /C/) && !args.includes('--compile'),
  sar: (args) => !hasShortFlag(args, /o/),
  // ss -K closes sockets.
  ss: (args) => !hasShortFlag(args, /K/) && !args.includes('--kill'),
  find: withoutArgs('-delete', '-exec', '-execdir', '-ok', '-okdir', '-fprint', '-fprint0', '-fprintf', '-fls'),
  awk: awkRule,
  gawk: awkRule,
  curl: curlRule,
  systemctl: firstArgIn(
    'status',
    'is-active',
    'is-enabled',
    'is-failed',
    'list-units',
    'list-unit-files',
    'list-timers',
    'list-dependencies',
    'show',
    'cat'
  ),
  service: (args) => args.length === 2 && args[1] === 'status',
  journalctl: (args) => !args.some((arg) => /^--(vacuum|rotate|flush|relinquish|setup-keys|update-catalog|sync)/.test(arg)),
  dmesg: withoutArgs('-c', '-C', '--clear', '--read-clear', '-n', '--console-level', '-D', '--console-off', '-E', '--console-on'),
  date: (args) => args.every((arg) => arg.startsWith('+') || (arg.startsWith('-') && !/^(-s|--set)/.test(arg))),
  hostname: onlyOptions('-f', '-i', '-I', '-s', '-d', '-A', '--fqdn', '--ip-address', '--all-ip-addresses', '--short', '--domain'),
  ip: withoutArgs('add', 'del', 'delete', 'set', 'flush', 'change', 'replace', 'append', 'up', 'down', 'exec', '-batch', '-b'),
  ifconfig: (args) => args.length <= 1,
  crontab: onlyOptions('-l'),
  nginx: onlyOptions('-t', '-T', '-v', '-V'),
  rpm: (args) => args.length > 0 && /^-q/.test(args[0]),
  dpkg: firstArgIn('-l', '-s', '-L', '-S', '--list', '--status', '--listfiles', '--search', '--get-selections'),
  git: (args) => ['status', 'log', 'diff', 'show', 'rev-parse', 'describe'].includes(args[0]) && !args.some((arg) => arg.startsWith('--output')),
  docker: dockerRule,
  kubectl: kubectlRule
}

// Redirections that cannot modify a file: fd duplication and discarding into /dev/null.
const HARMLESS_REDIRECTIONS = /\d*>&\d+|(&|\d*)>>?\s*\/dev\/null(?=$|[\s|;&])/g

/**
 * Split a command line into words per pipeline segment, honouring quotes.
 * Returns null when the line uses a construct this checker refuses to reason about.
 */
function splitSegments(command: string): string[][] | null {
  const segments: string[][] = [[]]
  let word = ''
  let hasWord = false
  let quote: '"' | "'" | null = null

  const endWord = () => {
    if (hasWord) segments[segments.length - 1].push(word)
    word = ''
    hasWord = false
  }

  for (let i = 0; i < command.length; i++) {
    const char = command[i]
    const next = command[i + 1]

    if (quote === "'") {
      if (char === "'") quote = null
      else word += char
      continue
    }
    // Command substitution is expanded inside double quotes as well as outside.
    if (char === '`' || (char === '$' && next === '(')) return null
    if (quote === '"') {
      if (char === '"') quote = null
      else word += char
      continue
    }

    if (char === '"' || char === "'") {
      quote = char
      hasWord = true
    } else if (char === '\\') {
      return null
    } else if (char === '>' || (char === '<' && (next === '<' || next === '('))) {
      return null
    } else if (char === '<') {
      endWord()
    } else if (char === '|' || char === ';' || char === '\n') {
      endWord()
      if (char === '|' && next === '|') i++
      segments.push([])
    } else if (char === '&') {
      if (next !== '&') return null
      endWord()
      i++
      segments.push([])
    } else if (/\s/.test(char)) {
      endWord()
    } else {
      word += char
      hasWord = true
    }
  }
  if (quote) return null
  endWord()
  return segments
}

function isReadOnlySegment(words: string[]): boolean {
  let index = 0
  if (words[index] === 'sudo') {
    index++
    while (index < words.length && words[index].startsWith('-')) {
      if (words[index] === '-u') index += 2
      else if (['-n', '-E', '-H'].includes(words[index])) index++
      else return false
    }
  }
  const program = words[index]
  if (!program) return false
  const name = program.includes('/') ? program.slice(program.lastIndexOf('/') + 1) : program
  const rule = Object.prototype.hasOwnProperty.call(RULES, name) ? RULES[name] : undefined
  return rule ? rule(words.slice(index + 1)) : false
}

export function isReadOnlyCommand(command: string): boolean {
  const segments = splitSegments(command.replace(HARMLESS_REDIRECTIONS, ' '))
  if (!segments) return false
  // A trailing separator leaves one empty segment at the end; any other empty segment is malformed.
  if (segments.length > 1 && segments[segments.length - 1].length === 0) segments.pop()
  return segments.every(isReadOnlySegment)
}
