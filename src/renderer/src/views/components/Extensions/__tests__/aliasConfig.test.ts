import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'
import { message, notification } from 'ant-design-vue'
import AliasConfig from '../aliasConfig.vue'
import { commandStore } from '@/services/commandStoreService'

vi.mock('@/locales', () => ({ default: { global: { t: (key: string) => key } } }))
vi.mock('ant-design-vue', () => ({
  message: { success: vi.fn(), error: vi.fn() },
  notification: { success: vi.fn(), error: vi.fn(), warning: vi.fn() }
}))
vi.mock('@/services/commandStoreService', () => ({
  commandStore: {
    search: vi.fn(),
    delete: vi.fn(),
    getByAlias: vi.fn(),
    renameAlias: vi.fn(),
    add: vi.fn(),
    update: vi.fn(),
    getAll: vi.fn()
  }
}))
vi.mock('@/store/aliasConfigStore', () => ({ aliasConfigStore: () => ({ refreshAliasesFromDB: vi.fn() }) }))
vi.mock('@/utils/eventBus', () => ({ default: { on: vi.fn(), off: vi.fn() } }))

interface AliasRecord {
  id: string
  alias: string
  command: string
  edit?: boolean
}

interface AliasConfigVm {
  columnOpt: (type: string, record: AliasRecord) => Promise<void>
  handleFileChange: (event: Event) => Promise<void>
  handleExport: () => Promise<void>
}

const store = vi.mocked(commandStore)

// One-line results are toasts. Results that carry a description stay cards.
describe('aliasConfig feedback', () => {
  const mountConfig = async () => {
    const wrapper = shallowMount(AliasConfig, { global: { mocks: { $t: (key: string) => key } } })
    await flushPromises()
    return wrapper.vm as unknown as AliasConfigVm
  }

  beforeEach(() => {
    vi.clearAllMocks()
    store.search.mockResolvedValue([])
  })

  it('reports a failed load as a toast', async () => {
    store.search.mockRejectedValue(new Error('db closed'))
    await mountConfig()

    expect(message.error).toHaveBeenCalledWith('extensions.error', 3)
    expect(notification.error).not.toHaveBeenCalled()
  })

  it('reports deleting an alias, and a failed delete, as toasts', async () => {
    const vm = await mountConfig()
    const record = { id: '1', alias: 'll', command: 'ls -la' }

    await vm.columnOpt('del', record)
    expect(store.delete).toHaveBeenCalledWith('ll')
    expect(message.success).toHaveBeenCalledWith('extensions.success', 2)

    store.delete.mockRejectedValue(new Error('locked'))
    await vm.columnOpt('del', record)
    expect(message.error).toHaveBeenCalledWith('extensions.error', 3)
  })

  it.each([
    ['a new alias', { id: 'new', alias: 'gs', command: 'git status' }, 'add'],
    ['a changed command', { id: '', alias: 'gs', command: 'git status -s' }, 'update'],
    ['a renamed alias', { id: '1', alias: 'gst', command: 'git status' }, 'renameAlias']
  ] as const)('reports saving %s as a toast', async (_name, record, storeMethod) => {
    store.getByAlias.mockResolvedValue(null)
    store.renameAlias.mockResolvedValue(true)
    const vm = await mountConfig()

    await vm.columnOpt('save', { ...record })

    expect(store[storeMethod]).toHaveBeenCalledTimes(1)
    expect(message.success).toHaveBeenCalledExactlyOnceWith('extensions.success', 2)
  })

  it('keeps the card for a save failure, which carries the reason', async () => {
    store.getByAlias.mockResolvedValue(null)
    store.add.mockRejectedValue(new Error('disk full'))
    const vm = await mountConfig()

    await vm.columnOpt('save', { id: 'new', alias: 'gs', command: 'git status' })

    expect(notification.error).toHaveBeenCalledWith(expect.objectContaining({ description: 'Error: disk full' }))
    expect(message.error).not.toHaveBeenCalled()
  })

  it('reports an unreadable import file and a failed export as toasts', async () => {
    const vm = await mountConfig()
    const input = { files: [{ text: () => Promise.reject(new Error('unreadable')) }], value: 'aliases.json' }

    await vm.handleFileChange({ target: input } as unknown as Event)
    expect(message.error).toHaveBeenCalledExactlyOnceWith('extensions.error', 3)
    expect(input.value).toBe('')

    store.getAll.mockRejectedValue(new Error('db closed'))
    await vm.handleExport()
    expect(message.error).toHaveBeenCalledTimes(2)
  })
})
