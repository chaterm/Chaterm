import type { DockviewApi } from 'dockview-core'

const dockBackedUserTabs = new Set([
  'CommonConfigEditor',
  'KnowledgeCenterEditor',
  'skillDetail',
  'scheduledTaskDetail',
  'assetManagement',
  'assetConfig',
  'keyManagement',
  'onboardingGuide',
  'userInfo',
  'userConfig',
  'notificationConfig',
  'mcpConfigEditor',
  'securityConfigEditor',
  'keywordHighlightEditor',
  'jumpserverSupport',
  'aliasConfig',
  'k8sClusterConfig',
  'files'
])

export const isDockBackedUserTab = (value: string): boolean => dockBackedUserTabs.has(value) || value.startsWith('plugins:')

export const getMenuForDockBackedUserTab = (currentMenu: string, value: string): string => {
  if (currentMenu === 'database' && isDockBackedUserTab(value)) {
    return 'workspace'
  }

  return currentMenu
}

interface DockPanelLike {
  params?: Record<string, any>
}

export const getDockTerminalTabId = (panel: DockPanelLike | null | undefined): string | null => {
  const params = panel?.params
  const panelType = params?.type || params?.data?.type
  if ((panelType !== 'term' && panelType !== 'ssh') || typeof params?.id !== 'string') {
    return null
  }

  return params.id
}

/**
 * Pick the tab to activate after `removedId` closes: the right neighbor, or the left one
 * when the closed tab was the last. Ids missing from `remainingIds` are skipped.
 */
export const getAdjacentPanelId = (order: string[], removedId: string, remainingIds: string[]): string | undefined => {
  const index = order.indexOf(removedId)
  if (index === -1) {
    return undefined
  }
  const remaining = new Set(remainingIds)
  const right = order.slice(index + 1).find((id) => remaining.has(id))
  const left = order
    .slice(0, index)
    .reverse()
    .find((id) => remaining.has(id))
  return right ?? left
}

/**
 * Dockview activates the most recently used tab when the active tab closes, which looks
 * random to users. Activate the adjacent tab of the same group instead, like browser tabs.
 */
export const activateAdjacentPanelOnClose = (dockApi: DockviewApi): void => {
  // Tab order per group, kept current so the closed tab's former position is still known
  // when onDidRemovePanel fires (the tab is already gone from group.panels by then).
  const panelOrderByGroup = new Map<string, string[]>()
  const snapshot = () => {
    panelOrderByGroup.clear()
    for (const group of dockApi.groups) {
      panelOrderByGroup.set(
        group.id,
        group.panels.map((panel) => panel.id)
      )
    }
  }

  dockApi.onDidAddPanel(snapshot)
  dockApi.onDidMovePanel(snapshot)
  dockApi.onDidRemovePanel((panel) => {
    const group = panel.group
    // The event fires before dockview reopens a tab, so the group still reports the closed tab as active.
    if (group?.activePanel === panel) {
      const nextId = getAdjacentPanelId(
        panelOrderByGroup.get(group.id) ?? [],
        panel.id,
        group.panels.map((item) => item.id)
      )
      if (nextId) {
        // Run after dockview finishes its own MRU activation so this choice wins.
        queueMicrotask(() => {
          const next = dockApi.getPanel(nextId)
          if (next && next.group.activePanel !== next) {
            next.api.setActive()
          }
        })
      }
    }
    snapshot()
  })
  snapshot()
}
