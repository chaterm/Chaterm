import { describe, it, expect, afterEach, beforeAll, afterAll, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DockviewApi, DockviewComponent, type IContentRenderer } from 'dockview-core'
import { activateAdjacentPanelOnClose, getAdjacentPanelId } from '../terminalLayoutNavigation'

describe('getAdjacentPanelId', () => {
  it('prefers the right neighbor', () => {
    expect(getAdjacentPanelId(['a', 'b', 'c'], 'b', ['a', 'c'])).toBe('c')
  })

  it('falls back to the left neighbor when the closed tab was last', () => {
    expect(getAdjacentPanelId(['a', 'b', 'c'], 'c', ['a', 'b'])).toBe('b')
  })

  it('skips neighbors that are already gone', () => {
    expect(getAdjacentPanelId(['a', 'b', 'c', 'd'], 'b', ['a', 'd'])).toBe('d')
    expect(getAdjacentPanelId(['a', 'b', 'c'], 'c', ['a'])).toBe('a')
  })

  it('returns undefined when the closed tab is unknown or nothing remains', () => {
    expect(getAdjacentPanelId(['a', 'b'], 'x', ['a', 'b'])).toBeUndefined()
    expect(getAdjacentPanelId(['a'], 'a', [])).toBeUndefined()
  })
})

// Drives the real dockview-core so the test covers its MRU activation on close.
describe('activateAdjacentPanelOnClose', () => {
  let container: HTMLElement
  let dockview: DockviewComponent

  const createContent = (): IContentRenderer => ({ element: document.createElement('div'), init: () => {} })

  const setup = (ids: string[]) => {
    container = document.createElement('div')
    document.body.appendChild(container)
    dockview = new DockviewComponent(container, { createComponent: () => createContent() })
    dockview.layout(800, 600)
    const api = new DockviewApi(dockview)
    activateAdjacentPanelOnClose(api)
    for (const id of ids) {
      api.addPanel({ id, component: 'default' })
    }
    return api
  }

  beforeAll(() => {
    // jsdom has no ResizeObserver; dockview only needs it to exist.
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn()
        unobserve = vi.fn()
        disconnect = vi.fn()
      }
    )
  })

  afterAll(() => {
    vi.unstubAllGlobals()
  })

  const flushMicrotasks = () => new Promise<void>((resolve) => queueMicrotask(resolve))

  afterEach(() => {
    dockview.dispose()
    container.remove()
  })

  it('activates the right neighbor instead of the most recently used tab', async () => {
    const api = setup(['a', 'b', 'c', 'd'])
    // MRU order becomes b, d, ... so plain dockview would pick d after closing b.
    api.getPanel('d')!.api.setActive()
    api.getPanel('b')!.api.setActive()

    api.getPanel('b')!.api.close()
    await flushMicrotasks()

    expect(api.activePanel?.id).toBe('c')
  })

  it('activates the left neighbor when the last tab closes', async () => {
    const api = setup(['a', 'b', 'c'])
    api.getPanel('a')!.api.setActive()
    api.getPanel('c')!.api.setActive()

    api.getPanel('c')!.api.close()
    await flushMicrotasks()

    expect(api.activePanel?.id).toBe('b')
  })

  it('keeps the active tab when a background tab closes', async () => {
    const api = setup(['a', 'b', 'c'])
    api.getPanel('a')!.api.setActive()

    api.getPanel('b')!.api.close()
    await flushMicrotasks()

    expect(api.activePanel?.id).toBe('a')
  })

  it('uses the order after a tab is reordered', async () => {
    const api = setup(['a', 'b', 'c'])
    const group = api.getPanel('a')!.group
    // Move a to the end: order becomes b, c, a.
    api.getPanel('a')!.api.moveTo({ group, index: 2 })
    api.getPanel('b')!.api.setActive()

    api.getPanel('b')!.api.close()
    await flushMicrotasks()

    expect(api.activePanel?.id).toBe('c')
  })

  it('does nothing when the whole group closes', async () => {
    const api = setup(['a', 'b'])
    api.getPanel('a')!.api.setActive()

    api.getPanel('a')!.group.api.close()
    await flushMicrotasks()

    expect(api.panels).toHaveLength(0)
  })
})

describe('TerminalLayout dockview wiring', () => {
  const layoutSource = readFileSync(join(process.cwd(), 'src/renderer/src/views/layouts/TerminalLayout.vue'), 'utf8')

  it('installs adjacent-tab activation on dock ready', () => {
    expect(layoutSource).toContain('activateAdjacentPanelOnClose(dockApi)')
  })

  it('syncs the broadcast command bar with every active panel change', () => {
    // Tab clicks and closes bypass checkActiveTab, so the bar must follow onDidActivePanelChange.
    const handler = layoutSource.slice(layoutSource.indexOf('dockApi.onDidActivePanelChange('))
    expect(handler.slice(0, handler.indexOf('})'))).toContain('isShowCommandBar.value = getDockTerminalTabId(dockApi?.activePanel) !== null')
  })
})
