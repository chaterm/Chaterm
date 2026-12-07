import { test, expect } from '@playwright/test'
import { _electron as electron, ElectronApplication, Page } from 'playwright'
import path from 'path'
import fs from 'fs'

/**
 * End-to-end checks for the terminal status bar, the search option toggles,
 * the extended context menu and session log recording.
 *
 * sshConnect.vue is not mounted by any unit test, so these are the only tests
 * that exercise the wiring between the terminal and those features. They run
 * against a local shell tab, which needs no remote host.
 */

const APP_ROOT = path.join(__dirname, '../..')
const APP_MAIN = path.join(APP_ROOT, 'out/main/index.js')

// Menu labels in the two locales the test profiles use.
const LABELS = {
  selectAll: /^(Select all|全选)/,
  exportScrollback: /^(Export scrollback to file|导出回滚内容到文件)/,
  startSessionLog: /^(Start session log|开始录制会话日志)/,
  stopSessionLog: /^(Stop session log|停止录制会话日志)/
}

let app: ElectronApplication
let win: Page
let modifier: 'Meta' | 'Control'
let hasTerminal = false

async function launchApp(): Promise<void> {
  if (!fs.existsSync(APP_MAIN)) {
    throw new Error(`Electron app not built at: ${APP_MAIN}. Run "npm run build:cn" first.`)
  }
  app = await electron.launch({
    args: [APP_MAIN],
    cwd: APP_ROOT,
    env: { ...process.env, NODE_ENV: 'test', ELECTRON_IS_DEV: '0', CHATERM_E2E: '1', APP_EDITION: 'cn' },
    timeout: 120000
  })
  win = await app.firstWindow({ timeout: 120000 })
  await win.waitForLoadState('domcontentloaded')
  await win.waitForTimeout(6000)

  const onLoginGate = await win.evaluate(() => !!document.querySelector('.skip-login'))
  if (onLoginGate) {
    await win.click('.skip-login .skip-link')
    await win.waitForTimeout(8000)
  }

  modifier = process.platform === 'darwin' ? 'Meta' : 'Control'
}

/** Open a local shell tab; see terminal-search.test.ts for why a real click is needed. */
async function openLocalTerminal(): Promise<boolean> {
  const shellTitle = await win.evaluate(async () => {
    const shells = await (window as any).api?.getShellsLocal?.()
    return (shells?.children?.[0]?.title as string | undefined) ?? null
  })
  if (!shellTitle) return false

  // Scroll first and read the position in a second step: the virtual list
  // moves the node after the scroll, so coordinates read in the same tick
  // point at where the node used to be.
  let visible = false
  for (let i = 0; i < 40 && !visible; i++) {
    visible = await win.evaluate((title) => {
      const holder = document.querySelector('.ant-tree-list-holder')
      if (holder) holder.scrollTop = holder.scrollHeight
      return Array.from(document.querySelectorAll('.ant-tree-treenode')).some((el) => (el.textContent ?? '').includes(title))
    }, shellTitle)
    if (!visible) await win.waitForTimeout(400)
  }
  if (!visible) return false

  const box = await win.evaluate((title) => {
    const node = Array.from(document.querySelectorAll('.ant-tree-treenode')).find((el) => (el.textContent ?? '').includes(title))
    const target = (node?.querySelector('.ant-tree-node-content-wrapper') ?? node) as HTMLElement | undefined
    if (!target) return null
    const r = target.getBoundingClientRect()
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
  }, shellTitle)
  if (!box) return false

  await win.mouse.click(box.x, box.y)
  await win.waitForTimeout(8000)
  return win.evaluate(() => !!document.querySelector('.xterm-screen'))
}

async function runCommand(command: string): Promise<void> {
  await win.click('.xterm-screen')
  await win.waitForTimeout(300)
  await win.keyboard.type(command)
  await win.keyboard.press('Enter')
  await win.waitForTimeout(2000)
}

async function openContextMenu(): Promise<void> {
  await win.click('.xterm-screen', { button: 'right', position: { x: 200, y: 120 } })
  await win.waitForTimeout(600)
}

/** Click a visible context menu entry; returns false when it is not offered. */
async function clickMenuItem(label: RegExp): Promise<boolean> {
  const item = win.locator('.v-contextmenu-item').filter({ hasText: label }).first()
  if (!(await item.isVisible().catch(() => false))) return false
  await item.click()
  await win.waitForTimeout(800)
  return true
}

const readCounter = () => win.evaluate(() => document.querySelector('.search-bar .results-text')?.textContent?.trim() ?? null)

test.describe('Terminal experience', () => {
  test.beforeAll(async () => {
    await launchApp()
    hasTerminal = await openLocalTerminal()
  })

  test.afterAll(async () => {
    await app?.close()
  })

  test('status bar sits below the terminal and reports its real size', async () => {
    test.skip(!hasTerminal, 'could not open a terminal in this profile')

    const layout = await win.evaluate(() => {
      const container = document.querySelector('.terminal-container') as HTMLElement
      const bar = container.querySelector('.terminal-status-bar') as HTMLElement | null
      const screen = container.querySelector('.xterm-screen') as HTMLElement
      if (!bar) return null
      return {
        containerBottom: container.getBoundingClientRect().bottom,
        barTop: bar.getBoundingClientRect().top,
        barBottom: bar.getBoundingClientRect().bottom,
        screenBottom: screen.getBoundingClientRect().bottom,
        text: bar.textContent ?? '',
        rows: container.querySelectorAll('.xterm-rows > div').length
      }
    })
    test.skip(layout === null, 'status bar is turned off in this profile')

    // The bar must not cover terminal rows or be pushed out of the pane.
    expect(layout!.screenBottom).toBeLessThanOrEqual(layout!.barTop + 1)
    expect(layout!.barBottom).toBeLessThanOrEqual(layout!.containerBottom + 1)

    const size = /(\d+)x(\d+)/.exec(layout!.text)
    expect(size, `status bar should show "cols x rows", got "${layout!.text}"`).not.toBeNull()
    expect(Number(size![1])).toBeGreaterThan(20)
    // xterm renders one DOM row per terminal row unless the WebGL renderer is active.
    if (layout!.rows > 0) expect(Number(size![2])).toBe(layout!.rows)
    expect(layout!.text).toContain('UTF-8')
  })

  test('match case toggle changes what the search finds', async () => {
    test.skip(!hasTerminal, 'could not open a terminal in this profile')

    await runCommand('echo CHATERMNEEDLE; echo CHATERMNEEDLE')
    await win.keyboard.press(`${modifier}+f`)
    await win.waitForTimeout(800)
    await win.keyboard.type('chatermneedle')
    await win.waitForTimeout(1200)

    const insensitive = await readCounter()
    expect(insensitive, 'lower-case term should match upper-case output by default').toMatch(/^\d+\/\d+$/)

    await win.click('.search-bar [data-toggle="caseSensitive"]')
    await win.waitForTimeout(1200)
    expect(await readCounter(), 'no lower-case occurrence exists in the buffer').toBeNull()

    // A regular expression matches again once regex mode is on.
    await win.click('.search-bar [data-toggle="caseSensitive"]')
    await win.click('.search-bar [data-toggle="regex"]')
    await win.fill('.search-bar .search-input', 'CHATERM[A-Z]+E')
    await win.waitForTimeout(1200)
    expect(await readCounter()).toMatch(/^\d+\/\d+$/)

    await win.keyboard.press('Escape')
    await win.waitForTimeout(500)
  })

  test('context menu selects all and offers the export entry', async () => {
    test.skip(!hasTerminal, 'could not open a terminal in this profile')

    await openContextMenu()
    const menuShown = await win
      .locator('.v-contextmenu-item')
      .first()
      .isVisible()
      .catch(() => false)
    test.skip(!menuShown, 'right click is not mapped to the context menu in this profile')

    await expect(win.locator('.v-contextmenu-item').filter({ hasText: LABELS.exportScrollback }).first()).toBeVisible()
    expect(await clickMenuItem(LABELS.selectAll)).toBe(true)

    // With everything selected the menu gains the selection group.
    // The menu is closed by clicking the terminal: Escape would be sent to
    // the shell.
    await openContextMenu()
    const selectionItems = await win.locator('.v-contextmenu-item:visible').count()
    await win.click('.xterm-screen')
    await openContextMenu()
    const plainItems = await win.locator('.v-contextmenu-item:visible').count()
    await win.click('.xterm-screen')

    expect(selectionItems).toBeGreaterThan(plainItems)
  })

  test('a sixel image printed by the shell is drawn in the terminal', async () => {
    test.skip(!hasTerminal, 'could not open a terminal in this profile')

    // Count opaque pixels on the image layer; it does not exist until the
    // first image is drawn.
    const countImagePixels = () =>
      win.evaluate(() => {
        const layer = document.querySelector('.terminal-container canvas.xterm-image-layer') as HTMLCanvasElement | null
        const context = layer?.getContext('2d')
        if (!layer || !context || !layer.width || !layer.height) return 0
        const { data } = context.getImageData(0, 0, layer.width, layer.height)
        let opaque = 0
        for (let i = 3; i < data.length; i += 4) if (data[i] > 0) opaque++
        return opaque
      })
    expect(await countImagePixels()).toBe(0)

    // A 40x12 solid red block: raster attributes, one colour, two sixel rows.
    await runCommand(String.raw`printf '\033Pq"1;1;40;12#0;2;100;0;0#0!40~-#0!40~\033\\\n'`)

    expect(await countImagePixels()).toBeGreaterThanOrEqual(40 * 12)
  })

  test('session log records timestamped output to a file', async () => {
    test.skip(!hasTerminal, 'could not open a terminal in this profile')

    await openContextMenu()
    const started = await clickMenuItem(LABELS.startSessionLog)
    test.skip(!started, 'session log entry not reachable in this profile')

    const recording = win.locator('.terminal-status-bar .status-recording')
    await expect(recording).toBeVisible()
    const logPath = await recording.getAttribute('title')
    expect(logPath).toBeTruthy()

    try {
      await runCommand('echo CHATERM_LOG_MARK')

      await openContextMenu()
      expect(await clickMenuItem(LABELS.stopSessionLog)).toBe(true)
      await expect(recording).toBeHidden()

      const content = fs.readFileSync(logPath!, 'utf8')
      expect(content).toMatch(/^# Chaterm session log, started /)
      expect(content).toMatch(/\[\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}\] CHATERM_LOG_MARK\n/)
      expect(content).toContain('# Session log ended')
      // Escape sequences must not leak into the file.
      expect(content).not.toContain('\x1b')
    } finally {
      fs.rmSync(logPath!, { force: true })
    }
  })
})
