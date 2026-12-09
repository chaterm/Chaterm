import { test, expect } from '@playwright/test'
import { _electron as electron, ElectronApplication, Page } from 'playwright'
import path from 'path'
import fs from 'fs'

/**
 * End-to-end check for click to position: a plain click on the command being
 * edited moves the shell cursor to the clicked character.
 *
 * sshConnect.vue is not mounted by any unit test, so this is the only test
 * that exercises the wiring between the click handler and the shell. It runs
 * against a local shell tab, which needs no remote host.
 */

const APP_ROOT = path.join(__dirname, '../..')
const APP_MAIN = path.join(APP_ROOT, 'out/main/index.js')

let app: ElectronApplication
let win: Page
let hasTerminal = false

async function launchApp(): Promise<void> {
  if (!fs.existsSync(APP_MAIN)) {
    throw new Error(`Electron app not built at: ${APP_MAIN}. Run "npm run build:cn" first.`)
  }
  app = await electron.launch({
    args: [APP_MAIN],
    cwd: APP_ROOT,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      ELECTRON_IS_DEV: '0',
      CHATERM_E2E: '1',
      APP_EDITION: 'cn'
    },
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
}

/**
 * Open a local shell tab.
 *
 * The shell entry can sit anywhere in the workspace tree -- under its own group
 * below every server asset, or at the top once it is a recent connection -- and
 * the list is virtualized, so the tree is swept from the top instead of being
 * scrolled straight to the bottom.
 */
async function openLocalTerminal(): Promise<boolean> {
  const shellTitle = await win.evaluate(async () => {
    const shells = await (window as any).api?.getShellsLocal?.()
    return (shells?.children?.[0]?.title as string | undefined) ?? null
  })
  if (!shellTitle) return false

  const findNodeBox = async (title: string) =>
    win.evaluate((t) => {
      const node = Array.from(document.querySelectorAll('.ant-tree-treenode')).find((el) => (el.textContent ?? '').includes(t))
      const target = (node?.querySelector('.ant-tree-node-content-wrapper') ?? node) as HTMLElement | undefined
      if (!target) return null
      const r = target.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) return null
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
    }, title)

  let box = await findNodeBox(shellTitle)

  // Not rendered at the current scroll offset: page down through the list.
  for (let i = 0; !box && i < 40; i++) {
    const atEnd = await win.evaluate(() => {
      const holder = document.querySelector('.ant-tree-list-holder') as HTMLElement | null
      if (!holder) return true
      const before = holder.scrollTop
      holder.scrollTop = before + holder.clientHeight
      return holder.scrollTop === before
    })
    await win.waitForTimeout(400)
    box = await findNodeBox(shellTitle)
    if (!box && atEnd) break
  }
  if (!box) return false

  // A real mouse click is required; a synthesized MouseEvent does not open the
  // tab (ant-tree binds through its own handlers).
  await win.mouse.click(box.x, box.y)

  // Wait for xterm to attach and the shell prompt to render.
  await win.waitForTimeout(8000)
  return win.evaluate(() => !!document.querySelector('.xterm-screen'))
}

/**
 * Screen rectangle of the cell the cursor is on. The Terminal instance is not
 * reachable from the page, but xterm keeps its helper textarea on that cell.
 */
const readCursorCell = () =>
  win.evaluate(() => {
    const textarea = document.querySelector('.xterm-helper-textarea') as HTMLElement
    const rect = textarea.getBoundingClientRect()
    return { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
  })

test.describe('Terminal click to position', () => {
  test.beforeAll(async () => {
    await launchApp()
    hasTerminal = await openLocalTerminal()
  })

  test.afterAll(async () => {
    await app?.close()
  })

  test('a click on the command moves the cursor to the clicked character', async () => {
    test.skip(!hasTerminal, 'could not open a terminal in this profile')
    test.skip(process.platform === 'win32', 'the command below is written for a POSIX shell')

    const outFile = `/tmp/chaterm-click-cursor-${Date.now()}.txt`

    await win.click('.xterm-screen')
    await win.waitForTimeout(300)
    // The redirect is typed up front so the click is the only cursor movement.
    const redirect = ` > ${outFile}`
    await win.keyboard.type(`echo CLICKAB${redirect}`)
    await win.waitForTimeout(800)

    const cell = await readCursorCell()
    expect(cell.width).toBeGreaterThan(0)

    // The cursor sits after the redirect; 'A' is two cells before the redirect.
    await win.mouse.click(cell.left - cell.width * (redirect.length + 1.5), cell.top + cell.height / 2)
    await win.waitForTimeout(800)

    await win.keyboard.type('X')
    await win.keyboard.press('Enter')
    await win.waitForTimeout(2000)

    try {
      expect(fs.readFileSync(outFile, 'utf8').trim()).toBe('CLICKXAB')
    } finally {
      fs.rmSync(outFile, { force: true })
    }
  })
})
