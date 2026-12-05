import { execSync } from 'child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import os from 'os'
import path from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  MAX_FILE_CHANGE_DIFF_BYTES,
  backupLocalFile,
  buildFileChange,
  buildRemoteBackupCommand,
  buildRemoteChecksumCommand,
  buildRemoteReadCommand,
  buildRemoteRevertCommand,
  isRemoteBackup,
  parseRemoteBackupOutput,
  parseRemoteChecksumOutput,
  parseRemoteReadOutput,
  parseRemoteRevertOutput,
  revertLocalFile
} from '../file-change'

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

  it('carries the backup that makes the write undoable', () => {
    const backup = { id: 'b1', existed: true, checksum: '1 2' }
    expect(buildFileChange('a.txt', undefined, 'one\n', 'two\n', backup).backup).toEqual(backup)
    expect(buildFileChange('a.txt', undefined, undefined, 'two\n', backup).backup).toEqual(backup)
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

const BACKUP_ID = '123e4567-e89b-12d3-a456-426614174000'

describe('remote undo output parsers', () => {
  it('reads the backup, checksum and revert markers', () => {
    expect(parseRemoteBackupOutput('CHATERM_BACKUP_SAVED\n')).toBe(true)
    expect(parseRemoteBackupOutput('CHATERM_BACKUP_NEW\n')).toBe(false)
    expect(parseRemoteBackupOutput('cp: permission denied')).toBeUndefined()
    expect(parseRemoteChecksumOutput('CHATERM_SUM 4038471504 12\n[Exit Code: 0]')).toBe('4038471504 12')
    expect(parseRemoteChecksumOutput('cksum: not found')).toBeUndefined()
    expect(parseRemoteRevertOutput('CHATERM_REVERT_OK')).toBe('ok')
    expect(parseRemoteRevertOutput('CHATERM_REVERT_CONFLICT')).toBe('conflict')
    expect(parseRemoteRevertOutput('CHATERM_REVERT_FAILED')).toBe('failed')
    expect(parseRemoteRevertOutput('')).toBe('failed')
  })

  it('does not mistake an echoed command line for its result', () => {
    const backup = { id: BACKUP_ID, existed: true, checksum: '1 2' }
    expect(parseRemoteBackupOutput(buildRemoteBackupCommand('/a', BACKUP_ID))).toBeUndefined()
    expect(parseRemoteChecksumOutput(buildRemoteChecksumCommand('/a'))).toBeUndefined()
    expect(parseRemoteRevertOutput(buildRemoteRevertCommand('/a', backup))).toBe('failed')
  })

  it('only accepts backup descriptions that are safe to put in a shell command', () => {
    expect(isRemoteBackup({ id: BACKUP_ID, existed: true, checksum: '1 2' })).toBe(true)
    expect(isRemoteBackup({ id: 'x; rm -rf /', existed: true, checksum: '1 2' })).toBe(false)
    expect(isRemoteBackup({ id: BACKUP_ID, existed: true, checksum: 'abc' })).toBe(false)
  })
})

describe('undoing a write', () => {
  let home: string

  beforeEach(() => {
    home = mkdtempSync(path.join(os.tmpdir(), 'chaterm-file-change-'))
  })

  afterEach(() => {
    rmSync(home, { recursive: true, force: true })
  })

  // The generated commands target POSIX shells on remote hosts.
  describe.skipIf(process.platform === 'win32')('on a remote host', () => {
    const run = (command: string) => execSync(command, { shell: '/bin/sh', env: { ...process.env, HOME: home } }).toString()
    const write = (file: string, content: string) => {
      const existed = parseRemoteBackupOutput(run(buildRemoteBackupCommand(file, BACKUP_ID)))!
      writeFileSync(file, content)
      return { id: BACKUP_ID, existed, checksum: parseRemoteChecksumOutput(run(buildRemoteChecksumCommand(file)))! }
    }
    const revert = (file: string, backup: ReturnType<typeof write>) => parseRemoteRevertOutput(run(buildRemoteRevertCommand(file, backup)))

    it('restores the previous version of an existing file and drops the backup', () => {
      const file = path.join(home, "it's a $(file).conf")
      writeFileSync(file, 'old\n')
      const backup = write(file, 'new\n')

      expect(backup.existed).toBe(true)
      expect(isRemoteBackup(backup)).toBe(true)
      expect(revert(file, backup)).toBe('ok')
      expect(readFileSync(file, 'utf-8')).toBe('old\n')
      expect(existsSync(path.join(home, '.chaterm', 'backups', BACKUP_ID))).toBe(false)
    })

    it('removes a file the write created', () => {
      const file = path.join(home, 'created.txt')
      const backup = write(file, 'new\n')

      expect(backup.existed).toBe(false)
      expect(revert(file, backup)).toBe('ok')
      expect(existsSync(file)).toBe(false)
    })

    it('refuses when the file changed after the write, or is gone', () => {
      const file = path.join(home, 'app.conf')
      writeFileSync(file, 'old\n')
      const backup = write(file, 'new\n')

      writeFileSync(file, 'edited by someone else\n')
      expect(revert(file, backup)).toBe('conflict')
      expect(readFileSync(file, 'utf-8')).toBe('edited by someone else\n')

      rmSync(file)
      expect(revert(file, backup)).toBe('conflict')
    })
  })

  describe('on the local machine', () => {
    const write = async (file: string, content: string) => {
      const backup = await backupLocalFile(file, content, path.join(home, 'backups'), BACKUP_ID)
      writeFileSync(file, content)
      return backup
    }

    it('restores the previous version of an existing file and drops the backup', async () => {
      const file = path.join(home, 'app.conf')
      writeFileSync(file, 'old\n')
      const backup = await write(file, 'new\n')

      expect(backup.existed).toBe(true)
      expect(await revertLocalFile(file, backup, path.join(home, 'backups'))).toBe('ok')
      expect(readFileSync(file, 'utf-8')).toBe('old\n')
      expect(existsSync(path.join(home, 'backups', BACKUP_ID))).toBe(false)
    })

    it('removes a file the write created', async () => {
      const file = path.join(home, 'created.txt')
      const backup = await write(file, 'new\n')

      expect(backup.existed).toBe(false)
      expect(await revertLocalFile(file, backup, path.join(home, 'backups'))).toBe('ok')
      expect(existsSync(file)).toBe(false)
    })

    it('refuses when the file changed after the write, or is gone', async () => {
      const file = path.join(home, 'app.conf')
      writeFileSync(file, 'old\n')
      const backup = await write(file, 'new\n')

      writeFileSync(file, 'edited by someone else\n')
      expect(await revertLocalFile(file, backup, path.join(home, 'backups'))).toBe('conflict')

      rmSync(file)
      expect(await revertLocalFile(file, backup, path.join(home, 'backups'))).toBe('conflict')
    })

    it('reports a failure when the saved version is missing', async () => {
      const file = path.join(home, 'app.conf')
      writeFileSync(file, 'old\n')
      const backup = await write(file, 'new\n')
      rmSync(path.join(home, 'backups', BACKUP_ID))

      expect(await revertLocalFile(file, backup, path.join(home, 'backups'))).toBe('failed')
      expect(readFileSync(file, 'utf-8')).toBe('new\n')
    })

    it('does not hide an unreadable source file as a new file', async () => {
      await expect(backupLocalFile(home, 'x', path.join(home, 'backups'), BACKUP_ID)).rejects.toThrow()
    })
  })
})
