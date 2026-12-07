import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock markdownRenderer to prevent monaco-editor from loading in jsdom
vi.mock('../../components/format/markdownRenderer.vue', () => ({ default: {} }))

import { ref } from 'vue'

vi.mock('vue', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue')>()
  return {
    ...actual,
    onMounted: vi.fn((cb) => cb()),
    onUnmounted: vi.fn()
  }
})
import { useContext } from '../useContext'
import { useHostState } from '../useHostState'
import type { Host, HostOption } from '../../types'
import type { ContentPart } from '@shared/WebviewMessage'
import eventBus from '@/utils/eventBus'
import { Notice } from '@/views/components/Notice/index'

// Create shared refs for state
const hosts = ref<Host[]>([])
const chatTypeValue = ref('agent')
const autoUpdateHost = ref(true)
const chatInputParts = ref<ContentPart[]>([])
const currentChatId = ref('test-tab-id')
const isMessageEditing = ref(false)

// Mock dependencies
vi.mock('../useSessionState', () => ({
  useSessionState: () => ({
    hosts,
    chatTypeValue,
    autoUpdateHost,
    chatInputParts,
    currentChatId,
    isMessageEditing
  })
}))

vi.mock('../useTabManagement', () => ({
  focusChatInput: vi.fn()
}))

vi.mock('@/locales', () => ({
  default: {
    global: {
      t: (key: string) => key
    }
  }
}))

vi.mock('@/utils/eventBus', () => ({
  default: {
    on: vi.fn(),
    off: vi.fn(),
    emit: vi.fn()
  }
}))

vi.mock('@/views/components/Notice/index', () => ({
  Notice: {
    open: vi.fn()
  }
}))

vi.mock('../../LeftTab/utils/types', () => ({
  getBastionHostType: vi.fn((assetType: string | undefined) => {
    if (!assetType) return null
    if (assetType === 'organization') return 'jumpserver'
    if (assetType.startsWith('organization-')) {
      return assetType.substring('organization-'.length)
    }
    return null
  })
}))

describe('useContext', () => {
  const mockHostOption: HostOption = {
    label: 'server1.example.com',
    value: 'host-1',
    key: 'host-1',
    uuid: 'uuid-1',
    connect: 'ssh',
    type: 'personal',
    selectable: true,
    level: 0
  }

  const mockJumpserverOption: HostOption = {
    label: 'Jumpserver 1',
    value: 'js-1',
    key: 'js-1',
    uuid: 'js-uuid-1',
    connect: 'jumpserver',
    type: 'bastion',
    selectable: false,
    level: 0,
    childrenCount: 2
  }

  beforeEach(() => {
    vi.clearAllMocks()
    // Reset shared state
    hosts.value = []
    chatTypeValue.value = 'agent'
    autoUpdateHost.value = true
    chatInputParts.value = []
    // Mock KB APIs used by docs navigation
    window.api = {
      ...(window.api || {}),
      getUserHosts: vi.fn().mockResolvedValue({ data: { personal: [], jumpservers: [] } }),
      kbGetRoot: vi.fn().mockResolvedValue({ root: '/kb' }),
      kbListDir: vi.fn().mockResolvedValue([])
    }
  })

  describe('isHostSelected', () => {
    it('should return true when host is selected by uuid', () => {
      const { isHostSelected } = useContext()

      hosts.value = [{ host: 'server1.example.com', uuid: 'uuid-1', connection: 'ssh' }]

      expect(isHostSelected(mockHostOption)).toBe(true)
    })

    it('should return false when host is not selected', () => {
      const { isHostSelected } = useContext()

      hosts.value = []

      expect(isHostSelected(mockHostOption)).toBe(false)
    })

    it('should not match when uuid is different even if IP is same', () => {
      const { isHostSelected } = useContext()

      // Two hosts with same IP but different UUIDs should be treated as different hosts
      hosts.value = [{ host: 'server1.example.com', uuid: 'different-uuid', connection: 'ssh' }]

      expect(isHostSelected(mockHostOption)).toBe(false)
    })
  })

  describe('onHostClick', () => {
    it('should add host when not selected in agent mode', () => {
      const { onHostClick } = useContext()

      hosts.value = []
      chatTypeValue.value = 'agent'

      onHostClick(mockHostOption)

      expect(hosts.value).toHaveLength(1)
      expect(hosts.value[0].host).toBe('server1.example.com')
      expect(hosts.value[0].uuid).toBe('uuid-1')
    })

    it('should remove host when already selected in agent mode', () => {
      const { onHostClick } = useContext()

      hosts.value = [{ host: 'server1.example.com', uuid: 'uuid-1', connection: 'ssh' }]
      chatTypeValue.value = 'agent'

      onHostClick(mockHostOption)

      expect(hosts.value).toHaveLength(0)
    })

    it('should replace host in cmd mode', () => {
      const { onHostClick } = useContext()

      hosts.value = [{ host: 'old-server', uuid: 'old-uuid', connection: 'ssh' }]
      chatTypeValue.value = 'cmd'

      onHostClick(mockHostOption)

      expect(hosts.value).toHaveLength(1)
      expect(hosts.value[0].host).toBe('server1.example.com')
    })

    it('should add host when five hosts are already selected', () => {
      const { onHostClick } = useContext()

      const newHostOption: HostOption = {
        label: 'newserver.example.com',
        value: 'host-new',
        key: 'host-new',
        uuid: 'uuid-new',
        connect: 'ssh',
        type: 'personal',
        selectable: true,
        level: 0
      }

      hosts.value = [
        { host: 'host1', uuid: 'uuid-1', connection: 'ssh' },
        { host: 'host2', uuid: 'uuid-2', connection: 'ssh' },
        { host: 'host3', uuid: 'uuid-3', connection: 'ssh' },
        { host: 'host4', uuid: 'uuid-4', connection: 'ssh' },
        { host: 'host5', uuid: 'uuid-5', connection: 'ssh' }
      ]
      chatTypeValue.value = 'agent'

      onHostClick(newHostOption)

      expect(hosts.value).toHaveLength(6)
      expect(hosts.value[5].uuid).toBe('uuid-new')
      expect(vi.mocked(Notice.open)).not.toHaveBeenCalled()
    })

    it('should remove localhost when adding non-localhost', () => {
      const { onHostClick } = useContext()

      hosts.value = [{ host: '127.0.0.1', uuid: 'localhost-uuid', connection: 'localhost' }]
      chatTypeValue.value = 'agent'

      onHostClick(mockHostOption)

      expect(hosts.value).toHaveLength(1)
      expect(hosts.value[0].host).toBe('server1.example.com')
      expect(hosts.value.some((h) => h.host === '127.0.0.1')).toBe(false)
    })

    it('should toggle jumpserver expand/collapse', () => {
      const { onHostClick } = useContext()

      onHostClick(mockJumpserverOption)

      // Since jumpserver is not selectable, it should not be added to hosts
      expect(hosts.value).toHaveLength(0)
    })

    it('should set autoUpdateHost to false after selection', () => {
      const { onHostClick } = useContext()

      autoUpdateHost.value = true
      onHostClick(mockHostOption)

      expect(autoUpdateHost.value).toBe(false)
    })

    it('should switch to cmd mode when selecting switch host in agent mode', async () => {
      const { Notice } = await import('@/views/components/Notice')
      const { onHostClick } = useContext()

      const switchHostOption: HostOption = {
        label: 'switch-1',
        value: 'switch-1',
        key: 'switch-1',
        uuid: 'switch-uuid-1',
        connect: 'ssh',
        type: 'personal',
        selectable: true,
        level: 0,
        assetType: 'person-switch-cisco'
      }

      chatTypeValue.value = 'agent'

      onHostClick(switchHostOption)

      expect(chatTypeValue.value).toBe('cmd')
      expect(hosts.value).toHaveLength(1)
      expect(hosts.value[0].assetType).toBe('person-switch-cisco')
      expect(vi.mocked(Notice.open)).toHaveBeenCalledWith(
        expect.objectContaining({
          description: 'ai.switchNotSupportAgent'
        })
      )
    })
  })

  describe('selectAllHosts', () => {
    it('should select every visible host and keep existing selections', () => {
      const { selectAllHosts, hostOptions } = useContext()

      const options: HostOption[] = Array.from({ length: 8 }, (_, i) => ({
        label: `server${i}.example.com`,
        value: `host-${i}`,
        key: `host-${i}`,
        uuid: `uuid-${i}`,
        connect: 'ssh',
        type: 'personal',
        selectable: true,
        level: 0
      }))
      hostOptions.value = [
        {
          key: 'localhost',
          label: '127.0.0.1',
          value: 'localhost',
          uuid: 'localhost',
          connect: 'localhost',
          isLocalHost: true,
          type: 'personal',
          selectable: true,
          level: 0
        },
        ...options
      ]
      hosts.value = [{ host: 'server0.example.com', uuid: 'uuid-0', connection: 'ssh' }]

      selectAllHosts()

      expect(hosts.value.map((h) => h.uuid)).toEqual(options.map((o) => o.uuid))
      expect(vi.mocked(Notice.open)).not.toHaveBeenCalled()
    })
  })

  describe('removeHost', () => {
    it('should remove host by uuid', () => {
      const { removeHost } = useContext()

      const hostToRemove: Host = {
        host: 'server1.example.com',
        uuid: 'uuid-1',
        connection: 'ssh'
      }

      hosts.value = [hostToRemove]
      removeHost(hostToRemove)

      expect(hosts.value).toHaveLength(0)
    })

    it('should not affect other hosts', () => {
      const { removeHost } = useContext()

      const host1: Host = {
        host: 'server1.example.com',
        uuid: 'uuid-1',
        connection: 'ssh'
      }
      const host2: Host = {
        host: 'server2.example.com',
        uuid: 'uuid-2',
        connection: 'ssh'
      }

      hosts.value = [host1, host2]
      removeHost(host1)

      expect(hosts.value).toHaveLength(1)
      expect(hosts.value[0].uuid).toBe('uuid-2')
    })

    it('should set autoUpdateHost to false', () => {
      const { removeHost } = useContext()

      const host: Host = {
        host: 'server1.example.com',
        uuid: 'uuid-1',
        connection: 'ssh'
      }

      hosts.value = [host]
      autoUpdateHost.value = true

      removeHost(host)

      expect(autoUpdateHost.value).toBe(false)
    })
  })

  describe('toggleJumpserverExpand', () => {
    it('should add jumpserver to expanded set when collapsed', () => {
      const { toggleJumpserverExpand } = useContext()

      toggleJumpserverExpand('js-1')

      // Verify that the jumpserver was added to expanded set
      // This is internal state, so we verify through behavior
      toggleJumpserverExpand('js-1')
    })
  })

  describe('host groups', () => {
    const child = (n: number, extra: Record<string, unknown> = {}) => ({
      key: `personal_g${n}`,
      label: `10.0.0.${n}`,
      title: `web-${n}`,
      type: 'personal' as const,
      selectable: true,
      uuid: `g-uuid-${n}`,
      connection: 'person',
      assetType: 'person',
      ...extra
    })

    const groupOption = (children: ReturnType<typeof child>[]): HostOption => ({
      key: 'group_prod',
      label: 'prod',
      value: 'group_prod',
      uuid: 'group_prod',
      connect: '',
      type: 'group',
      selectable: false,
      level: 0,
      children,
      childrenCount: children.length
    })

    it('selects every host of a group and replaces localhost', () => {
      const { toggleGroupSelection, groupSelection } = useContext()
      const group = groupOption([child(1), child(2), child(3)])
      hosts.value = [
        { host: '127.0.0.1', uuid: 'localhost', connection: 'localhost' },
        { host: '10.0.0.2', uuid: 'g-uuid-2', connection: 'person' }
      ]

      expect(groupSelection(group)).toEqual({ selected: 1, total: 3 })
      toggleGroupSelection(group)

      expect(hosts.value.map((h) => h.uuid)).toEqual(['g-uuid-2', 'g-uuid-1', 'g-uuid-3'])
      expect(hosts.value[1]).toEqual({ host: '10.0.0.1', uuid: 'g-uuid-1', connection: 'person', organizationUuid: undefined, assetType: 'person' })
      expect(groupSelection(group)).toEqual({ selected: 3, total: 3 })
      expect(autoUpdateHost.value).toBe(false)
    })

    it('deselects the group when all of its hosts are selected, keeping other hosts', () => {
      const { toggleGroupSelection } = useContext()
      const group = groupOption([child(1), child(2)])
      hosts.value = [
        { host: 'other', uuid: 'uuid-other', connection: 'person' },
        { host: '10.0.0.1', uuid: 'g-uuid-1', connection: 'person' },
        { host: '10.0.0.2', uuid: 'g-uuid-2', connection: 'person' }
      ]

      toggleGroupSelection(group)

      expect(hosts.value.map((h) => h.uuid)).toEqual(['uuid-other'])
    })

    it('leaves switches and unselectable children out of a group selection', () => {
      const { toggleGroupSelection, groupSelection } = useContext()
      const group = groupOption([child(1), child(2, { assetType: 'person-switch-cisco' }), child(3, { selectable: false })])

      expect(groupSelection(group)).toEqual({ selected: 0, total: 1 })
      toggleGroupSelection(group)

      expect(hosts.value.map((h) => h.uuid)).toEqual(['g-uuid-1'])
    })

    it('ignores group selection outside agent mode and for groups without hosts', () => {
      const { toggleGroupSelection } = useContext()

      toggleGroupSelection({ ...groupOption([]), children: undefined })
      expect(hosts.value).toEqual([])

      chatTypeValue.value = 'cmd'
      toggleGroupSelection(groupOption([child(1)]))
      expect(hosts.value).toEqual([])
    })

    it('select all covers hosts inside collapsed groups', () => {
      const { selectAllHosts, allVisibleHostsSelected, hostOptions, filteredHostOptions } = useContext()
      hostOptions.value = [mockHostOption, groupOption([child(1), child(2)])]

      // The group is collapsed, so only its header row is listed
      expect(filteredHostOptions.value.map((o) => o.key)).toEqual(['host-1', 'group_prod'])
      expect(allVisibleHostsSelected.value).toBe(false)

      selectAllHosts()

      expect(hosts.value.map((h) => h.uuid)).toEqual(['uuid-1', 'g-uuid-1', 'g-uuid-2'])
      expect(allVisibleHostsSelected.value).toBe(true)
    })

    it('select all takes a host once when it sits in a folder and under its bastion', () => {
      const { selectAllHosts, allVisibleHostsSelected, hostOptions, toggleJumpserverExpand } = useContext()
      const bastionChild = child(1, { type: 'bastion_child' as const, organizationUuid: 'b1' })
      hostOptions.value = [
        { ...groupOption([{ ...bastionChild, key: 'folder_f1_g1' }]), key: 'folder_f1', value: 'folder_f1' },
        { ...mockJumpserverOption, children: [bastionChild, child(2)], childrenCount: 2 }
      ]
      // The rows of an expanded group are already covered by the group itself
      toggleJumpserverExpand('js-1')

      selectAllHosts()

      expect(hosts.value.map((h) => h.uuid)).toEqual(['g-uuid-1', 'g-uuid-2'])
      expect(allVisibleHostsSelected.value).toBe(true)
    })

    it('lists the children of an expanded group and toggles it from a row click', () => {
      const { onHostClick, hostOptions, filteredHostOptions } = useContext()
      const group = groupOption([child(1), child(2)])
      hostOptions.value = [group]

      onHostClick(group)

      expect(filteredHostOptions.value.map((o) => [o.key, o.level])).toEqual([
        ['group_prod', 0],
        ['personal_g1', 1],
        ['personal_g2', 1]
      ])
      expect(filteredHostOptions.value[0].expanded).toBe(true)
      expect(filteredHostOptions.value[1].assetType).toBe('person')
      expect(hosts.value).toEqual([])
    })

    it('narrows a group to its matching hosts while searching, or shows all when the group name matches', () => {
      const { hostOptions, filteredHostOptions, searchValue, toggleGroupSelection } = useContext()
      hostOptions.value = [mockHostOption, groupOption([child(1), child(2)])]

      searchValue.value = 'web-2'
      expect(filteredHostOptions.value.map((o) => o.key)).toEqual(['group_prod', 'personal_g2'])
      expect(filteredHostOptions.value[0].childrenCount).toBe(1)

      // Selecting the group while searching only takes the hosts shown
      toggleGroupSelection(filteredHostOptions.value[0])
      expect(hosts.value.map((h) => h.uuid)).toEqual(['g-uuid-2'])

      searchValue.value = 'PROD'
      expect(filteredHostOptions.value.map((o) => o.key)).toEqual(['group_prod', 'personal_g1', 'personal_g2'])

      searchValue.value = 'server1'
      expect(filteredHostOptions.value.map((o) => o.key)).toEqual(['host-1'])
    })

    it('names the favorites groups in the language of the app', async () => {
      const { fetchHostOptions, hostOptions } = useContext()
      vi.mocked(window.api.getUserHosts).mockResolvedValue({
        data: { personal: [], jumpservers: [], favorites: [child(1), child(2, { type: 'bastion_child' as const })] }
      })

      await fetchHostOptions('')

      expect(hostOptions.value.map((o) => [o.key, o.title, o.label])).toEqual([
        ['localhost', 'ai.localhost', '127.0.0.1'],
        ['favorites_personal', 'common.favoriteBar', 'personal.personal'],
        ['favorites_bastion', 'common.favoriteBar', 'personal.enterprise']
      ])
    })

    it('opens groups by default only while the list is short', async () => {
      const { fetchHostOptions, filteredHostOptions } = useContext()
      const personal = (count: number) => Array.from({ length: count }, (_, i) => child(i + 1, { groupName: 'prod' }))

      vi.mocked(window.api.getUserHosts).mockResolvedValue({ data: { personal: personal(3), jumpservers: [] } })
      await fetchHostOptions('')
      expect(window.api.getUserHosts).toHaveBeenCalledWith('', 500)
      expect(filteredHostOptions.value.map((o) => o.key)).toEqual(['localhost', 'group_prod', 'personal_g1', 'personal_g2', 'personal_g3'])

      vi.mocked(window.api.getUserHosts).mockResolvedValue({ data: { personal: personal(20), jumpservers: [] } })
      await fetchHostOptions('')
      expect(filteredHostOptions.value.map((o) => o.key)).toEqual(['localhost', 'group_prod'])
      expect(filteredHostOptions.value[1].childrenCount).toBe(20)
    })
  })

  describe('getCurentTabAssetInfo', () => {
    it('should return asset info for current tab', async () => {
      const { getCurentTabAssetInfo } = useHostState()
      const mockAssetInfo = {
        uuid: 'asset-1',
        title: 'Test Server',
        ip: '192.168.1.1',
        organizationId: 'personal',
        connection: 'personal'
      }

      // Mock eventBus to return asset info directly (not wrapped)
      vi.mocked(eventBus.on).mockImplementation((event: string, handler: any) => {
        if (event === 'assetInfoResult') {
          setTimeout(() => {
            handler(mockAssetInfo)
          }, 10)
        }
      })

      const result = await getCurentTabAssetInfo()

      expect(result).toEqual(mockAssetInfo)
      expect(eventBus.emit).toHaveBeenCalledWith('getActiveTabAssetInfo')
    })

    it('should handle timeout when getting asset info', async () => {
      // Enable fake timers to speed up timeout test
      vi.useFakeTimers()

      const { getCurentTabAssetInfo } = useHostState()

      // Don't trigger the callback to simulate timeout
      vi.mocked(eventBus.on).mockImplementation(() => {})

      // Start the async operation
      const resultPromise = getCurentTabAssetInfo()

      vi.advanceTimersToNextTimer()

      // The function should return null on timeout due to error handling
      const result = await resultPromise

      expect(result).toBeNull()

      // Restore real timers
      vi.useRealTimers()
    })

    it('should set connection type based on organizationId', async () => {
      const { getCurentTabAssetInfo } = useHostState()
      const mockAssetInfo = {
        uuid: 'asset-1',
        title: 'Test Server',
        ip: '192.168.1.1',
        organizationId: 'org-123',
        assetType: 'organization',
        connection: undefined
      }

      vi.mocked(eventBus.on).mockImplementation((event: string, handler: any) => {
        if (event === 'assetInfoResult') {
          setTimeout(() => {
            handler(mockAssetInfo)
          }, 10)
        }
      })

      const result = await getCurentTabAssetInfo()

      expect(result?.connection).toBe('jumpserver')
    })
  })

  describe('onHostClick with @ handling', () => {
    it('should remove trailing @ when host is selected', () => {
      const { onHostClick } = useContext()

      chatInputParts.value = [{ type: 'text', text: 'hello @' }]
      chatTypeValue.value = 'agent'

      onHostClick(mockHostOption)

      expect(chatInputParts.value).toEqual([{ type: 'text', text: 'hello ' }])
      expect(hosts.value).toHaveLength(1)
    })

    it('should not modify input if no trailing @ when host is selected', () => {
      const { onHostClick } = useContext()

      chatInputParts.value = [{ type: 'text', text: 'hello world' }]
      chatTypeValue.value = 'agent'

      onHostClick(mockHostOption)

      expect(chatInputParts.value).toEqual([{ type: 'text', text: 'hello world' }])
      expect(hosts.value).toHaveLength(1)
    })

    it('should remove @ even with just @', () => {
      const { onHostClick } = useContext()

      chatInputParts.value = [{ type: 'text', text: '@' }]
      chatTypeValue.value = 'agent'

      onHostClick(mockHostOption)

      expect(chatInputParts.value).toEqual([])
      expect(hosts.value).toHaveLength(1)
    })
  })

  describe('handleAddContextClick', () => {
    it('should show host select popup', () => {
      const { handleAddContextClick, showContextPopup } = useContext()

      handleAddContextClick()

      expect(showContextPopup.value).toBe(true)
    })
  })

  describe('docs navigation', () => {
    it('should enter directory instead of selecting it', async () => {
      const { fetchDocsOptions, onDocClick, docsOptions } = useContext()

      vi.mocked(window.api.kbListDir).mockResolvedValueOnce([{ name: 'dirA', relPath: 'dirA', type: 'dir' }])
      await fetchDocsOptions('')

      vi.mocked(window.api.kbListDir).mockResolvedValueOnce([{ name: 'fileA.md', relPath: 'dirA/fileA.md', type: 'file' }])
      await onDocClick(docsOptions.value[0])

      expect(window.api.kbListDir).toHaveBeenLastCalledWith('dirA')
      expect(docsOptions.value[0].name).toBe('fileA.md')
      expect(docsOptions.value[0].type).toBe('file')
    })

    it('should go back to parent directory', async () => {
      const { goToLevel2, onDocClick, goBack, docsOptions } = useContext()

      vi.mocked(window.api.kbListDir).mockResolvedValueOnce([{ name: 'dirA', relPath: 'dirA', type: 'dir' }])
      await goToLevel2('docs')

      vi.mocked(window.api.kbListDir).mockResolvedValueOnce([{ name: 'fileA.md', relPath: 'dirA/fileA.md', type: 'file' }])
      await onDocClick(docsOptions.value[0])

      vi.mocked(window.api.kbListDir).mockResolvedValueOnce([
        { name: 'dirA', relPath: 'dirA', type: 'dir' },
        { name: 'dirB', relPath: 'dirB', type: 'dir' }
      ])
      await goBack()

      expect(window.api.kbListDir).toHaveBeenLastCalledWith('')
      expect(docsOptions.value).toHaveLength(2)
    })
  })

  describe('kb add doc to chat', () => {
    it('should insert doc chip when kbAddDocToChat emitted with single doc array', async () => {
      const handlers = new Map<string, (payload: any) => Promise<void> | void>()
      vi.mocked(eventBus.on).mockImplementation((event: string, handler: any) => {
        handlers.set(event, handler)
      })

      const focusInput = vi.fn()
      const { setChipInsertHandler } = useContext({ focusInput })
      const handler = vi.fn()
      setChipInsertHandler(handler)

      const eventHandler = handlers.get('kbAddDocToChat')
      await eventHandler?.([{ relPath: 'docs/guide.md', name: 'guide.md' }])

      expect(window.api.kbGetRoot).toHaveBeenCalled()
      expect(handler).toHaveBeenCalledWith('doc', { absPath: '/kb/docs/guide.md', name: 'guide.md', type: 'file' }, 'guide.md')
      expect(focusInput).toHaveBeenCalled()
    })

    it('should insert multiple doc chips when kbAddDocToChat emitted with array', async () => {
      const handlers = new Map<string, (payload: any) => Promise<void> | void>()
      vi.mocked(eventBus.on).mockImplementation((event: string, handler: any) => {
        handlers.set(event, handler)
      })

      const focusInput = vi.fn()
      const { setChipInsertHandler } = useContext({ focusInput })
      const handler = vi.fn()
      setChipInsertHandler(handler)

      const eventHandler = handlers.get('kbAddDocToChat')
      await eventHandler?.([
        { relPath: 'docs/guide.md', name: 'guide.md' },
        { relPath: 'docs/api.md', name: 'api.md' }
      ])

      expect(handler).toHaveBeenCalledTimes(2)
      expect(handler).toHaveBeenCalledWith('doc', { absPath: '/kb/docs/guide.md', name: 'guide.md', type: 'file' }, 'guide.md')
      expect(handler).toHaveBeenCalledWith('doc', { absPath: '/kb/docs/api.md', name: 'api.md', type: 'file' }, 'api.md')
      expect(focusInput).toHaveBeenCalledTimes(1)
    })
  })

  describe('duplicate selections', () => {
    it('should not insert duplicate doc and should close popup', async () => {
      const { handleAddContextClick, onDocClick, setChipInsertHandler, showContextPopup } = useContext()
      const handler = vi.fn()
      setChipInsertHandler(handler)

      const doc = { name: 'Doc A', absPath: '/kb/doc-a.md', type: 'file' } as const
      chatInputParts.value = [{ type: 'chip', chipType: 'doc', ref: { absPath: doc.absPath, name: doc.name, type: doc.type } }]

      handleAddContextClick()
      expect(showContextPopup.value).toBe(true)

      await onDocClick(doc)

      expect(handler).not.toHaveBeenCalled()
      expect(showContextPopup.value).toBe(false)
    })

    it('should not insert duplicate chat and should close popup', async () => {
      const { handleAddContextClick, onChatClick, setChipInsertHandler, showContextPopup } = useContext()
      const handler = vi.fn()
      setChipInsertHandler(handler)

      const chat = { id: 'chat-1', title: 'Chat 1', ts: 0 } as const
      chatInputParts.value = [{ type: 'chip', chipType: 'chat', ref: { taskId: chat.id, title: chat.title } }]

      handleAddContextClick()
      expect(showContextPopup.value).toBe(true)

      await onChatClick(chat)

      expect(handler).not.toHaveBeenCalled()
      expect(showContextPopup.value).toBe(false)
    })
  })

  describe('kb add image to chat', () => {
    it('should insert image when kbAddImageToChat emitted in create mode', async () => {
      const handlers = new Map<string, (payload: any) => void>()
      vi.mocked(eventBus.on).mockImplementation((event: string, handler: any) => {
        handlers.set(event, handler)
      })

      const focusInput = vi.fn()
      const { setImageInsertHandler } = useContext({ focusInput, mode: 'create' })
      const imageHandler = vi.fn()
      setImageInsertHandler(imageHandler)

      isMessageEditing.value = false
      const eventHandler = handlers.get('kbAddImageToChat')
      eventHandler?.({ mediaType: 'image/png', data: 'base64data' })

      expect(imageHandler).toHaveBeenCalledWith({
        type: 'image',
        mediaType: 'image/png',
        data: 'base64data'
      })
      expect(focusInput).toHaveBeenCalled()
    })

    it('should not handle image event in create mode when message is being edited', async () => {
      const handlers = new Map<string, (payload: any) => void>()
      vi.mocked(eventBus.on).mockImplementation((event: string, handler: any) => {
        handlers.set(event, handler)
      })

      const focusInput = vi.fn()
      const { setImageInsertHandler } = useContext({ focusInput, mode: 'create' })
      const imageHandler = vi.fn()
      setImageInsertHandler(imageHandler)

      isMessageEditing.value = true
      const eventHandler = handlers.get('kbAddImageToChat')
      eventHandler?.({ mediaType: 'image/png', data: 'base64data' })

      expect(imageHandler).not.toHaveBeenCalled()
      expect(focusInput).not.toHaveBeenCalled()
    })

    it('should handle image event in edit mode when message is being edited', async () => {
      const handlers = new Map<string, (payload: any) => void>()
      vi.mocked(eventBus.on).mockImplementation((event: string, handler: any) => {
        handlers.set(event, handler)
      })

      const focusInput = vi.fn()
      const { setImageInsertHandler } = useContext({ focusInput, mode: 'edit' })
      const imageHandler = vi.fn()
      setImageInsertHandler(imageHandler)

      isMessageEditing.value = true
      const eventHandler = handlers.get('kbAddImageToChat')
      eventHandler?.({ mediaType: 'image/jpeg', data: 'jpegdata' })

      expect(imageHandler).toHaveBeenCalledWith({
        type: 'image',
        mediaType: 'image/jpeg',
        data: 'jpegdata'
      })
      expect(focusInput).toHaveBeenCalled()
    })

    it('should not handle image event in edit mode when no message is being edited', async () => {
      const handlers = new Map<string, (payload: any) => void>()
      vi.mocked(eventBus.on).mockImplementation((event: string, handler: any) => {
        handlers.set(event, handler)
      })

      const focusInput = vi.fn()
      const { setImageInsertHandler } = useContext({ focusInput, mode: 'edit' })
      const imageHandler = vi.fn()
      setImageInsertHandler(imageHandler)

      isMessageEditing.value = false
      const eventHandler = handlers.get('kbAddImageToChat')
      eventHandler?.({ mediaType: 'image/png', data: 'base64data' })

      expect(imageHandler).not.toHaveBeenCalled()
      expect(focusInput).not.toHaveBeenCalled()
    })

    it('should not insert image when handler is not set', async () => {
      const handlers = new Map<string, (payload: any) => void>()
      vi.mocked(eventBus.on).mockImplementation((event: string, handler: any) => {
        handlers.set(event, handler)
      })

      const focusInput = vi.fn()
      useContext({ focusInput, mode: 'create' })

      isMessageEditing.value = false
      const eventHandler = handlers.get('kbAddImageToChat')
      eventHandler?.({ mediaType: 'image/png', data: 'base64data' })

      expect(focusInput).not.toHaveBeenCalled()
    })
  })

  describe('shouldHandleKbEvent routing', () => {
    it('should handle doc event in create mode when not editing', async () => {
      const handlers = new Map<string, (payload: any) => Promise<void> | void>()
      vi.mocked(eventBus.on).mockImplementation((event: string, handler: any) => {
        handlers.set(event, handler)
      })

      const focusInput = vi.fn()
      const { setChipInsertHandler } = useContext({ focusInput, mode: 'create' })
      const handler = vi.fn()
      setChipInsertHandler(handler)

      isMessageEditing.value = false
      const eventHandler = handlers.get('kbAddDocToChat')
      await eventHandler?.([{ relPath: 'docs/test.md', name: 'test.md' }])

      expect(handler).toHaveBeenCalled()
    })

    it('should not handle doc event in create mode when editing', async () => {
      const handlers = new Map<string, (payload: any) => Promise<void> | void>()
      vi.mocked(eventBus.on).mockImplementation((event: string, handler: any) => {
        handlers.set(event, handler)
      })

      const focusInput = vi.fn()
      const { setChipInsertHandler } = useContext({ focusInput, mode: 'create' })
      const handler = vi.fn()
      setChipInsertHandler(handler)

      isMessageEditing.value = true
      const eventHandler = handlers.get('kbAddDocToChat')
      await eventHandler?.([{ relPath: 'docs/test.md', name: 'test.md' }])

      expect(handler).not.toHaveBeenCalled()
    })

    it('should handle doc event in edit mode when editing', async () => {
      const handlers = new Map<string, (payload: any) => Promise<void> | void>()
      vi.mocked(eventBus.on).mockImplementation((event: string, handler: any) => {
        handlers.set(event, handler)
      })

      const focusInput = vi.fn()
      const { setChipInsertHandler } = useContext({ focusInput, mode: 'edit' })
      const handler = vi.fn()
      setChipInsertHandler(handler)

      isMessageEditing.value = true
      const eventHandler = handlers.get('kbAddDocToChat')
      await eventHandler?.([{ relPath: 'docs/test.md', name: 'test.md' }])

      expect(handler).toHaveBeenCalled()
    })
  })
})
