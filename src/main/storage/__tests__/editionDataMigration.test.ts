import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as fs from 'fs'
import * as os from 'os'
import path from 'path'

const { state } = vi.hoisted(() => ({
  state: { appData: '', edition: 'global', processList: '' }
}))

vi.mock('electron', () => ({
  app: { getPath: () => state.appData, quit: vi.fn() },
  dialog: { showMessageBox: vi.fn().mockResolvedValue({ response: 0 }) }
}))

vi.mock('../../config/edition', () => ({
  getEdition: () => state.edition,
  getUserDataPath: () => path.join(state.appData, 'chaterm-global')
}))

vi.mock('child_process', () => ({
  execFile: (_cmd: string, _args: string[], callback: (error: Error | null, result: { stdout: string; stderr: string }) => void) => {
    callback(null, { stdout: state.processList, stderr: '' })
  }
}))

import { app } from 'electron'
import { migrateCnUserDataOnFirstLaunch } from '../editionDataMigration'

const MARKER = '.cn-to-global-migration.json'

const cnDb = (...parts: string[]) => path.join(state.appData, 'chaterm', 'chaterm_db', ...parts)
const globalDb = (...parts: string[]) => path.join(state.appData, 'chaterm-global', 'chaterm_db', ...parts)

const writeFile = (filePath: string, content: string) => {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, content)
}

const readMarker = () => JSON.parse(fs.readFileSync(path.join(state.appData, 'chaterm-global', MARKER), 'utf8'))
const writeMarker = (status: string) => writeFile(path.join(state.appData, 'chaterm-global', MARKER), JSON.stringify({ status }))

describe('migrateCnUserDataOnFirstLaunch', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.appData = fs.mkdtempSync(path.join(os.tmpdir(), 'edition-migration-'))
    state.edition = 'global'
    state.processList = ''
  })

  afterEach(() => {
    fs.rmSync(state.appData, { recursive: true, force: true })
  })

  it('does nothing for the CN edition', async () => {
    state.edition = 'cn'
    writeFile(cnDb('1001', 'chaterm_data.db'), 'cn')

    await migrateCnUserDataOnFirstLaunch()

    expect(fs.existsSync(path.join(state.appData, 'chaterm-global'))).toBe(false)
  })

  it('marks the migration as skipped when no CN data exists', async () => {
    await migrateCnUserDataOnFirstLaunch()

    expect(readMarker()).toMatchObject({ status: 'skipped', reason: 'source-not-found' })
  })

  it('copies CN databases on first launch, overwriting existing Global databases', async () => {
    writeFile(cnDb('1001', 'chaterm_data.db'), 'cn')
    writeFile(globalDb('1001', 'chaterm_data.db'), 'global')

    await migrateCnUserDataOnFirstLaunch()

    expect(fs.readFileSync(globalDb('1001', 'chaterm_data.db'), 'utf8')).toBe('cn')
    expect(readMarker().status).toBe('completed')
  })

  it('does not run again once the migration completed', async () => {
    writeFile(cnDb('1001', 'chaterm_data.db'), 'cn')
    writeFile(globalDb('1001', 'chaterm_data.db'), 'global')
    writeMarker('completed')

    await migrateCnUserDataOnFirstLaunch()

    expect(fs.readFileSync(globalDb('1001', 'chaterm_data.db'), 'utf8')).toBe('global')
  })

  it('keeps existing Global databases when retrying after a failed copy', async () => {
    writeFile(cnDb('1001', 'chaterm_data.db'), 'cn-1001')
    writeFile(cnDb('1001', 'chaterm_data.db-wal'), 'cn-wal')
    writeFile(cnDb('1002', 'chaterm_data.db'), 'cn-1002')
    writeFile(cnDb('legacy.db'), 'cn-legacy')
    writeFile(globalDb('1001', 'chaterm_data.db'), 'global-1001')
    writeMarker('failed')

    await migrateCnUserDataOnFirstLaunch()

    expect(fs.readFileSync(globalDb('1001', 'chaterm_data.db'), 'utf8')).toBe('global-1001')
    expect(fs.existsSync(globalDb('1001', 'chaterm_data.db-wal'))).toBe(false)
    expect(fs.readFileSync(globalDb('1002', 'chaterm_data.db'), 'utf8')).toBe('cn-1002')
    expect(fs.readFileSync(globalDb('legacy.db'), 'utf8')).toBe('cn-legacy')
    expect(readMarker().status).toBe('completed')
  })

  it('does not copy a CN sidecar next to an existing Global top-level database', async () => {
    writeFile(cnDb('legacy.db'), 'cn-legacy')
    writeFile(cnDb('legacy.db-wal'), 'cn-wal')
    writeFile(cnDb('other.db'), 'cn-other')
    writeFile(cnDb('other.db-shm'), 'cn-shm')
    writeFile(globalDb('legacy.db'), 'global-legacy')
    writeMarker('failed')

    await migrateCnUserDataOnFirstLaunch()

    expect(fs.readFileSync(globalDb('legacy.db'), 'utf8')).toBe('global-legacy')
    expect(fs.existsSync(globalDb('legacy.db-wal'))).toBe(false)
    expect(fs.readFileSync(globalDb('other.db'), 'utf8')).toBe('cn-other')
    expect(fs.readFileSync(globalDb('other.db-shm'), 'utf8')).toBe('cn-shm')
  })

  it('keeps preserving Global databases after a failed copy followed by a blocked launch', async () => {
    writeFile(cnDb('1001', 'chaterm_data.db'), 'cn')
    writeFile(globalDb('1001', 'chaterm_data.db'), 'global')
    writeMarker('failed')
    state.processList = process.platform === 'win32' ? '"Chaterm CN.exe","1"\r\n' : '/Applications/Chaterm CN.app/Contents/MacOS/Chaterm CN\n'

    await migrateCnUserDataOnFirstLaunch()
    expect(readMarker()).toMatchObject({ status: 'blocked', preserveExisting: true })

    state.processList = ''
    await migrateCnUserDataOnFirstLaunch()

    expect(fs.readFileSync(globalDb('1001', 'chaterm_data.db'), 'utf8')).toBe('global')
    expect(readMarker().status).toBe('completed')
  })

  it('overwrites when retrying after a blocked launch', async () => {
    writeFile(cnDb('1001', 'chaterm_data.db'), 'cn')
    writeFile(globalDb('1001', 'chaterm_data.db'), 'global')
    writeMarker('blocked')

    await migrateCnUserDataOnFirstLaunch()

    expect(fs.readFileSync(globalDb('1001', 'chaterm_data.db'), 'utf8')).toBe('cn')
  })

  it('blocks the migration and quits while the CN edition is running', async () => {
    writeFile(cnDb('1001', 'chaterm_data.db'), 'cn')
    state.processList = process.platform === 'win32' ? '"Chaterm CN.exe","1"\r\n' : '/Applications/Chaterm CN.app/Contents/MacOS/Chaterm CN\n'

    await migrateCnUserDataOnFirstLaunch()

    expect(readMarker()).toMatchObject({ status: 'blocked', reason: 'other-version-running' })
    expect(readMarker().preserveExisting).toBeUndefined()
    expect(app.quit).toHaveBeenCalled()
    expect(fs.existsSync(globalDb('1001', 'chaterm_data.db'))).toBe(false)
  })

  it('records a failed migration when the copy throws', async () => {
    writeFile(cnDb('1001', 'chaterm_data.db'), 'cn')
    const copySpy = vi.spyOn(fs.promises, 'copyFile').mockRejectedValueOnce(new Error('disk full'))

    await migrateCnUserDataOnFirstLaunch()

    expect(readMarker()).toMatchObject({ status: 'failed', error: 'disk full' })
    copySpy.mockRestore()
  })
})
