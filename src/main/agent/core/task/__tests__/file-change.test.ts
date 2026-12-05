import { describe, expect, it } from 'vitest'

import { MAX_FILE_CHANGE_DIFF_BYTES, buildFileChange, buildRemoteReadCommand, parseRemoteReadOutput } from '../file-change'

describe('buildFileChange', () => {
  it('counts added and removed lines and keeps a unified diff for an edited file', () => {
    const change = buildFileChange('/etc/app.conf', '10.0.0.1', 'port=80\nhost=a\n', 'port=8080\nhost=a\ndebug=1\n')

    expect(change).toMatchObject({ path: '/etc/app.conf', host: '10.0.0.1', isNew: false, added: 2, removed: 1 })
    expect(change.diff).toBe(['@@ -1,2 +1,3 @@', '-port=80', '+port=8080', ' host=a', '+debug=1'].join('\n'))
  })

  it('marks a file that did not exist as new, with every line added', () => {
    expect(buildFileChange('a.txt', undefined, null, 'one\ntwo\n')).toMatchObject({ isNew: true, added: 2, removed: 0 })
  })

  it('omits counts and diff when the previous content is unknown', () => {
    expect(buildFileChange('a.txt', undefined, undefined, 'one\n')).toEqual({ path: 'a.txt', host: undefined, isNew: false })
  })

  it('omits the diff for files above the size limit', () => {
    const change = buildFileChange('big.log', undefined, '', 'x'.repeat(MAX_FILE_CHANGE_DIFF_BYTES + 1))

    expect(change.diff).toBeUndefined()
    expect(change.added).toBeUndefined()
  })
})

describe('remote read helpers', () => {
  it('single-quotes the path so shell metacharacters stay literal', () => {
    expect(buildRemoteReadCommand("/tmp/it's $(x).conf")).toContain(`'/tmp/it'\\''s $(x).conf'`)
  })

  it.each([
    ['CHATERM_FILE_OK\nline1\nline2\n', 'line1\nline2\n'],
    ['CHATERM_FILE_OK\r\nline1\r\n', 'line1\n'],
    ['CHATERM_FILE_OK', ''],
    ['CHATERM_FILE_MISSING\n', null],
    ['CHATERM_FILE_TOO_LARGE\n', undefined],
    ['bash: wc: command not found', undefined]
  ])('parses %j', (output, expected) => {
    expect(parseRemoteReadOutput(output)).toBe(expected)
  })
})
