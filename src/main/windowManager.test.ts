import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  windows: [] as any[],
  openExternal: vi.fn(),
  onBeforeRequest: vi.fn(),
  ipcOn: vi.fn(),
  isDev: { value: false },
  loadError: { value: null as Error | null },
  applyStoredWindowBackground: vi.fn(),
  getDefaultWindowBackground: vi.fn(() => '#141414'),
  mark: vi.fn()
}))

vi.mock('electron', async () => {
  const { EventEmitter: Emitter } = await import('events')
  class MockBrowserWindow extends Emitter {
    options: any
    webContents: any
    loadURL = vi.fn(() => Promise.resolve())
    loadFile = vi.fn(() => (mocks.loadError.value ? Promise.reject(mocks.loadError.value) : Promise.resolve()))
    hide = vi.fn()
    unmaximize = vi.fn()
    setFullScreen = vi.fn()
    isFullScreen = vi.fn(() => false)
    isMaximized = vi.fn(() => false)

    constructor(options: any) {
      super()
      this.options = options
      this.webContents = Object.assign(new Emitter(), {
        setWindowOpenHandler: vi.fn(),
        getURL: vi.fn(() => 'file:///app/index.html'),
        send: vi.fn()
      })
      mocks.windows.push(this)
    }
  }
  return {
    BrowserWindow: MockBrowserWindow,
    shell: { openExternal: mocks.openExternal },
    session: { defaultSession: { webRequest: { onBeforeRequest: mocks.onBeforeRequest } } },
    ipcMain: { on: mocks.ipcOn }
  }
})

vi.mock('@electron-toolkit/utils', () => ({
  is: {
    get dev() {
      return mocks.isDev.value
    }
  }
}))
vi.mock('./config/branding', () => ({ getBrandingConfig: () => ({ displayName: 'Chaterm', iconPngPath: '' }) }))
vi.mock('@perf', () => ({ mark: mocks.mark }))
vi.mock('./themeManager', () => ({
  applyStoredWindowBackground: mocks.applyStoredWindowBackground,
  getDefaultWindowBackground: mocks.getDefaultWindowBackground
}))

import { createMainWindow } from './windowManager'

const originalPlatform = process.platform

function setPlatform(platform: NodeJS.Platform) {
  Object.defineProperty(process, 'platform', { value: platform })
}

function ipcListener(channel: string): (event: unknown, focused: boolean) => void {
  return mocks.ipcOn.mock.calls.find(([name]) => name === channel)![1]
}

function closeEvent() {
  return { preventDefault: vi.fn() }
}

describe('createMainWindow', () => {
  beforeEach(() => {
    mocks.windows.length = 0
    mocks.isDev.value = false
    mocks.loadError.value = null
    vi.clearAllMocks()
    setPlatform('darwin')
  })

  afterEach(() => {
    setPlatform(originalPlatform)
    vi.unstubAllEnvs()
  })

  it('creates a hidden window painted with the default theme background', async () => {
    const { window, contentLoaded } = await createMainWindow()
    await contentLoaded

    const options = (window as any).options
    expect(options.show).toBe(false)
    expect(options.backgroundColor).toBe('#141414')
    expect(options.title).toBe('Chaterm')
    expect(options.frame).toBeUndefined()
    expect(options.webPreferences.contextIsolation).toBe(true)
    expect(options.webPreferences.nodeIntegration).toBe(false)
    expect((window as any).loadFile).toHaveBeenCalledWith(expect.stringContaining('index.html'))
  })

  it('goes frameless off macOS and does not intercept close', async () => {
    setPlatform('win32')
    const { window } = await createMainWindow()

    expect((window as any).options.frame).toBe(false)
    expect(window.listenerCount('close')).toBe(0)
  })

  it('applies the cached theme background once the DOM is ready', async () => {
    const { window } = await createMainWindow()
    expect(mocks.applyStoredWindowBackground).not.toHaveBeenCalled()

    window.webContents.emit('dom-ready')
    window.emit('ready-to-show')

    expect(mocks.applyStoredWindowBackground).toHaveBeenCalledWith(window)
    expect(mocks.mark).toHaveBeenCalledWith('chaterm/main/windowReadyToShow')
  })

  it('loads the dev server URL in development', async () => {
    mocks.isDev.value = true
    vi.stubEnv('ELECTRON_RENDERER_URL', 'http://localhost:5173')

    const { window, contentLoaded } = await createMainWindow()
    await contentLoaded

    expect((window as any).loadURL).toHaveBeenCalledWith('http://localhost:5173')
    expect((window as any).loadFile).not.toHaveBeenCalled()
  })

  it('rejects contentLoaded when the renderer fails to load', async () => {
    const failure = new Error('load failed')
    mocks.loadError.value = failure

    const { contentLoaded } = await createMainWindow()

    await expect(contentLoaded).rejects.toBe(failure)
    expect(mocks.mark).toHaveBeenCalledWith('chaterm/main/didFailLoadRenderer')
  })

  describe('macOS close button', () => {
    it('hides the window instead of closing it', async () => {
      const { window } = await createMainWindow()
      const event = closeEvent()

      window.emit('close', event)

      expect(event.preventDefault).toHaveBeenCalled()
      expect(window.hide).toHaveBeenCalled()
      expect(window.unmaximize).not.toHaveBeenCalled()
    })

    it('unmaximizes before hiding', async () => {
      const { window } = await createMainWindow()
      vi.mocked(window.isMaximized).mockReturnValue(true)

      window.emit('close', closeEvent())

      expect(window.unmaximize).toHaveBeenCalled()
      expect(window.hide).toHaveBeenCalled()
    })

    it('leaves fullscreen first and hides once the transition ends', async () => {
      const { window } = await createMainWindow()
      vi.mocked(window.isFullScreen).mockReturnValue(true)

      window.emit('close', closeEvent())

      expect(window.setFullScreen).toHaveBeenCalledWith(false)
      expect(window.hide).not.toHaveBeenCalled()
      window.emit('leave-full-screen')
      expect(window.hide).toHaveBeenCalled()
    })

    it('lets the window close when the caller allows it', async () => {
      const { window } = await createMainWindow(undefined, () => false)
      const event = closeEvent()

      window.emit('close', event)

      expect(event.preventDefault).not.toHaveBeenCalled()
      expect(window.hide).not.toHaveBeenCalled()
    })
  })

  it('opens links in the system browser and only allows SSO popups', async () => {
    const { window } = await createMainWindow()
    const handler = vi.mocked(window.webContents.setWindowOpenHandler).mock.calls[0][0] as (details: { url: string }) => { action: string }

    expect(handler({ url: 'https://example.com/docs' })).toEqual({ action: 'deny' })
    expect(handler({ url: 'https://example.com/sso/login' })).toEqual({ action: 'allow' })
    expect(mocks.openExternal).toHaveBeenCalledTimes(2)
  })

  it('reports the cookie URL after each load', async () => {
    const onCookieUrlChange = vi.fn()
    const { window } = await createMainWindow(onCookieUrlChange)

    window.webContents.emit('did-finish-load')
    expect(onCookieUrlChange).toHaveBeenLastCalledWith('http://localhost')

    vi.mocked(window.webContents.getURL).mockReturnValue('http://localhost:5173/')
    window.webContents.emit('did-finish-load')
    expect(onCookieUrlChange).toHaveBeenLastCalledWith('http://localhost:5173/')
  })

  it('lets ws:// requests through', async () => {
    await createMainWindow()
    const [filter, listener] = mocks.onBeforeRequest.mock.calls[0]
    const callback = vi.fn()

    listener({ url: 'ws://host/socket' }, callback)

    expect(filter).toEqual({ urls: ['ws://*/*'] })
    expect(callback).toHaveBeenCalledWith({ cancel: false, redirectURL: 'ws://host/socket' })
  })

  it('forwards maximize state to the renderer', async () => {
    const { window } = await createMainWindow()

    window.emit('maximize')
    window.emit('unmaximize')

    expect(window.webContents.send).toHaveBeenNthCalledWith(1, 'window:maximized')
    expect(window.webContents.send).toHaveBeenNthCalledWith(2, 'window:unmaximized')
  })

  describe('reload shortcut', () => {
    const reload = { type: 'keyDown', key: 'r', meta: true }

    it('blocks Cmd+R and ignores other keys', async () => {
      const { window } = await createMainWindow()
      const blocked = closeEvent()
      const ignored = closeEvent()

      window.webContents.emit('before-input-event', blocked, reload)
      window.webContents.emit('before-input-event', ignored, { type: 'keyDown', key: 'a', meta: true })

      expect(blocked.preventDefault).toHaveBeenCalled()
      expect(ignored.preventDefault).not.toHaveBeenCalled()
      expect(window.webContents.send).not.toHaveBeenCalled()
    })

    it('turns Cmd+R into replace while the file editor is focused', async () => {
      const { window } = await createMainWindow()
      ipcListener('file-editor:focus-changed')({}, true)

      window.webContents.emit('before-input-event', closeEvent(), reload)

      expect(window.webContents.send).toHaveBeenCalledWith('file-editor:replace')
    })

    it('keeps Ctrl+R for the terminal on Windows', async () => {
      setPlatform('win32')
      const { window } = await createMainWindow()
      ipcListener('terminal:focus-changed')({}, true)
      const event = closeEvent()

      window.webContents.emit('before-input-event', event, { type: 'keyDown', key: 'r', control: true })

      expect(event.preventDefault).not.toHaveBeenCalled()
    })
  })
})
