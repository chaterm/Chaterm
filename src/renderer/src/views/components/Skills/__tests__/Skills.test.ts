import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { message, Modal } from 'ant-design-vue'
import type { Component } from 'vue'

import SkillsPanel from '../SkillsPanel.vue'
import SkillDetail from '../SkillDetail.vue'
import eventBus from '@/utils/eventBus'

vi.mock('ant-design-vue', () => ({
  message: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
  Modal: { confirm: vi.fn() }
}))

const translate = (key: string) => key
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: translate }) }))

const api = {
  getSkills: vi.fn(),
  getSkillsUserPath: vi.fn(),
  readSkillContent: vi.fn(),
  setSkillEnabled: vi.fn(),
  reloadSkills: vi.fn(),
  openSkillsFolder: vi.fn(),
  showOpenDialog: vi.fn(),
  importSkillZip: vi.fn(),
  exportSkillZip: vi.fn(),
  createSkill: vi.fn(),
  updateSkill: vi.fn(),
  deleteSkill: vi.fn(),
  onSkillsUpdate: vi.fn()
}

const skills = () => [
  { name: 'deploy-app', description: 'Deploy the app', enabled: true, path: '/user/skills/deploy-app' },
  { name: 'builtin-check', description: 'Health check', enabled: false, path: '/app/skills/builtin-check' }
]

const stubs = {
  PlusOutlined: true,
  SearchOutlined: true,
  ImportOutlined: true,
  ReloadOutlined: true,
  FolderOpenOutlined: true,
  ThunderboltOutlined: true,
  'a-dropdown': { template: '<div><slot /><slot name="overlay" /></div>' },
  // Clicking an item reports its key the way the real menu does.
  'a-menu': {
    template: '<div class="menu-stub" @click="$emit(\'click\', { key: $event.target.dataset.key })"><slot /></div>',
    emits: ['click']
  },
  'a-menu-item': { template: '<div class="menu-item-stub" :data-key="$.vnode.key"><slot /></div>' },
  'a-menu-divider': true,
  // The click listener falls through to the native button, so the stub must not emit it again.
  'a-button': { template: '<button :disabled="disabled"><slot /></button>', props: ['disabled'] },
  'a-form': { template: '<div><slot /></div>' },
  'a-form-item': { template: '<div><slot /></div>' },
  'a-input': {
    template: '<input :value="value" :disabled="disabled" @input="$emit(\'update:value\', $event.target.value)" />',
    props: ['value', 'disabled'],
    emits: ['update:value']
  },
  'a-textarea': {
    template: '<textarea :value="value" :disabled="disabled" @input="$emit(\'update:value\', $event.target.value)" />',
    props: ['value', 'disabled'],
    emits: ['update:value']
  },
  'a-switch': {
    template: '<input type="checkbox" :checked="checked" @change="$emit(\'change\', $event.target.checked)" />',
    props: ['checked'],
    emits: ['change']
  }
}

// Both components listen on the shared event bus, so each test must unmount what it mounted.
const mounted: Array<{ unmount: () => void }> = []
const mountWith = async (component: Component, props?: Record<string, unknown>) => {
  const wrapper = mount(component, { props, global: { mocks: { $t: translate }, stubs } })
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}

const emitted: Array<[string, unknown]> = []
const handlers = Object.fromEntries(
  ['openUserTab', 'itemTabClosed', 'skillsChanged'].map((type) => [type, (payload: unknown) => emitted.push([type, payload])])
)

beforeEach(() => {
  vi.clearAllMocks()
  emitted.length = 0
  for (const [type, handler] of Object.entries(handlers)) eventBus.on(type, handler)
  ;(window as unknown as { api: typeof api }).api = api
  api.getSkills.mockResolvedValue(skills())
  api.getSkillsUserPath.mockResolvedValue('/user/skills')
  api.readSkillContent.mockResolvedValue({ metadata: { description: 'Deploy the app' }, content: '# Steps' })
  api.onSkillsUpdate.mockReturnValue(() => {})
  api.exportSkillZip.mockResolvedValue({ success: true })
  for (const fn of [api.setSkillEnabled, api.reloadSkills, api.openSkillsFolder, api.createSkill, api.updateSkill, api.deleteSkill]) {
    fn.mockResolvedValue(undefined)
  }
})

afterEach(() => {
  mounted.splice(0).forEach((wrapper) => wrapper.unmount())
  for (const [type, handler] of Object.entries(handlers)) eventBus.off(type, handler)
})

describe('SkillsPanel', () => {
  const clickMenu = async (wrapper: Awaited<ReturnType<typeof mountWith>>, key: string) => {
    await wrapper.find(`.menu-item-stub[data-key="${key}"]`).trigger('click')
    await flushPromises()
  }

  it('lists skills, filters them, and opens one in a detail tab', async () => {
    const wrapper = await mountWith(SkillsPanel)
    const rows = wrapper.findAll('.item-row')

    expect(rows.map((row) => row.find('.item-row-title').text())).toEqual(['deploy-app', 'builtin-check'])
    expect(rows[1].classes()).toContain('disabled')

    await rows[0].trigger('click')
    expect(emitted).toEqual([['openUserTab', { key: 'skillDetail', title: 'deploy-app', props: { itemId: 'deploy-app' } }]])
    expect(wrapper.findAll('.item-row')[0].classes()).toContain('active')

    await wrapper.find('.item-search').setValue('health')
    expect(wrapper.findAll('.item-row')).toHaveLength(1)
    await wrapper.find('.item-search').setValue('nothing')
    expect(wrapper.find('.empty-state').exists()).toBe(true)
  })

  it('toggles a skill without opening it, and reverts when the change fails', async () => {
    const wrapper = await mountWith(SkillsPanel)
    const toggle = () => wrapper.findAll('.skill-enabled-switch')[1]

    await toggle().setValue(true)
    await flushPromises()
    expect(api.setSkillEnabled).toHaveBeenCalledWith('builtin-check', true)
    expect(emitted).toEqual([])

    api.setSkillEnabled.mockRejectedValueOnce(new Error('locked'))
    await toggle().setValue(false)
    await flushPromises()
    expect(message.error).toHaveBeenCalledWith('skills.toggleError')
    expect(wrapper.findAll('.item-row')[1].classes()).not.toContain('disabled')
  })

  it('opens the new-skill form, reloads, and opens the folder from the menu', async () => {
    const wrapper = await mountWith(SkillsPanel)

    await clickMenu(wrapper, 'create')
    expect(emitted).toEqual([['openUserTab', { key: 'skillDetail', title: 'skills.createSkill', props: { itemId: '' } }]])

    await clickMenu(wrapper, 'reload')
    expect(api.reloadSkills).toHaveBeenCalled()
    expect(message.success).toHaveBeenCalledWith('skills.reloadSuccess')
    await clickMenu(wrapper, 'openFolder')
    expect(api.openSkillsFolder).toHaveBeenCalled()

    api.reloadSkills.mockRejectedValueOnce(new Error('x'))
    api.openSkillsFolder.mockRejectedValueOnce(new Error('x'))
    await clickMenu(wrapper, 'reload')
    await clickMenu(wrapper, 'openFolder')
    expect(message.error).toHaveBeenCalledWith('skills.reloadError')
    expect(message.error).toHaveBeenCalledWith('skills.openFolderError')
  })

  it('imports a ZIP, asking before overwriting an existing skill', async () => {
    const wrapper = await mountWith(SkillsPanel)

    api.showOpenDialog.mockResolvedValueOnce({ canceled: true, filePaths: [] })
    await clickMenu(wrapper, 'import')
    expect(api.importSkillZip).not.toHaveBeenCalled()

    api.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: ['/tmp/skill.zip'] })
    api.importSkillZip
      .mockResolvedValueOnce({ success: false, errorCode: 'DIR_EXISTS' })
      .mockResolvedValueOnce({ success: true, skillName: 'deploy-app' })
    await clickMenu(wrapper, 'import')
    expect(Modal.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'skills.importOverwriteTitle' }))

    await vi.mocked(Modal.confirm).mock.calls[0][0].onOk?.()
    expect(api.importSkillZip).toHaveBeenLastCalledWith('/tmp/skill.zip', true)
    expect(message.success).toHaveBeenCalledWith('skills.importSuccess')
  })

  it.each([
    ['INVALID_ZIP', 'skills.importInvalidZip'],
    ['NO_SKILL_MD', 'skills.importNoSkillMd'],
    ['INVALID_METADATA', 'skills.importInvalidMetadata'],
    [undefined, 'skills.importError']
  ])('reports import failure %s', async (errorCode, expected) => {
    const wrapper = await mountWith(SkillsPanel)
    api.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: ['/tmp/skill.zip'] })
    api.importSkillZip.mockResolvedValueOnce({ success: false, errorCode })

    await clickMenu(wrapper, 'import')

    expect(message.error).toHaveBeenCalledWith(expected)
  })

  it('reports a thrown import error and a failed initial load', async () => {
    api.getSkills.mockRejectedValueOnce(new Error('offline'))
    const wrapper = await mountWith(SkillsPanel)
    expect(message.error).toHaveBeenCalledWith('skills.loadError')

    api.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: ['/tmp/skill.zip'] })
    api.importSkillZip.mockRejectedValueOnce(new Error('boom'))
    await clickMenu(wrapper, 'import')
    expect(message.error).toHaveBeenCalledWith('skills.importError')
  })

  it('follows skill updates from the main process and from detail tabs', async () => {
    const wrapper = await mountWith(SkillsPanel)

    api.onSkillsUpdate.mock.calls[0][0]([skills()[0]])
    await flushPromises()
    expect(wrapper.findAll('.item-row')).toHaveLength(1)

    eventBus.emit('skillsChanged')
    await flushPromises()
    expect(wrapper.findAll('.item-row')).toHaveLength(2)
  })
})

describe('SkillDetail', () => {
  const fill = async (wrapper: Awaited<ReturnType<typeof mountWith>>, name: string, description: string, content: string) => {
    await wrapper.find('.skill-name-input').setValue(name)
    await wrapper.find('.skill-description-input').setValue(description)
    await wrapper.find('.skill-content-input').setValue(content)
  }
  const clickSave = async (wrapper: Awaited<ReturnType<typeof mountWith>>) => {
    await wrapper.find('.save-btn').trigger('click')
    await flushPromises()
  }

  it('loads an editable user skill and saves changes', async () => {
    const wrapper = await mountWith(SkillDetail, { skillName: 'deploy-app' })

    expect((wrapper.find('.skill-content-input').element as HTMLTextAreaElement).value).toBe('# Steps')
    expect(wrapper.find('.skill-name-input').attributes('disabled')).toBeDefined()
    expect(wrapper.find('.delete-btn').exists()).toBe(true)

    await wrapper.find('.skill-content-input').setValue('# New steps')
    await clickSave(wrapper)

    expect(api.updateSkill).toHaveBeenCalledWith('deploy-app', { name: 'deploy-app', description: 'Deploy the app' }, '# New steps')
    expect(emitted).toEqual([['skillsChanged', undefined]])

    api.updateSkill.mockRejectedValueOnce(new Error('disk full'))
    await clickSave(wrapper)
    expect(message.error).toHaveBeenCalledWith('skills.updateError')
  })

  it('shows a built-in skill read-only', async () => {
    const wrapper = await mountWith(SkillDetail, { skillName: 'builtin-check' })

    expect(wrapper.find('.save-btn').exists()).toBe(false)
    expect(wrapper.find('.delete-btn').exists()).toBe(false)
    expect(wrapper.find('.skill-content-input').attributes('disabled')).toBeDefined()
    expect(wrapper.find('.export-btn').exists()).toBe(true)
  })

  it('reports a skill whose content cannot be read', async () => {
    api.readSkillContent.mockRejectedValueOnce(new Error('missing'))
    await mountWith(SkillDetail, { skillName: 'deploy-app' })
    expect(message.error).toHaveBeenCalledWith('skills.readContentError')
  })

  it('validates a new skill, creates it, then swaps the new-skill tab for the saved skill', async () => {
    const wrapper = await mountWith(SkillDetail, { skillName: '' })
    expect(wrapper.find('.export-btn').exists()).toBe(false)

    await clickSave(wrapper)
    expect(message.warning).toHaveBeenLastCalledWith('skills.skillNameRequired')
    await fill(wrapper, 'Bad Name', 'd', 'c')
    await clickSave(wrapper)
    expect(message.warning).toHaveBeenLastCalledWith('skills.skillNameInvalidFormat')
    await fill(wrapper, 'new-skill', '', 'c')
    await clickSave(wrapper)
    expect(message.warning).toHaveBeenLastCalledWith('skills.fillRequired')
    expect(api.createSkill).not.toHaveBeenCalled()

    api.createSkill.mockRejectedValueOnce(new Error('exists'))
    await fill(wrapper, 'new-skill', 'Does things', '# Steps')
    await clickSave(wrapper)
    expect(message.error).toHaveBeenCalledWith('skills.createError')

    await clickSave(wrapper)
    expect(api.createSkill).toHaveBeenLastCalledWith({ name: 'new-skill', description: 'Does things' }, '# Steps')
    expect(emitted).toEqual([
      ['skillsChanged', undefined],
      ['itemTabClosed', { content: 'skillDetail', itemId: '' }],
      ['openUserTab', { key: 'skillDetail', title: 'new-skill', props: { itemId: 'new-skill' } }]
    ])
  })

  it('toggles the skill and reverts when the change fails', async () => {
    const wrapper = await mountWith(SkillDetail, { skillName: 'deploy-app' })
    const toggle = wrapper.find('.skill-enabled-switch')

    await toggle.setValue(false)
    await flushPromises()
    expect(api.setSkillEnabled).toHaveBeenCalledWith('deploy-app', false)
    expect(emitted).toEqual([['skillsChanged', undefined]])

    api.setSkillEnabled.mockRejectedValueOnce(new Error('locked'))
    await toggle.setValue(true)
    await flushPromises()
    expect(message.error).toHaveBeenCalledWith('skills.toggleError')
  })

  it('exports the skill and reports failures other than a cancelled dialog', async () => {
    const wrapper = await mountWith(SkillDetail, { skillName: 'deploy-app' })
    const clickExport = async () => {
      await wrapper.find('.export-btn').trigger('click')
      await flushPromises()
    }

    await clickExport()
    expect(message.success).toHaveBeenCalledWith('skills.exportSuccess')

    api.exportSkillZip.mockResolvedValueOnce({ success: false, error: 'cancelled' })
    await clickExport()
    expect(message.error).not.toHaveBeenCalled()

    api.exportSkillZip.mockResolvedValueOnce({ success: false, error: 'disk full' })
    await clickExport()
    api.exportSkillZip.mockRejectedValueOnce(new Error('boom'))
    await clickExport()
    expect(message.error).toHaveBeenCalledTimes(2)
  })

  it('deletes the skill only after confirmation, closes its tab, and reports failures', async () => {
    const wrapper = await mountWith(SkillDetail, { skillName: 'deploy-app' })

    await wrapper.find('.delete-btn').trigger('click')
    expect(api.deleteSkill).not.toHaveBeenCalled()

    const { onOk } = vi.mocked(Modal.confirm).mock.calls[0][0]
    await onOk?.()
    expect(api.deleteSkill).toHaveBeenCalledWith('deploy-app')
    expect(emitted).toEqual([
      ['skillsChanged', undefined],
      ['itemTabClosed', { content: 'skillDetail', itemId: 'deploy-app' }]
    ])

    api.deleteSkill.mockRejectedValueOnce(new Error('locked'))
    await onOk?.()
    expect(message.error).toHaveBeenCalledWith('skills.deleteError')
  })
})
