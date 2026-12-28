//  Copyright (c) 2025-present, chaterm.ai  All rights reserved.
//  This source code is licensed under the GPL-3.0

import { isIP } from 'node:net'

/**
 * Conservative check used by unattended (scheduled) tasks: a command passes only when every
 * part of it is a known read-only program used in a read-only way. Anything not recognised is
 * rejected, so false rejections are expected and acceptable; false approvals are not.
 */

type Rule = (args: string[], words?: Word[]) => boolean

const noArgs: Rule = (args) => args.length === 0

// Match complete argument lists, including the empty list only when explicitly specified.
function exact(...forms: string[]): Rule {
  const patterns = forms.map((form) => (form ? form.split(' ') : []))
  return (args) => patterns.some((pattern) => pattern.length === args.length && pattern.every((word, index) => word === args[index]))
}

const isOperand = (word: string) => !word.startsWith('-')

// Options must precede operands. Unknown options never become filenames or extra arguments.
function query(option: RegExp, maxOperands = 0, minOperands = 0): Rule {
  return (args) => {
    const firstOperand = args.findIndex(isOperand)
    const optionCount = firstOperand === -1 ? args.length : firstOperand
    const operands = args.slice(optionCount)
    if (operands.length < minOperands || operands.length > maxOperands) return false
    return args.slice(0, optionCount).every((arg) => option.test(arg)) && operands.every(isOperand)
  }
}

const lineCount = (value: string) => /^[1-9][0-9]{0,5}$/.test(value)
const processId = (value: string) => /^[1-9][0-9]{0,9}$/.test(value) && Number(value) <= 2147483647
const userId = (value: string) => /^(?:0|[1-9][0-9]{0,9})$/.test(value) && Number(value) < 4294967295

const singleOperand: Rule = (args) => args.length === 1 && isOperand(args[0])
const maxMetadataPaths = 16
const serviceName = /^[a-zA-Z0-9_][a-zA-Z0-9_.@-]*$/

const fileTest: Rule = (args) => args.length === 2 && ['-d', '-f', '-e'].includes(args[0]) && isOperand(args[1])
const ipQuery = exact('addr show', 'address show', 'link show', 'route show', 'a')
const validDepth = (value: string) => /^[0-9]{1,3}$/.test(value)

// Only explicit print addresses are permitted. A quoted semicolon separates print actions.
function printLines([flag, script, ...files]: string[]): boolean {
  if (flag !== '-n' || !script || files.length > 1 || !files.every(isOperand)) return false
  return script.split(';').every((action) => /^(?:[1-9][0-9]{0,8}(?:,(?:[1-9][0-9]{0,8}|\$))?|\$)p$/.test(action.trim()))
}

// One bounded sample followed by a count. The label is literal text, never an expression.
const sampleAndCount = /^NR *<= *[1-9][0-9]{0,5} *\{ *print *\} *END *\{ *print +(?:"[a-zA-Z0-9_ :=.-]{1,64}" *, *)?NR *\}$/

function awkCondition(source: string): boolean {
  let index = 0
  const skip = () => {
    while (source[index] === ' ') index++
  }
  function term(depth: number): boolean {
    if (depth > 8) return false
    skip()
    if (source[index] === '(') {
      index++
      if (!group(depth + 1)) return false
      skip()
      if (source[index] !== ')') return false
      index++
      return true
    }
    const match = /^\$[1-9][0-9]{0,2} *(?:==|!=|<=?|>=?) *-?[0-9]{1,10}/.exec(source.slice(index))
    if (!match) return false
    index += match[0].length
    return true
  }
  function group(depth: number): boolean {
    if (!term(depth)) return false
    for (;;) {
      skip()
      if (source.startsWith('&&', index) || source.startsWith('||', index)) {
        index += 2
        if (!term(depth)) return false
      } else {
        return true
      }
    }
  }
  if (!group(0)) return false
  skip()
  return index === source.length
}

function awkPrintItems(value: string): string[] | null {
  const items: string[] = []
  let current = ''
  let quoted = false
  for (const char of value) {
    if (char === '"') quoted = !quoted
    if (char === ',' && !quoted) {
      items.push(current.trim())
      current = ''
      continue
    }
    current += char
  }
  if (quoted) return null
  items.push(current.trim())
  if (items.length > 16) return null
  return items.every((item) => /^\$[1-9][0-9]{0,2}$/.test(item) || /^"[^"]*"$/.test(item)) ? items : null
}

function fieldQuery(args: string[]): boolean {
  if (args.length === 1 && sampleAndCount.test(args[0])) return true
  let index = 0
  if (args[0] === '-F' && [':', ','].includes(args[1])) index = 2
  else if (args[0] === '-F:' || args[0] === '-F,') index = 1
  // The optional predicate compares numbered fields with numeric literals; output is fields or labels.
  const program = args[index] ?? ''
  const output = /\{\s*print +(.+?)\s*\}$/.exec(program)
  if (!output) return false
  const condition = program.slice(0, output.index)
  if (condition.trim() && !awkCondition(condition)) return false
  if (!awkPrintItems(output[1])) return false
  const inputs = args.slice(index + 1)
  return inputs.length === 0 || (singleOperand(inputs) && /^[a-zA-Z0-9_./-]+$/.test(inputs[0]))
}

type OptionRule = {
  names: string[]
  accepts?: (value: string) => boolean
  repeatable?: boolean
  attached?: boolean
  equalsOnly?: boolean
  optionalInline?: boolean
}

// Aliases share a key, so duplicate checks apply across short and long spellings.
function parseOptions(args: string[], rules: OptionRule[]) {
  const options = new Map<string, string[]>()
  const operands: string[] = []
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (isOperand(arg)) {
      operands.push(arg)
      continue
    }
    const equals = arg.startsWith('--') ? arg.indexOf('=') : -1
    const key = equals < 0 ? arg : arg.slice(0, equals)
    const shortWithValue = !arg.startsWith('--') && arg.length > 2
    const rule = rules.find(({ names, attached }) => names.includes(key) || (attached && shortWithValue && names.includes(arg.slice(0, 2))))
    if (!rule) return null
    const canonical = rule.names[0]
    const values = options.get(canonical)
    if (values && !rule.repeatable) return null
    if (!rule.accepts || (rule.optionalInline && equals < 0)) {
      if (equals >= 0) return null
      options.set(canonical, [])
      continue
    }
    if (rule.equalsOnly && equals < 0) return null
    let value: string
    if (equals >= 0) value = arg.slice(equals + 1)
    else if (rule.attached && shortWithValue) value = arg.slice(2)
    else value = args[++i]
    if (!value || !rule.accepts(value)) return null
    if (values) values.push(value)
    else options.set(canonical, [value])
  }
  return { options, operands }
}

// Opt in per program. A value-taking short option consumes the rest of its cluster.
function parseGroupedOptions(args: string[], rules: OptionRule[]) {
  const expanded: string[] = []
  for (const arg of args) {
    if (!/^-[^-]./.test(arg)) {
      expanded.push(arg)
      continue
    }
    for (let index = 1; index < arg.length; index++) {
      const flag = '-' + arg[index]
      const rule = rules.find((item) => item.names.includes(flag))
      if (!rule) return null
      if (rule.accepts) {
        expanded.push(flag + arg.slice(index + 1))
        break
      }
      expanded.push(flag)
    }
  }
  return parseOptions(expanded, rules)
}

// Programs verified to have no option that writes a file or runs another program.
// Any other option spelling is accepted; tokens, redirects and expansions stay restricted by the parser.
const writesOrRunsOption = /^--(?:output|write|exec|execute|command|shell|script|config|rcfile|output-file|out-file|log-file)(?:=|$)/
const makePureQuery =
  (allowOutput: boolean): Rule =>
  (args) =>
    args.length <= 64 &&
    args.filter(isOperand).length <= maxMetadataPaths &&
    args.every(
      (arg) =>
        isOperand(arg) ||
        (/^(?:-[A-Za-z0-9]|--[a-z])/.test(arg) && ((allowOutput && arg.split('=')[0] === '--output') || !writesOrRunsOption.test(arg)))
    )
const pureQuery = makePureQuery(false)
const pureQueryWithOutput = makePureQuery(true)

const unitName = (value: string) => serviceName.test(value)
// Accepts relative expressions and plain ISO-like dates for journal time windows.
const relativeTime = (value: string) =>
  /^(?:now|today|yesterday|[1-9][0-9]{0,3} (?:second|minute|hour|day)s? ago|[0-9]{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12][0-9]|3[01])(?: (?:[01][0-9]|2[0-3]):[0-5][0-9](?::[0-5][0-9])?)?)$/.test(
    value
  )
const priority = (value: string) => {
  const levels = value.split('..')
  return levels.length <= 2 && levels.every((level) => /^(?:[0-7]|emerg|alert|crit|err|warning|notice|info|debug)$/.test(level))
}
const noPager = { names: ['--no-pager'] }
const limitLines = { names: ['-n', '--lines'], accepts: lineCount, attached: true }
const since = { names: ['-S', '--since'], accepts: relativeTime }
const until = { names: ['-U', '--until'], accepts: relativeTime }
const logOutput = {
  names: ['-o', '--output'],
  accepts: (value: string) => ['short', 'short-iso', 'short-precise', 'short-iso-precise', 'short-full', 'cat', 'json'].includes(value)
}

function lines(args: string[]): boolean {
  // Keep the historical -20 shorthand local to head and tail.
  const normalized = /^-[0-9]+$/.test(args[0]) ? ['-n', args[0].slice(1), ...args.slice(1)] : args
  const parsed = parseOptions(normalized, [limitLines])
  return !!parsed && parsed.operands.length <= 1
}

function networkQuery(args: string[]): boolean {
  const parsed = parseOptions(args, [{ names: ['-4', '-6'] }, { names: ['-br', '-brief'] }])
  if (!parsed) return false
  const { operands } = parsed
  if (ipQuery(operands)) return true
  return operands.length === 3 && operands[0] === 'route' && operands[1] === 'get' && isIP(operands[2]) !== 0
}

// Journal matches are positional arguments after journalctl, never shell assignments.
function journalMatch(operand: string): boolean {
  const separator = operand.indexOf('=')
  if (separator < 1) return false
  const value = operand.slice(separator + 1)
  switch (operand.slice(0, separator)) {
    case '_COMM':
    case 'SYSLOG_IDENTIFIER':
      return serviceName.test(value)
    case '_SYSTEMD_UNIT':
      return serviceName.test(value) && /\.[a-z]+$/.test(value)
    case '_PID':
      return processId(value)
    case '_UID':
      return userId(value)
    case 'PRIORITY':
      return /^[0-7]$/.test(value)
    case '_HOSTNAME':
      return value.length <= 253 && value.split('.').every((label) => /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/.test(label))
    case '_TRANSPORT':
      return ['audit', 'driver', 'journal', 'kernel', 'stdout', 'syslog'].includes(value)
    default:
      return false
  }
}

function journalQuery(args: string[]): boolean {
  const parsed = parseOptions(args, [
    noPager,
    limitLines,
    since,
    until,
    logOutput,
    { names: ['-u', '--unit'], accepts: unitName, repeatable: true },
    { names: ['-t', '--identifier'], accepts: unitName, repeatable: true },
    { names: ['--no-hostname'] },
    { names: ['-p', '--priority'], accepts: priority },
    { names: ['-k', '--dmesg'] },
    { names: ['-b', '--boot'] },
    { names: ['--list-boots'] },
    { names: ['-g', '--grep'], accepts: isOperand },
    { names: ['--case-sensitive'], accepts: (value) => value === 'yes' || value === 'no', equalsOnly: true },
    { names: ['-q', '--quiet'] }
  ])
  if (!parsed || !parsed.operands.every(journalMatch)) return false
  const { options } = parsed
  if (!options.has('--no-pager')) return false
  return parsed.operands.length > 0 || ['-n', '-u', '-t', '-S', '-p', '-k', '-b', '--list-boots'].some((key) => options.has(key))
}

function crashList(args: string[]): boolean {
  const parsed = parseOptions(args, [noPager, since, until, { names: ['--no-legend'] }, { names: ['--reverse', '-r'] }])
  if (!parsed || parsed.operands.length !== 1 || parsed.operands[0] !== 'list') return false
  return parsed.options.has('--no-pager') && parsed.options.has(since.names[0])
}

function systemQuery(args: string[]): boolean {
  const parsed = parseOptions(args, [
    noPager,
    limitLines,
    logOutput,
    { names: ['--plain'] },
    { names: ['--no-legend'] },
    { names: ['--failed'] },
    { names: ['--all', '-a'] },
    { names: ['--full', '-l'] },
    { names: ['--quiet', '-q'] },
    { names: ['--type', '-t'], accepts: (value) => /^(service|socket|target|timer|mount|path|slice|scope|device|swap|automount)$/.test(value) },
    { names: ['--state'], accepts: (value) => /^[a-z-]+(?:,[a-z-]+)*$/.test(value) }
  ])
  if (!parsed) return false
  const { options, operands } = parsed
  const [verb, ...units] = operands
  // Only status reads journal lines. Other systemctl verbs cannot inherit these options.
  if (verb !== 'status' && (options.has(limitLines.names[0]) || options.has(logOutput.names[0]))) return false
  if (verb === 'list-units' || verb === 'list-unit-files' || (!verb && options.has('--failed'))) {
    if (!units.every(unitName)) return false
    const states = options.get('--state')?.[0].split(',') ?? []
    if (verb === 'list-unit-files') {
      if (!options.has('--no-pager') || options.has('--failed')) return false
      return states.every((state) => /^(enabled|masked|linked)(-runtime)?$|^(disabled|static|indirect|generated|alias)$/.test(state))
    }
    return states.every((state) => /^(failed|active|inactive|activating|deactivating|running|exited|loaded|dead)$/.test(state))
  }
  if (['--failed', '--type', '--state', '--plain', '--no-legend', '--all'].some((key) => options.has(key))) return false
  if (verb === 'is-system-running') return units.length === 0
  return ['status', 'is-active', 'is-enabled', 'is-failed'].includes(verb) && units.length > 0 && units.every(unitName)
}

const statFormat = (value: string) => value.length <= 64 && /^(?:[^%]|%(?:[nYysFUGugahxXwW]))*$/.test(value)

function statQuery(args: string[]): boolean {
  const parsed = parseOptions(args, [{ names: ['-c', '--format'], accepts: statFormat }])
  return !!parsed && parsed.operands.length > 0 && parsed.operands.length <= maxMetadataPaths
}

function loginQuery(args: string[]): boolean {
  const parsed = parseOptions(args, [
    { names: ['-n', '--limit'], accepts: lineCount },
    { names: ['-s', '--since'], accepts: relativeTime },
    { names: ['-i', '--ip'] },
    { names: ['-w', '--fullnames'] },
    { names: ['-a'] }
  ])
  return !!parsed && !parsed.operands.length
}

function lastLoginQuery(args: string[]): boolean {
  const parsed = parseOptions(args, [
    { names: ['-u', '--user'], accepts: (value) => userId(value) || /^[a-zA-Z_][a-zA-Z0-9_.-]*$/.test(value) },
    { names: ['-t', '--time'], accepts: lineCount },
    { names: ['-b', '--before'], accepts: lineCount }
  ])
  return !!parsed && !parsed.operands.length
}

const dateFormat = (value: string) => value.length <= 64 && /^\+(?:[^%]|%(?:[YmdHMSFTszZ]))*$/.test(value)

function dateQuery(args: string[]): boolean {
  let zone = false
  let format = false
  for (const arg of args) {
    if (arg === '-u' && !zone) {
      zone = true
      continue
    }
    if (arg.startsWith('+') && !format && dateFormat(arg)) {
      format = true
      continue
    }
    return false
  }
  return true
}

function readlinkQuery(args: string[]): boolean {
  if (args.length === 1 && isOperand(args[0])) return true
  return args.length === 2 && ['-f', '-e', '-m'].includes(args[0]) && isOperand(args[1])
}

function grepQuery(args: string[]): boolean {
  const parsed = parseGroupedOptions(args, [
    ...['-h', '-H', '-i', '-c', '-n', '-v', '-F', '-E', '-w', '-o', '-x'].map((name) => ({ names: [name] })),
    { names: ['-e', '--regexp'], accepts: (value) => value.length > 0 && isOperand(value), repeatable: true }
  ])
  if (!parsed) return false
  const { options, operands } = parsed
  if (!options.has('-e') && operands.length === 0) return false
  return (options.has('-e') ? operands : operands.slice(1)).length <= 16
}

function failedLoginQuery(args: string[]): boolean {
  const parsed = parseOptions(args, [
    { names: ['-n', '--limit'], accepts: lineCount },
    { names: ['-s', '--since'], accepts: (value) => /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(?::\d{2})?$/.test(value) },
    { names: ['-i', '--ip'] },
    { names: ['--time-format'], accepts: (value) => ['notime', 'short', 'full', 'iso'].includes(value) }
  ])
  return !!parsed && !parsed.operands.length && (parsed.options.has('-n') || parsed.options.has('-s'))
}

function kernelLogQuery(args: string[]): boolean {
  const parsed = parseOptions(args, [
    { names: ['-T', '--ctime'] },
    {
      names: ['-l', '--level'],
      accepts: (value) => value.split(',').every((level) => /^(emerg|alert|crit|err|warn|notice|info|debug)$/.test(level))
    }
  ])
  return !!parsed && parsed.operands.length === 0
}

// Docker's format language is executable template syntax. Accept field lookups and separators only.
const containerColumns = new Set([
  'ID',
  'Names',
  'Image',
  'Status',
  'State',
  'Ports',
  'RunningFor',
  'CreatedAt',
  'Size',
  'Networks',
  'Mounts',
  'Command'
])
const imageColumns = new Set(['ID', 'Repository', 'Tag', 'Digest', 'CreatedSince', 'CreatedAt', 'Size'])
const statsColumns = new Set(['ID', 'Name', 'Container', 'CPUPerc', 'MemUsage', 'MemPerc', 'NetIO', 'BlockIO', 'PIDs'])

function dockerFormat(value: string, columns: Set<string>): boolean {
  const fields = value.replace(/^table +/, '').split(/(?: |\\t)+/)
  return (
    fields.length <= columns.size &&
    fields.every((field) => {
      const match = /^\{\{\.([a-zA-Z]+)\}\}$/.exec(field)
      return !!match && columns.has(match[1])
    })
  )
}

const containerName = (value: string) => /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(value)
const logDuration = (value: string) => /^[1-9][0-9]{0,5}[smh]$/.test(value)
const logTail = { names: ['--tail'], accepts: lineCount }

function dockerQuery([first, ...args]: string[]): boolean {
  let verb = first
  if (first === 'container') {
    const action = args.shift()
    if (!action || !['ls', 'ps', 'list', 'stats', 'logs'].includes(action)) return false
    verb = action === 'ls' || action === 'list' ? 'ps' : action
  } else if (first === 'image') {
    if (args.shift() !== 'ls') return false
    verb = 'images'
  }
  if (verb === 'version' || verb === 'info') return !args.length
  if (verb === 'network' || verb === 'volume') return exact('ls')(args)
  if (verb === 'system') return exact('df')(args)
  if (verb === 'logs') {
    const parsed = parseOptions(args, [logTail, { names: ['--since'], accepts: logDuration }, { names: ['--timestamps', '-t'] }])
    return (
      !!parsed && parsed.operands.length === 1 && containerName(parsed.operands[0]) && (parsed.options.has('--tail') || parsed.options.has('--since'))
    )
  }
  if (!['ps', 'images', 'stats'].includes(verb)) return false
  const columns = verb === 'ps' ? containerColumns : verb === 'images' ? imageColumns : statsColumns
  const rules: OptionRule[] = [
    { names: ['-a', '--all'] },
    { names: ['--no-trunc'] },
    { names: ['--format'], accepts: (value) => dockerFormat(value, columns) }
  ]
  if (verb === 'stats') rules.push({ names: ['--no-stream'] })
  else rules.push({ names: ['-q', '--quiet'] })
  if (verb === 'ps') {
    rules.push(
      { names: ['-s', '--size'] },
      { names: ['-n', '--last'], accepts: lineCount },
      {
        names: ['-f', '--filter'],
        accepts: (value) => /^(?:name|id|status|health|ancestor)=[a-zA-Z0-9_./:-]+$/.test(value),
        repeatable: true
      }
    )
  }
  const parsed = parseOptions(args, rules)
  if (!parsed) return false
  const { options, operands } = parsed
  if (verb === 'stats') return options.has('--no-stream') && operands.every(containerName)
  return !operands.length
}

const resourceName = (value: string) => /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(value)
const kubeResources = new Set([
  'pod',
  'pods',
  'po',
  'node',
  'nodes',
  'no',
  'namespace',
  'namespaces',
  'ns',
  'service',
  'services',
  'svc',
  'deployment',
  'deployments',
  'deploy',
  'replicaset',
  'replicasets',
  'rs',
  'statefulset',
  'statefulsets',
  'sts',
  'daemonset',
  'daemonsets',
  'ds',
  'job',
  'jobs',
  'cronjob',
  'cronjobs',
  'ingress',
  'ingresses',
  'ing',
  'event',
  'events',
  'ev',
  'endpoint',
  'endpoints',
  'ep',
  'pv',
  'pvc',
  'hpa',
  'all'
])

function resourceQuery(operands: string[]): boolean {
  if (!operands.length) return false
  const [resource, name, extra] = operands[0].split('/')
  if (extra !== undefined) return false
  if (name !== undefined) return operands.length === 1 && kubeResources.has(resource) && resourceName(name)
  return resource.split(',').every((kind) => kubeResources.has(kind)) && operands.slice(1).every(resourceName)
}

function kubectlQuery(input: string[]): boolean {
  // Move a leading namespace option into the same validated option list as trailing flags.
  let index = 0
  if (input[0] === '-n' || input[0] === '--namespace') index = 2
  else if (input[0]?.startsWith('--namespace=')) index = 1
  const verb = input[index]
  const args = [...input.slice(0, index), ...input.slice(index + 1)]
  if (verb === 'config') return exact('current-context')(args)
  if (verb === 'version') return exact('', '--client')(args)
  if (verb === 'cluster-info' || verb === 'api-versions' || verb === 'api-resources') return !args.length
  if (!['get', 'describe', 'logs', 'top', 'events'].includes(verb)) return false
  const rules: OptionRule[] = [{ names: ['-n', '--namespace'], accepts: resourceName }]
  if (verb !== 'events') {
    rules.push({ names: ['-l', '--selector'], accepts: (value) => value.split(',').every((pair) => /^[a-zA-Z0-9_./-]+=[a-zA-Z0-9_.-]+$/.test(pair)) })
  }
  if (verb !== 'logs') rules.push({ names: ['-A', '--all-namespaces'] })
  if (verb === 'get' || verb === 'top' || verb === 'events') rules.push({ names: ['--no-headers'] })
  if (verb === 'get') {
    rules.push({ names: ['-o', '--output'], accepts: (value) => ['wide', 'name', 'json', 'yaml'].includes(value) })
  }
  if (verb === 'logs') {
    rules.push(
      logTail,
      { names: ['--since'], accepts: logDuration },
      { names: ['-c', '--container'], accepts: resourceName },
      { names: ['--timestamps'] },
      { names: ['-p', '--previous'] },
      { names: ['--all-containers'] }
    )
  }
  if (verb === 'top') rules.push({ names: ['--containers'] }, { names: ['--sort-by'], accepts: (value) => value === 'cpu' || value === 'memory' })
  const parsed = parseOptions(args, rules)
  if (!parsed) return false
  const { operands, options } = parsed
  if (options.has('-n') && options.has('-A')) return false
  if (options.has('-l') && (operands.length > 1 || operands[0]?.includes('/'))) return false
  if (verb === 'events') return !operands.length
  if (verb === 'logs') {
    if (options.has('-c') && options.has('--all-containers')) return false
    if (options.has('-l')) return !operands.length && (options.has('--tail') || options.has('--since'))
    if (operands.length !== 1) return false
    return resourceName(operands[0]) || (operands[0].includes('/') && resourceQuery(operands))
  }
  if (verb === 'top') {
    if (!operands.length || operands.length > 2 || !operands.slice(1).every(resourceName)) return false
    if (['node', 'nodes', 'no'].includes(operands[0])) return !options.has('-A') && !options.has('-n') && !options.has('--containers')
    return ['pod', 'pods', 'po'].includes(operands[0])
  }
  return resourceQuery(operands)
}

function certificatePath(path: string): boolean {
  if (!/^\/etc\/(?:ssl|pki|letsencrypt)\//.test(path) || !/\.(pem|crt|cer)$/.test(path)) return false
  return path
    .slice(1)
    .split('/')
    .every((part) => /^[a-zA-Z0-9_][a-zA-Z0-9_.@-]*$/.test(part) && part !== 'private')
}

function certificateQuery([verb, ...args]: string[]): boolean {
  if (verb !== 'x509') return false
  const parsed = parseOptions(args, [
    { names: ['-in'], accepts: certificatePath },
    { names: ['-noout'] },
    { names: ['-subject'] },
    { names: ['-issuer'] },
    { names: ['-dates'] },
    { names: ['-enddate'] },
    { names: ['-startdate'] },
    { names: ['-ext'], accepts: (value) => value === 'subjectAltName' }
  ])
  if (!parsed || parsed.operands.length) return false
  const { options } = parsed
  return options.has('-in') && options.has('-noout') && options.size > 2
}

function findQuery([directory, ...filters]: string[]): boolean {
  if (!directory || !isOperand(directory) || !filters.length) return false
  const seen = new Set<string>()
  for (let i = 0; i < filters.length; i++) {
    const flag = filters[i]
    if (seen.has(flag)) return false
    seen.add(flag)
    if (flag === '-xdev') continue
    const value = filters[++i]
    if (!value) return false
    if (flag === '-type' && (value === 'f' || value === 'd')) continue
    if (flag === '-size' && /^[+-]?[0-9]{1,12}[bcwkMG]?$/.test(value)) continue
    if ((flag === '-maxdepth' || flag === '-mindepth') && validDepth(value)) continue
    // Emit byte size and full path without launching an external helper.
    if (flag === '-printf') return i === filters.length - 1 && value === '%s %p\\n'
    if (flag === '-name' && /^[a-zA-Z0-9_.*?-]+$/.test(value)) continue
    if (flag === '-mtime' && /^[+-]?[0-9]{1,4}$/.test(value)) continue
    return false
  }
  return true
}

// Keep only static queries with a reviewed argument grammar. Programs that interpret code,
// invoke external helpers or require a configurable execution context are opt-in per form.
const RULES: Readonly<Record<string, Rule>> = Object.freeze({
  pwd: noArgs,
  whoami: pureQuery,
  who: pureQuery,
  w: pureQuery,
  id: pureQuery,
  uptime: pureQuery,
  uname: pureQuery,
  hostname: exact('', '-f', '-i', '-I', '-s', '-d', '-A'),
  date: dateQuery,
  nproc: noArgs,
  true: noArgs,
  env: noArgs,
  printenv: (args) => args.length === 0 || (args.length === 1 && /^[A-Za-z_][A-Za-z0-9_]*$/.test(args[0])),
  lscpu: pureQuery,
  lsmem: pureQuery,
  vmstat: pureQuery,
  iostat: pureQuery,
  mpstat: pureQuery,
  lsblk: pureQueryWithOutput,
  lsusb: pureQuery,
  lspci: pureQuery,
  free: pureQuery,
  df: pureQueryWithOutput,
  du: pureQuery,
  ps: pureQuery,
  ls: pureQuery,
  pgrep: pureQuery,
  stat: statQuery,
  test: fileTest,
  '[': (args) => args.at(-1) === ']' && fileTest(args.slice(0, -1)),
  find: findQuery,
  // Quoting preserves literal headings, but echo still interprets escape switches inside quotes.
  echo: (args, words) =>
    args.every((arg, i) => {
      if (arg === '-n') return true
      if (/^-[neE]+$/.test(arg)) return false
      return !!words?.[i].quote || !/^--?[a-zA-Z]/.test(arg)
    }),
  printf: (args) => args.length === 2 && args[0] === '%s' && isOperand(args[1]),
  readlink: readlinkQuery,
  realpath: singleOperand,
  basename: singleOperand,
  dirname: singleOperand,
  md5sum: singleOperand,
  sha1sum: singleOperand,
  sha256sum: singleOperand,
  cat: query(/^-[bnsvET]+$/, 1),
  head: lines,
  tail: lines,
  wc: query(/^-[clmw]+$/, 1),
  sed: printLines,
  awk: fieldQuery,
  grep: grepQuery,
  sort: query(/^-(?:[hnru]+|k[1-9][0-9]*|-human-numeric-sort|-reverse|-numeric-sort|-unique)$/, 1),
  uniq: query(/^-[cdu]+$/, 1),
  ss: query(/^-[tanulpx46]+$/),
  ip: networkQuery,
  ifconfig: (args) => args.length === 0 || (args.length === 1 && /^[a-zA-Z0-9_.][a-zA-Z0-9_.-]*$/.test(args[0])),
  systemctl: systemQuery,
  docker: dockerQuery,
  kubectl: kubectlQuery,
  journalctl: journalQuery,
  coredumpctl: crashList,
  last: loginQuery,
  lastlog: lastLoginQuery,
  lastb: failedLoginQuery,
  openssl: certificateQuery,
  dmesg: kernelLogQuery,
  crontab: exact('-l'),
  rpm: exact('-qa'),
  dpkg: exact('-l', '--list')
})

export const readOnlyPrograms = Object.freeze(Object.keys(RULES))

type Word = { value: string; offset: number; quote: string }
type Redirect = { operator: string; target: string; offset: number }
type Command = { words: Word[]; redirects: Redirect[] }
type Pipeline = { condition: 'always' | '&&' | '||'; commands: Command[]; end: number }
type Refusal = { reason: 'syntax' | 'limit' | 'program' | 'arguments' | 'redirect'; offset: number; hint?: string }

// A bounded, non-evaluating grammar for literal commands, pipelines and AND/OR lists.
// Every token must start where the previous one ended. A partial parse is never usable.
function parseQueries(source: string): Pipeline[] | Refusal {
  const token =
    / +|&&|\|\||[|;]|2>&1|[12]?>|<|--[a-z][a-z-]*=|"(?:[^"\x60\\!]|\\[.tn])*"|'%s %p\\n'|'(?:[^'\x60\\!]|\\[.tn]|!=)*'|[a-zA-Z0-9_./:@%+,-]+|~(?:[a-zA-Z0-9_.-]+)?(?:\/[a-zA-Z0-9_./:@%+,-]*)?|\[|\]/y
  let command: Command = { words: [], redirects: [] }
  let pipeline: Pipeline = { condition: 'always', commands: [command], end: source.length }
  const list = [pipeline]
  let separated = true
  let count = 0
  while (token.lastIndex < source.length) {
    const offset = token.lastIndex
    const raw = token.exec(source)?.[0]
    if (!raw) return { reason: 'syntax', offset }
    if (raw.startsWith(' ')) {
      separated = true
      continue
    }
    if (++count > 512) return { reason: 'limit', offset }

    if (raw === '|' || raw === '&&' || raw === '||' || raw === ';') {
      if (!command.words.length) return { reason: 'syntax', offset }
      if (raw !== '|') pipeline.end = offset
      if (raw === ';' && !source.slice(token.lastIndex).trim()) break
      command = { words: [], redirects: [] }
      if (raw === '|') {
        pipeline.commands.push(command)
      } else {
        pipeline = { condition: raw === ';' ? 'always' : raw, commands: [command], end: source.length }
        list.push(pipeline)
      }
      separated = true
      continue
    }

    // Adjacent word fragments would be concatenated by the shell.
    if (!separated) return { reason: 'syntax', offset }
    separated = false
    if (raw === '2>&1' || raw.endsWith('>') || raw === '<') {
      if (!command.words.length) return { reason: 'syntax', offset }
      let target = ''
      if (raw !== '2>&1') {
        const destination = / *([a-zA-Z0-9_./-]+)/y
        destination.lastIndex = token.lastIndex
        const match = destination.exec(source)
        if (!match) return { reason: 'syntax', offset }
        target = match[1]
        token.lastIndex = destination.lastIndex
      }
      command.redirects.push({ operator: raw, target, offset })
      continue
    }

    if (command.redirects.length) return { reason: 'syntax', offset }
    // Consume FIELD=value only in the argument list of the current journalctl segment.
    let prefix = raw.endsWith('=') ? raw : ''
    if (source[token.lastIndex] === '=' && /^[A-Z_][A-Z0-9_]*$/.test(raw)) {
      if (!command.words.length || !/^(?:\/(?:usr\/)?bin\/)?journalctl$/.test(command.words[0].value)) return { reason: 'syntax', offset }
      prefix = raw + '='
      token.lastIndex++
    }
    // Selectors and filters bind key=value only after a matching CLI option.
    const program = command.words[0]?.value.split('/').pop()
    const option = prefix ? prefix.slice(0, -1) : command.words.at(-1)?.value
    const selector = program === 'kubectl' && (option === '-l' || option === '--selector')
    const filter = program === 'docker' && (option === '-f' || option === '--filter')
    if (selector || filter) {
      const start = prefix ? token.lastIndex : offset
      const pairs = /[a-zA-Z0-9_./-]+=[a-zA-Z0-9_.:-]+(?:,[a-zA-Z0-9_./-]+=[a-zA-Z0-9_.-]+)*/y
      pairs.lastIndex = start
      const match = pairs.exec(source)
      if (match) {
        token.lastIndex = pairs.lastIndex
        command.words.push({ value: prefix + match[0], quote: '', offset })
        continue
      }
    }
    const literal = prefix ? token.exec(source)?.[0] : raw
    if (!literal || (prefix && !/^(?:[a-zA-Z0-9_./:@%+,-]+|"[^"]+"|'[^']+')$/.test(literal))) return { reason: 'syntax', offset }
    const quote = literal.startsWith('"') || literal.startsWith("'") ? literal[0] : ''
    const value = prefix + (quote ? literal.slice(1, -1) : literal)
    if (!value && program !== 'echo') return { reason: 'syntax', offset }
    command.words.push({ value, quote, offset })
  }
  return command.words.length ? list : { reason: 'syntax', offset: source.length }
}

type Operation = {
  capability: 'query' | 'discard' | 'merge' | 'writeFile' | 'unverifiedInput' | 'unknown'
  offset: number
  source: 'program' | 'arguments' | 'redirect'
}

type NestedPolicy = (command: string) => boolean

// Only a fixed numeric query can be interpolated into a double-quoted display argument.
function allowsExpansion(name: string, word: Word, policy?: NestedPolicy): boolean {
  if (!word.value.includes('$')) return true
  if (name === 'awk' || name === 'sed') return word.quote === "'"
  if (name !== 'echo' || word.quote !== '"') return false
  const match = /^[^$]*\$\((nproc)\)[^$]*$/.exec(word.value)
  if (!match) return false
  const query = match[1]
  return RULES[query]([]) && (!policy || policy(query))
}

function requiredOperations({ words, redirects }: Command, policy?: NestedPolicy): Operation[] {
  const [program, ...operands] = words
  const name = program.value.replace(/^\/(?:usr\/)?bin\//, '')
  if (program.quote || !Object.prototype.hasOwnProperty.call(RULES, name)) {
    return [{ capability: 'unknown', source: 'program', offset: program.offset }]
  }
  const grepPattern = name === 'grep' ? operands.find((word) => isOperand(word.value)) : undefined
  for (const word of operands) {
    if (word.value.includes('!') && name !== 'awk') return [{ capability: 'unknown', source: 'arguments', offset: word.offset }]
    const escapedGrepDot = word === grepPattern && word.quote && !word.value.replaceAll('\\.', '').includes('\\')
    const formatTab = name === 'docker' && word.quote && !word.value.replaceAll('\\t', '').includes('\\')
    const findFormat = name === 'find' && word.value === '%s %p\\n'
    if (word.value.includes('\\') && !findFormat && !escapedGrepDot && !formatTab) {
      return [{ capability: 'unknown', source: 'arguments', offset: word.offset }]
    }
    const displayText = word.quote && (name === 'echo' || name === 'printf' || name === 'awk')
    if ((!displayText && /[^\x20-\x7e]/.test(word.value)) || !allowsExpansion(name, word, policy)) {
      return [{ capability: 'unknown', source: 'arguments', offset: word.offset }]
    }
  }
  const args = operands.map((word) => word.value)
  if (!RULES[name](args, operands)) {
    return [{ capability: 'unknown', source: 'arguments', offset: program.offset }]
  }
  const operations: Operation[] = [{ capability: 'query', source: 'program', offset: program.offset }]

  // Only the null device may receive output. Descriptor copies use the binding at this point.
  let discardStdout = false
  let discardStderr = false
  for (const { operator, target, offset } of redirects) {
    if (operator === '<') {
      operations.push({ capability: 'unverifiedInput', source: 'redirect', offset })
      break
    }
    if (operator === '2>&1' && redirects.length === 1) {
      operations.push({ capability: 'merge', source: 'redirect', offset })
      continue
    }
    if (operator !== '2>&1' && target !== '/dev/null') {
      operations.push({ capability: 'writeFile', source: 'redirect', offset })
      break
    }
    if ((operator === '>' || operator === '1>') && !discardStdout) {
      discardStdout = true
    } else if (operator === '2>' && !discardStderr) {
      discardStderr = true
    } else if (operator === '2>&1' && discardStdout && !discardStderr) {
      discardStderr = true
    } else {
      operations.push({ capability: 'unknown', source: 'redirect', offset })
      break
    }
    operations.push({ capability: 'discard', source: 'redirect', offset })
  }
  return operations
}

// Build repair guidance from the accepted spellings without treating --tail as a valid alias.
function argumentRefusal({ words }: Command, offset: number): Refusal {
  const fallback: Refusal = { reason: 'arguments', offset }
  const name = words[0].value.split('/').pop()
  if (name === 'journalctl' && words.some(({ value }) => value === '-g' || value === '--grep' || value.startsWith('--grep='))) {
    const ignoreCase = words.find(({ value }) => value === '-i' || value === '--ignore-case')
    if (ignoreCase) {
      return {
        reason: 'arguments',
        offset: ignoreCase.offset,
        hint: 'Remove -i or --ignore-case. Use journalctl --case-sensitive=no -g "pattern" with the original pattern and filters.'
      }
    }
  }
  const supportsLines =
    name === 'journalctl' || name === 'head' || name === 'tail' || (name === 'systemctl' && words.some((word) => word.value === 'status'))
  if (!supportsLines) return fallback
  const invalid = words.find((word) => /^--tail(?:=|$)/.test(word.value))
  if (!invalid) return fallback
  const [short, long] = limitLines.names
  return {
    reason: 'arguments',
    offset: invalid.offset,
    hint: 'Unsupported --tail option. Limit lines with ' + short + ' 20 or ' + long + '=20, using the requested positive count.'
  }
}

function validateQueries(source: string, policy?: NestedPolicy): Pipeline[] | Refusal {
  if (typeof source !== 'string' || source.length > 8192) return { reason: 'limit', offset: 0 }
  const invalid = source.search(/[^\x20-\x7e\p{L}\p{N}\p{P}]/u)
  if (invalid !== -1) return { reason: 'syntax', offset: invalid }
  const tree = parseQueries(source)
  if (!Array.isArray(tree)) return tree

  // Check even short-circuited branches before allowing any execution.
  for (const pipeline of tree) {
    for (const command of pipeline.commands) {
      for (const operation of requiredOperations(command, policy)) {
        if (operation.capability !== 'query' && operation.capability !== 'discard' && operation.capability !== 'merge') {
          if (operation.source === 'arguments') return argumentRefusal(command, operation.offset)
          return { reason: operation.source, offset: operation.offset }
        }
      }
    }
  }
  return tree
}

export function getReadOnlyCommandRefusal(source: string, policy?: NestedPolicy): Refusal | null {
  const checked = validateQueries(source, policy)
  return Array.isArray(checked) ? null : checked
}

// A cluster target accepts one kubectl invocation, with no shell or redirections.
export function readOnlyKubectlArgs(source: string): string[] | null {
  const tree = validateQueries(source)
  if (!Array.isArray(tree) || tree.length !== 1 || tree[0].commands.length !== 1) return null
  const { words, redirects } = tree[0].commands[0]
  if (redirects.length || words[0].value !== 'kubectl') return null
  return words.slice(1).map((word) => word.value)
}

function acceptsNoMatch(command: Command): boolean {
  const program = command.words[0].value.replace(/^\/(?:usr\/)?bin\//, '')
  return ['grep', 'pgrep', 'test', '['].includes(program)
}

// Keep the actual pipeline checks independent of the scheduler's run status.
export function prepareReadOnlyExecution(source: string, policy?: NestedPolicy): string | null {
  const tree = validateQueries(source, policy)
  if (!Array.isArray(tree)) return null
  if (tree.length === 1 && tree[0].commands.length === 1) return source
  if (tree.some((pipeline) => pipeline.condition !== 'always')) return source

  // A private subshell keeps the accumulated outcome separate from the caller's parameters.
  const steps = ['set +e', 'set -- 0']
  for (const pipeline of tree) {
    const start = pipeline.commands[0].words[0].offset
    const pattern = pipeline.commands.map((command) => (acceptsNoMatch(command) ? '[01]' : '0')).join('\\ ')
    steps.push(source.slice(start, pipeline.end))
    steps.push('case "${PIPESTATUS[*]}" in ' + pattern + ') ;; *) set -- 2 ;; esac')
  }
  return '( ' + steps.join('; ') + '; exit "$1" )'
}

export function isReadOnlyCommand(command: string): boolean {
  return getReadOnlyCommandRefusal(command) === null
}
