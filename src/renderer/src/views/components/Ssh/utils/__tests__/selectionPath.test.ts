import { describe, expect, it } from 'vitest'
import { getPathBaseName, parseSelectedPath, resolveRemotePath } from '../selectionPath'

describe('parseSelectedPath', () => {
  it('recognises absolute and relative paths', () => {
    expect(parseSelectedPath('/var/log/nginx/error.log')).toEqual({ path: '/var/log/nginx/error.log', isAbsolute: true })
    expect(parseSelectedPath('  ./conf/app.yaml \n')).toEqual({ path: './conf/app.yaml', isAbsolute: false })
    expect(parseSelectedPath('logs/app.log')).toEqual({ path: 'logs/app.log', isAbsolute: false })
  })

  it('strips one pair of matching quotes', () => {
    expect(parseSelectedPath('"/opt/app/run.sh"')).toEqual({ path: '/opt/app/run.sh', isAbsolute: true })
    expect(parseSelectedPath("'/opt/app/run.sh'")).toEqual({ path: '/opt/app/run.sh', isAbsolute: true })
    expect(parseSelectedPath('"/opt/app/run.sh\'')?.path).toBe('"/opt/app/run.sh\'')
  })

  it('rejects selections that are not a single path', () => {
    expect(parseSelectedPath('')).toBeNull()
    expect(parseSelectedPath('README')).toBeNull()
    expect(parseSelectedPath('ls -la /tmp')).toBeNull()
    expect(parseSelectedPath('/tmp/a\n/tmp/b')).toBeNull()
    expect(parseSelectedPath('/')).toBeNull()
    expect(parseSelectedPath('~/notes.txt')).toBeNull()
    expect(parseSelectedPath('https://example.com/a')).toBeNull()
    expect(parseSelectedPath('/' + 'a'.repeat(4096))).toBeNull()
  })
})

describe('resolveRemotePath', () => {
  it('returns an absolute path normalised', () => {
    expect(resolveRemotePath('/var/./log/../lib/x', null)).toBe('/var/lib/x')
    expect(resolveRemotePath('/a//b/', null)).toBe('/a/b')
  })

  it('joins a relative path onto the working directory', () => {
    expect(resolveRemotePath('logs/app.log', '/srv/app')).toBe('/srv/app/logs/app.log')
    expect(resolveRemotePath('../shared/x', '/srv/app/')).toBe('/srv/shared/x')
    expect(resolveRemotePath('../../../x', '/srv')).toBe('/x')
  })

  it('cannot resolve a relative path without an absolute working directory', () => {
    expect(resolveRemotePath('logs/app.log', null)).toBeNull()
    expect(resolveRemotePath('logs/app.log', 'C:\\Users')).toBeNull()
  })
})

describe('getPathBaseName', () => {
  it('returns the last path segment', () => {
    expect(getPathBaseName('/var/log/app.log')).toBe('app.log')
    expect(getPathBaseName('/var/log/')).toBe('log')
    expect(getPathBaseName('/')).toBe('')
  })
})
