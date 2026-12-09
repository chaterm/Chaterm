import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { Modal, message } from 'ant-design-vue'
import Workspace from '../index.vue'

const { mockEventBus, mockApi } = vi.hoisted(() => ({
  mockEventBus: {
    on: vi.fn(),
    off: vi.fn(),
    emit: vi.fn(),
    emitAsync: vi.fn()
  },
  mockApi: {
    getLocalAssetRoute: vi.fn(async () => ({
      data: {
        routers: [{ key: 'group', title: 'Group', children: [{ key: 'host', title: 'Host', ip: '10.0.0.1' }] }]
      }
    })),
    getShellsLocal: vi.fn(async () => null),
    getCustomFolders: vi.fn(async () => ({ data: [] })),
    removeConnectionHistory: vi.fn(async () => ({ data: { message: 'success', changes: 1 } })),
    deleteAsset: vi.fn(async () => ({ data: { message: 'success' } })),
    updateLocalAssetLabel: vi.fn(async () => ({ data: { message: 'success' } })),
    updateOrganizationAssetComment: vi.fn(async () => ({ data: { message: 'success' } }))
  }
}))

vi.mock('@/utils/eventBus', () => ({
  default: mockEventBus
}))

vi.mock('@/services/userConfigStoreService', () => ({
  userConfigStore: {
    getConfig: vi.fn(async () => ({})),
    saveConfig: vi.fn(async () => undefined)
  }
}))

vi.mock('../../LeftTab/components/refreshOrganizationAssets', () => ({
  refreshOrganizationAssetFromWorkspace: vi.fn()
}))

vi.mock('../../LeftTab/utils/types', () => ({
  isOrganizationAsset: vi.fn(() => false),
  isSwitch: (assetType?: string) => assetType?.startsWith('person-switch-') ?? false
}))

const treeStub = {
  template: '<div class="workspace-tree-stub" />'
}

describe('Workspace tree search rendering', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    ;(window as any).api = mockApi
  })

  it('remounts the active tree after a search returns no results', async () => {
    const wrapper = mount(Workspace, {
      global: {
        stubs: {
          'a-tree': treeStub,
          'a-tabs': true,
          'a-tab-pane': true,
          'a-input': true,
          'a-button': true,
          'a-tooltip': true,
          'a-dropdown': true,
          'a-menu': true,
          'a-menu-item': true,
          'a-popconfirm': true
        }
      }
    })

    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await nextTick()

    expect(wrapper.findAll('.workspace-tree-stub')).toHaveLength(1)

    const vm = wrapper.vm as any
    vm.searchValue = '  no-such-host  '
    vm.onSearchInput()
    expect(vm.searchValue).toBe('no-such-host')
    await new Promise((resolve) => setTimeout(resolve, 350))
    await nextTick()
    expect(wrapper.findAll('.workspace-tree-stub')).toHaveLength(0)

    vm.searchValue = ''
    vm.onSearchInput()
    await new Promise((resolve) => setTimeout(resolve, 350))
    await nextTick()
    expect(wrapper.findAll('.workspace-tree-stub')).toHaveLength(1)

    vm.enterpriseData = [{ key: 'organization', title: 'Organization', children: [] }]
    await nextTick()
    expect(wrapper.findAll('.workspace-tree-stub')).toHaveLength(2)

    vm.enterpriseData = []
    await nextTick()
    expect(wrapper.findAll('.workspace-tree-stub')).toHaveLength(1)

    const recentConnection = {
      key: 'recent_uuid-123_10.0.0.1_root',
      title: 'Recent host',
      uuid: 'uuid-123',
      ip: '10.0.0.1',
      username: 'root',
      asset_type: 'person',
      organizationId: 'personal',
      isRecentConnection: true
    }
    vm.contextMenuData = recentConnection
    await vm.handleContextMenuAction('removeRecentConnection')
    expect(mockApi.removeConnectionHistory).toHaveBeenCalledWith({
      assetUuid: 'uuid-123',
      assetIp: '10.0.0.1',
      assetUsername: 'root',
      assetType: 'person',
      organizationId: 'personal'
    })

    wrapper.unmount()
  })

  it('copies the displayed hostname or IP from the context menu', async () => {
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(globalThis.navigator, 'clipboard', { value: { writeText }, configurable: true })

    const wrapper = mount(Workspace, {
      global: {
        stubs: {
          'a-tree': treeStub,
          'a-tabs': true,
          'a-tab-pane': true,
          'a-input': true,
          'a-button': true,
          'a-tooltip': true,
          'a-dropdown': true,
          'a-menu': true,
          'a-menu-item': true,
          'a-popconfirm': true
        }
      }
    })
    await nextTick()

    const vm = wrapper.vm as any
    const host = { key: 'host', title: 'web-01', ip: '10.0.0.1' }

    // Copy option is offered for host nodes but not for folders
    expect(vm.hasContextMenu(host)).toBe(true)
    vm.handleContextMenu(new MouseEvent('contextmenu', { clientX: 10, clientY: 10 }), host)
    await nextTick()
    // Host nodes without other options show only the copy item
    const menuItems = wrapper.findAll('.context-menu-item')
    expect(menuItems).toHaveLength(1)

    await menuItems[0].trigger('click')
    await nextTick()
    expect(writeText).toHaveBeenLastCalledWith('web-01')

    expect(menuItems[0].text()).toMatch(/复制主机名|Copy Hostname/)

    vm.showIpMode = true
    vm.handleContextMenu(new MouseEvent('contextmenu', { clientX: 10, clientY: 10 }), host)
    await nextTick()
    expect(wrapper.find('.context-menu-item').text()).toMatch(/复制IP|Copy IP/)
    await vm.handleContextMenuAction('copy')
    expect(writeText).toHaveBeenLastCalledWith('10.0.0.1')

    // IP mode falls back to the hostname for hosts without an IP
    const hostWithoutIp = { key: 'host-no-ip', title: 'web-02' }
    vm.handleContextMenu(new MouseEvent('contextmenu', { clientX: 10, clientY: 10 }), hostWithoutIp)
    await nextTick()
    expect(wrapper.find('.context-menu-item').text()).toMatch(/复制主机名|Copy Hostname/)

    // Folder nodes get no copy item
    const folder = { key: 'folder_1', title: 'Folder', asset_type: 'custom_folder', children: [] }
    vm.handleContextMenu(new MouseEvent('contextmenu', { clientX: 10, clientY: 10 }), folder)
    await nextTick()
    expect(wrapper.findAll('.context-menu-item').some((item) => /复制|Copy/.test(item.text()))).toBe(false)

    writeText.mockRejectedValueOnce(new Error('denied'))
    vm.contextMenuData = host
    await vm.handleContextMenuAction('copy')
    expect(writeText).toHaveBeenCalledTimes(3)

    expect(vm.hasContextMenu({ key: 'group', title: 'Group', children: [] })).toBe(false)

    wrapper.unmount()
  })

  it('offers direct hosts a delete action and deletes after confirmation', async () => {
    const wrapper = mount(Workspace, {
      global: {
        stubs: {
          'a-tree': treeStub,
          'a-tabs': true,
          'a-tab-pane': true,
          'a-input': true,
          'a-button': true,
          'a-tooltip': true,
          'a-dropdown': true,
          'a-menu': true,
          'a-menu-item': true,
          'a-popconfirm': true
        }
      }
    })
    await nextTick()

    const directHost = {
      key: 'host-1',
      title: 'web-01',
      uuid: 'asset-1',
      ip: '10.0.0.1',
      asset_type: 'person',
      organizationId: 'personal'
    }
    const vm = wrapper.vm as any
    let confirmOptions: any
    const confirmSpy = vi.spyOn(Modal, 'confirm').mockImplementation((options: any) => {
      confirmOptions = options
      return {} as any
    })

    vm.handleContextMenu(new MouseEvent('contextmenu', { clientX: 10, clientY: 10 }), directHost)
    await nextTick()
    const menuItems = wrapper.findAll('.context-menu-item')
    expect(menuItems).toHaveLength(5)
    expect(menuItems.some((item) => /删除|Delete/.test(item.text()))).toBe(true)
    expect(menuItems.some((item) => /重命名|Rename/.test(item.text()))).toBe(true)

    vm.contextMenuData = directHost
    await vm.handleContextMenuAction('deleteHost')
    expect(confirmSpy).toHaveBeenCalledOnce()
    await confirmOptions.onOk()

    expect(mockApi.deleteAsset).toHaveBeenCalledWith({ uuid: 'asset-1' })
    expect(mockEventBus.emit).toHaveBeenCalledWith('LocalAssetMenu')
    confirmSpy.mockRestore()
    wrapper.unmount()
  })

  it('counts every rendered direct host item when flipping the context menu above the cursor', async () => {
    const wrapper = mount(Workspace, {
      global: {
        stubs: {
          'a-tree': treeStub,
          'a-tabs': true,
          'a-tab-pane': true,
          'a-input': true,
          'a-button': true,
          'a-tooltip': true,
          'a-dropdown': true,
          'a-menu': true,
          'a-menu-item': true,
          'a-popconfirm': true
        }
      }
    })
    await nextTick()

    const directHost = {
      key: 'host-1',
      title: 'web-01',
      uuid: 'asset-1',
      ip: '10.0.0.1',
      asset_type: 'person',
      organizationId: 'personal'
    }
    const vm = wrapper.vm as any
    const originalHeight = window.innerHeight
    // 180 + (10 + 5 * 29) overflows a 330px viewport, while 180 + (10 + 4 * 29) would still fit
    Object.defineProperty(window, 'innerHeight', { value: 330, configurable: true, writable: true })

    try {
      vm.handleContextMenu(new MouseEvent('contextmenu', { clientX: 10, clientY: 180 }), directHost)
      await nextTick()

      const renderedItems = wrapper.findAll('.context-menu-item').length
      expect(renderedItems).toBe(5)
      expect(vm.contextMenuStyle.top).toBe(`${180 - (10 + renderedItems * 29)}px`)
    } finally {
      Object.defineProperty(window, 'innerHeight', { value: originalHeight, configurable: true, writable: true })
      wrapper.unmount()
    }
  })

  it('closes the context menu on Escape and on a right-click elsewhere', async () => {
    const wrapper = mount(Workspace, {
      global: {
        stubs: {
          'a-tree': treeStub,
          'a-tabs': true,
          'a-tab-pane': true,
          'a-input': true,
          'a-button': true,
          'a-tooltip': true,
          'a-dropdown': true,
          'a-menu': true,
          'a-menu-item': true,
          'a-popconfirm': true
        }
      }
    })
    await nextTick()
    const vm = wrapper.vm as any
    const directHost = { key: 'host-1', title: 'web-01', uuid: 'asset-1', ip: '10.0.0.1', asset_type: 'person', organizationId: 'personal' }
    const open = () => vm.handleContextMenu(new MouseEvent('contextmenu', { clientX: 10, clientY: 10 }), directHost)

    open()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }))
    expect(vm.contextMenuVisible).toBe(true)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(vm.contextMenuVisible).toBe(false)

    open()
    document.dispatchEvent(new MouseEvent('contextmenu'))
    expect(vm.contextMenuVisible).toBe(false)

    wrapper.unmount()
  })

  describe('inline editing', () => {
    const focus = vi.fn()
    const select = vi.fn()
    const inputStub = {
      props: ['value'],
      template: '<input class="input-stub" :value="value" @input="$emit(\'update:value\', $event.target.value)" />',
      setup: (_: unknown, { expose }: { expose: (api: Record<string, unknown>) => void }) => expose({ focus, select })
    }
    const slotTreeStub = {
      props: ['treeData'],
      template:
        '<div class="slot-tree"><div v-for="node in treeData" :key="node.key"><slot name="title" :title="node.title" :data-ref="node" /></div></div>'
    }
    const mountWorkspace = () =>
      mount(Workspace, {
        global: {
          stubs: {
            'a-tree': slotTreeStub,
            'a-input': inputStub,
            'a-tabs': true,
            'a-tab-pane': true,
            'a-button': true,
            'a-tooltip': true,
            'a-dropdown': true,
            'a-menu': true,
            'a-menu-item': true,
            'a-popconfirm': true
          }
        }
      })
    const directHost = {
      key: 'host-1',
      title: 'web-01',
      uuid: 'asset-1',
      ip: '10.0.0.1',
      asset_type: 'person',
      organizationId: 'personal'
    }

    beforeEach(() => {
      focus.mockClear()
      select.mockClear()
    })

    it('renames a direct host inline and refreshes the asset menu', async () => {
      const wrapper = mountWorkspace()
      // Let the initial asset load settle so it cannot overwrite the tree below
      await new Promise((resolve) => setTimeout(resolve, 0))
      await nextTick()
      const vm = wrapper.vm as any
      vm.assetTreeData = [directHost]
      await nextTick()

      vm.handleContextMenu(new MouseEvent('contextmenu', { clientX: 10, clientY: 10 }), directHost)
      await nextTick()
      const renameItem = wrapper.findAll('.context-menu-item').find((item) => /重命名|Rename/.test(item.text()))
      await renameItem!.trigger('click')
      await nextTick()
      expect(vm.editingNode).toBe('host-1')
      expect(vm.editingTitle).toBe('web-01')
      expect(focus).toHaveBeenCalledOnce()
      expect(select).toHaveBeenCalledOnce()
      expect(wrapper.find('.edit-container').exists()).toBe(true)

      // Enter with an unchanged name leaves edit mode without saving
      await wrapper.find('.edit-container .input-stub').trigger('keydown', { key: 'Enter' })
      await nextTick()
      expect(vm.editingNode).toBeNull()
      expect(mockApi.updateLocalAssetLabel).not.toHaveBeenCalled()

      // Escape cancels
      vm.contextMenuData = directHost
      await vm.handleContextMenuAction('rename')
      await nextTick()
      await wrapper.find('.edit-container .input-stub').setValue('web-02')
      await wrapper.find('.edit-container .input-stub').trigger('keydown', { key: 'Escape' })
      await nextTick()
      expect(vm.editingNode).toBeNull()
      expect(mockApi.updateLocalAssetLabel).not.toHaveBeenCalled()

      // The confirm icon saves the trimmed name and reloads the tree
      vm.contextMenuData = directHost
      await vm.handleContextMenuAction('rename')
      await nextTick()
      await wrapper.find('.edit-container .input-stub').setValue('  web-02  ')
      await wrapper.find('.edit-container .confirm-icon').trigger('click')
      await nextTick()
      expect(mockApi.updateLocalAssetLabel).toHaveBeenCalledWith({ uuid: 'asset-1', label: 'web-02' })
      expect(mockEventBus.emit).toHaveBeenCalledWith('LocalAssetMenu')
      expect(vm.editingNode).toBeNull()

      // The cancel icon leaves edit mode
      vm.contextMenuData = directHost
      await vm.handleContextMenuAction('rename')
      await nextTick()
      await wrapper.find('.edit-container .cancel-icon').trigger('click')
      expect(vm.editingNode).toBeNull()

      wrapper.unmount()
    })

    it('keeps the rename input open and reports a failed save', async () => {
      const errorSpy = vi.spyOn(message, 'error').mockImplementation((() => undefined) as any)
      const wrapper = mountWorkspace()
      await nextTick()
      const vm = wrapper.vm as any

      // A blank name cancels without calling the API
      vm.editingNode = 'host-1'
      vm.editingTitle = '   '
      await vm.saveRename(directHost)
      expect(vm.editingNode).toBeNull()
      expect(mockApi.updateLocalAssetLabel).not.toHaveBeenCalled()

      mockApi.updateLocalAssetLabel.mockResolvedValueOnce({ data: { message: 'failed' } } as any)
      vm.editingNode = 'host-1'
      vm.editingTitle = 'web-02'
      await vm.saveRename(directHost)
      expect(errorSpy).toHaveBeenCalledTimes(1)
      expect(vm.editingNode).toBe('host-1')

      mockApi.updateLocalAssetLabel.mockRejectedValueOnce(new Error('db locked'))
      await vm.saveRename(directHost)
      expect(errorSpy).toHaveBeenCalledTimes(2)
      expect(vm.editingNode).toBe('host-1')
      expect(mockEventBus.emit).not.toHaveBeenCalledWith('LocalAssetMenu')

      errorSpy.mockRestore()
      wrapper.unmount()
    })

    it('focuses the comment input when a bastion host starts editing its comment', async () => {
      const wrapper = mountWorkspace()
      await nextTick()
      const vm = wrapper.vm as any
      const bastionHost = { key: 'org_10.0.0.9_host', title: 'host', ip: '10.0.0.9', comment: 'gpu node', organizationId: 'org-uuid' }
      vm.enterpriseData = [bastionHost]
      await nextTick()

      vm.contextMenuData = bastionHost
      await vm.handleContextMenuAction('comment')
      await nextTick()
      expect(vm.commentNode).toBe('org_10.0.0.9_host')
      expect(vm.editingComment).toBe('gpu node')
      expect(wrapper.find('.comment-edit-container .input-stub').exists()).toBe(true)
      expect(focus).toHaveBeenCalledOnce()

      wrapper.unmount()
    })
    it('shows the folder child count as a bare number', async () => {
      const wrapper = mountWorkspace()
      await new Promise((resolve) => setTimeout(resolve, 0))
      await nextTick()

      expect(wrapper.find('.folder-title-text').text()).toBe('Group')
      expect(wrapper.find('.child-count').text()).toBe('1')

      const vm = wrapper.vm as any
      // custom_folder: skips the organization refresh button, which needs the global $t
      vm.enterpriseData = [{ ...vm.assetTreeData[0], asset_type: 'custom_folder' }]
      vm.company = 'org-1'
      await nextTick()
      expect(wrapper.findAll('.child-count').map((node) => node.text())).toEqual(['1', '1'])

      wrapper.unmount()
    })

    it('picks the host icon from the asset type', async () => {
      const { isOrganizationAsset } = await import('../../LeftTab/utils/types')
      const wrapper = mountWorkspace()
      await new Promise((resolve) => setTimeout(resolve, 0))
      await nextTick()
      const vm = wrapper.vm as any
      vm.assetTreeData = [directHost, { ...directHost, key: 'switch-1', uuid: 'asset-3', asset_type: 'person-switch-cisco' }]
      await nextTick()
      const iconNames = () => wrapper.findAll('.computer-icon').map((icon) => icon.classes().find((name) => name.startsWith('anticon-')))
      expect(iconNames()).toEqual(['anticon-laptop', 'anticon-cluster'])

      vi.mocked(isOrganizationAsset).mockReturnValue(true)
      vm.assetTreeData = [{ ...directHost, asset_type: 'organization' }]
      await nextTick()
      expect(iconNames()).toEqual(['anticon-gateway'])
      vi.mocked(isOrganizationAsset).mockReturnValue(false)

      wrapper.unmount()
    })

    it('marks hosts that have a terminal tab open with a status dot', async () => {
      const wrapper = mountWorkspace()
      await new Promise((resolve) => setTimeout(resolve, 0))
      await nextTick()
      const vm = wrapper.vm as any
      const otherHost = { ...directHost, key: 'host-2', uuid: 'asset-2', ip: '10.0.0.2' }
      vm.assetTreeData = [directHost, otherHost]
      vm.enterpriseData = [directHost]
      await nextTick()
      expect(wrapper.findAll('.host-status-dot')).toHaveLength(0)

      vm.handleAllOpenedHostsResult([{ uuid: 'asset-1', ip: '10.0.0.1' }])
      await nextTick()
      // One dot in the personal tree and one in the enterprise tree; asset-2 has none.
      expect(wrapper.findAll('.host-status-dot')).toHaveLength(2)

      // An unchanged poll result keeps the same set instance, so the tree is not re-rendered.
      const keys = vm.openedHostKeys
      vm.handleAllOpenedHostsResult([{ uuid: 'asset-1', ip: '10.0.0.1' }])
      expect(vm.openedHostKeys).toBe(keys)

      vm.handleAllOpenedHostsResult([])
      await nextTick()
      expect(wrapper.findAll('.host-status-dot')).toHaveLength(0)

      wrapper.unmount()
    })
  })

  it('shows placeholder rows for each tree until its first load settles', async () => {
    // One pending request per tree: personal on mount, enterprise after the workspace switch.
    const resolvers: Array<(value: { data: { routers: unknown[] } }) => void> = []
    const pending = () => new Promise((resolve) => resolvers.push(resolve)) as never
    mockApi.getLocalAssetRoute.mockImplementationOnce(pending).mockImplementationOnce(pending)
    const wrapper = mount(Workspace, {
      global: {
        stubs: {
          'a-tree': treeStub,
          'a-tabs': true,
          'a-tab-pane': true,
          'a-input': true,
          'a-button': true,
          'a-tooltip': true,
          'a-dropdown': true,
          'a-menu': true,
          'a-menu-item': true,
          'a-popconfirm': true
        }
      }
    })
    const settle = async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
      await nextTick()
    }

    await nextTick()
    expect(wrapper.findAll('.skeleton-rows')).toHaveLength(2)

    resolvers[0]({ data: { routers: [] } })
    await settle()
    // The personal tree has settled; the enterprise tree has not been requested yet.
    expect(wrapper.findAll('.skeleton-rows')).toHaveLength(1)

    ;(wrapper.vm as any).companyChange({ key: 'org-1' })
    await nextTick()
    resolvers[1]({ data: { routers: [] } })
    await settle()
    expect(wrapper.find('.skeleton-rows').exists()).toBe(false)

    wrapper.unmount()
  })

  it('remounts the tree on every search instead of letting vc-tree diff the new data', async () => {
    const mounted = vi.fn()
    const wrapper = mount(Workspace, {
      global: {
        stubs: {
          'a-tree': { template: '<div class="workspace-tree-stub" />', mounted },
          'a-tabs': true,
          'a-tab-pane': true,
          'a-input': true,
          'a-button': true,
          'a-tooltip': true,
          'a-dropdown': true,
          'a-menu': true,
          'a-menu-item': true,
          'a-popconfirm': true
        }
      }
    })

    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await nextTick()
    expect(mounted).toHaveBeenCalledTimes(1)

    const vm = wrapper.vm as any
    vm.searchValue = 'host'
    vm.onSearchInput()
    await new Promise((resolve) => setTimeout(resolve, 350))
    await nextTick()
    expect(mounted).toHaveBeenCalledTimes(2)

    vm.searchValue = ''
    vm.onSearchInput()
    await new Promise((resolve) => setTimeout(resolve, 350))
    await nextTick()
    expect(mounted).toHaveBeenCalledTimes(3)
    expect(vm.assetTreeData).toEqual([{ key: 'group', title: 'Group', children: [{ key: 'host', title: 'Host', ip: '10.0.0.1' }] }])

    wrapper.unmount()
  })
})

describe('Workspace search keyboard navigation', () => {
  // The auto stub swallows onKeydown as a prop; a real input forwards it the way vc-input does
  const searchInputStub = {
    emits: ['keydown'],
    template: '<input class="search-input-stub" @keydown="$emit(\'keydown\', $event)" />'
  }
  const scrollSpy = vi.fn()
  const scrollableTreeStub = {
    props: ['treeData'],
    template: '<div class="workspace-tree-stub" />',
    methods: {
      scrollTo(arg: unknown) {
        const keys = (this as any).treeData.map((node: any) => node.key)
        scrollSpy(keys, arg)
      }
    }
  }

  const hostTree = () => [
    { key: 'recent_connections', title: 'Recent', children: [{ key: 'recent_a', title: 'web-01', ip: '10.0.0.1' }] },
    {
      key: 'g1',
      title: 'Group',
      children: [
        { key: 'a', title: 'web-01', ip: '10.0.0.1' },
        { key: 'b', title: 'web-02', ip: '10.0.0.2' }
      ]
    }
  ]

  const mountWorkspace = async () => {
    const wrapper = mount(Workspace, {
      global: {
        stubs: {
          'a-tree': scrollableTreeStub,
          'a-tabs': true,
          'a-tab-pane': true,
          'a-input': searchInputStub,
          'a-button': true,
          'a-tooltip': true,
          'a-dropdown': true,
          'a-menu': true,
          'a-menu-item': true,
          'a-popconfirm': true
        }
      }
    })
    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await nextTick()
    return wrapper
  }

  const press = async (wrapper: ReturnType<typeof mount>, key: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key, cancelable: true, bubbles: true, ...init })
    wrapper.find('.search-input-stub').element.dispatchEvent(event)
    await nextTick()
    return event
  }

  const search = async (wrapper: ReturnType<typeof mount>, value: string) => {
    const vm = wrapper.vm as any
    vm.searchValue = value
    vm.onSearchInput()
    await new Promise((resolve) => setTimeout(resolve, 350))
    await nextTick()
  }

  beforeEach(() => {
    vi.clearAllMocks()
    ;(window as any).api = mockApi
  })

  it('highlights the first match after a search and moves with the arrow keys', async () => {
    const wrapper = await mountWorkspace()
    const vm = wrapper.vm as any
    vm.originalTreeData = hostTree()

    await search(wrapper, 'web')
    expect(vm.selectedKeys).toEqual(['recent_a'])

    const down = await press(wrapper, 'ArrowDown')
    expect(down.defaultPrevented).toBe(true)
    expect(vm.selectedKeys).toEqual(['a'])
    expect(scrollSpy).toHaveBeenLastCalledWith(['recent_connections', 'g1'], { key: 'a' })

    await press(wrapper, 'ArrowDown')
    expect(vm.selectedKeys).toEqual(['b'])

    await press(wrapper, 'ArrowDown')
    expect(vm.selectedKeys).toEqual(['recent_a'])

    await press(wrapper, 'ArrowUp')
    expect(vm.selectedKeys).toEqual(['b'])

    wrapper.unmount()
  })

  it('starts from the first or last host when nothing is highlighted', async () => {
    const wrapper = await mountWorkspace()
    const vm = wrapper.vm as any
    vm.originalTreeData = hostTree()
    await search(wrapper, 'web')

    vm.selectedKeys = []
    await press(wrapper, 'ArrowDown')
    expect(vm.selectedKeys).toEqual(['recent_a'])

    vm.selectedKeys = []
    await press(wrapper, 'ArrowUp')
    expect(vm.selectedKeys).toEqual(['b'])

    wrapper.unmount()
  })

  it('finds hosts by the remark the bastion host holds for them', async () => {
    const wrapper = await mountWorkspace()
    const vm = wrapper.vm as any
    vm.originalTreeData = [
      {
        key: 'jms',
        title: 'JumpServer',
        children: [
          { key: 'a', title: 'server-01', ip: '10.0.0.11', bastionComment: '生产环境数据库 DB01' },
          { key: 'b', title: 'server-02', ip: '10.0.0.12', bastionComment: '测试环境数据库' },
          { key: 'c', title: 'server-03', ip: '10.0.0.13' }
        ]
      }
    ]

    await search(wrapper, '生产')
    expect(vm.assetTreeData[0].children.map((node: any) => node.key)).toEqual(['a'])

    await search(wrapper, 'db01')
    expect(vm.assetTreeData[0].children.map((node: any) => node.key)).toEqual(['a'])

    await search(wrapper, 'server-03')
    expect(vm.assetTreeData[0].children.map((node: any) => node.key)).toEqual(['c'])

    wrapper.unmount()
  })

  it('skips hosts inside collapsed folders', async () => {
    const wrapper = await mountWorkspace()
    const vm = wrapper.vm as any
    vm.originalTreeData = hostTree()
    await search(wrapper, 'web')

    vm.expandedKeys = ['recent_connections']
    vm.selectedKeys = ['recent_a']
    await press(wrapper, 'ArrowDown')
    expect(vm.selectedKeys).toEqual(['recent_a'])

    wrapper.unmount()
  })

  it('connects the highlighted host on Enter', async () => {
    const wrapper = await mountWorkspace()
    const vm = wrapper.vm as any
    vm.originalTreeData = hostTree()
    await search(wrapper, 'web-02')
    expect(vm.selectedKeys).toEqual(['b'])

    const enter = await press(wrapper, 'Enter')
    expect(enter.defaultPrevented).toBe(true)
    expect(wrapper.emitted('currentClickServer')).toHaveLength(1)
    expect(wrapper.emitted('currentClickServer')![0][0]).toMatchObject({ key: 'b', ip: '10.0.0.2' })

    wrapper.unmount()
  })

  it('does not connect on Enter when the highlighted host is not visible', async () => {
    const wrapper = await mountWorkspace()
    const vm = wrapper.vm as any
    vm.originalTreeData = hostTree()
    await search(wrapper, 'web')

    vm.selectedKeys = ['missing']
    await press(wrapper, 'Enter')
    expect(wrapper.emitted('currentClickServer')).toBeUndefined()

    wrapper.unmount()
  })

  it('applies a search still waiting on its debounce before handling the key', async () => {
    const wrapper = await mountWorkspace()
    const vm = wrapper.vm as any
    vm.originalTreeData = hostTree()

    vm.searchValue = 'web-02'
    vm.onSearchInput()
    await press(wrapper, 'Enter')

    expect(wrapper.emitted('currentClickServer')![0][0]).toMatchObject({ key: 'b' })
    await new Promise((resolve) => setTimeout(resolve, 350))
    expect(vm.assetTreeData).toHaveLength(1)

    wrapper.unmount()
  })

  it('clears the highlight when a search matches nothing and keeps it when the search is cleared', async () => {
    const wrapper = await mountWorkspace()
    const vm = wrapper.vm as any
    vm.originalTreeData = hostTree()

    await search(wrapper, 'no-such-host')
    expect(vm.selectedKeys).toEqual([])
    await press(wrapper, 'ArrowDown')
    expect(vm.selectedKeys).toEqual([])
    await press(wrapper, 'Enter')
    expect(wrapper.emitted('currentClickServer')).toBeUndefined()

    vm.selectedKeys = ['b']
    await search(wrapper, '')
    expect(vm.selectedKeys).toEqual(['b'])

    wrapper.unmount()
  })

  it('navigates the enterprise tree when the enterprise workspace is active', async () => {
    const wrapper = await mountWorkspace()
    const vm = wrapper.vm as any
    vm.company = 'remote'
    vm.originalTreeData = hostTree()
    await search(wrapper, 'web-0')
    expect(vm.selectedKeys).toEqual(['recent_a'])

    await press(wrapper, 'ArrowDown')
    expect(vm.selectedKeys).toEqual(['a'])
    expect(scrollSpy).toHaveBeenLastCalledWith(['recent_connections', 'g1'], { key: 'a' })

    wrapper.unmount()
  })

  it('ignores IME composition and unrelated keys', async () => {
    const wrapper = await mountWorkspace()
    const vm = wrapper.vm as any
    vm.originalTreeData = hostTree()
    await search(wrapper, 'web')

    const composing = await press(wrapper, 'Enter', { isComposing: true })
    expect(composing.defaultPrevented).toBe(false)
    const imeKey = await press(wrapper, 'ArrowDown', { keyCode: 229 })
    expect(imeKey.defaultPrevented).toBe(false)
    const letter = await press(wrapper, 'a')
    expect(letter.defaultPrevented).toBe(false)

    expect(vm.selectedKeys).toEqual(['recent_a'])
    expect(wrapper.emitted('currentClickServer')).toBeUndefined()

    wrapper.unmount()
  })
})
