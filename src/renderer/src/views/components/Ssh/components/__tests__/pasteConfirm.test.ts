import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import PasteConfirm from '../pasteConfirm.vue'
import { PASTE_PREVIEW_MAX_LINES } from '../../utils/terminalPaste'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key)
  })
}))

const ModalStub = {
  name: 'AModal',
  props: ['open', 'title', 'okText', 'cancelText', 'getContainer'],
  emits: ['ok', 'cancel'],
  template: '<div v-if="open" class="modal-stub"><slot /></div>'
}

const CheckboxStub = {
  name: 'ACheckbox',
  props: ['checked'],
  emits: ['update:checked'],
  template: '<label class="checkbox-stub"><slot /></label>'
}

const mountDialog = (props: { open: boolean; text: string }) =>
  mount(PasteConfirm, {
    props,
    global: { stubs: { 'a-modal': ModalStub, 'a-checkbox': CheckboxStub } }
  })

describe('pasteConfirm', () => {
  it('previews the text with its line count', () => {
    const wrapper = mountDialog({ open: true, text: 'cd /tmp\nrm -rf cache\n' })
    const modal = wrapper.findComponent(ModalStub)

    expect(modal.props('title')).toBe('ssh.pasteConfirm.title')
    expect(modal.props('okText')).toBe('common.paste')
    expect(modal.props('cancelText')).toBe('common.cancel')
    expect(wrapper.find('.paste-confirm-description').text()).toBe('ssh.pasteConfirm.description:{"count":2}')
    expect(wrapper.find('.paste-confirm-preview').text()).toBe('cd /tmp\nrm -rf cache')
    expect(wrapper.find('.paste-confirm-truncated').exists()).toBe(false)
  })

  it('says so when the preview is cut short', () => {
    const text = Array.from({ length: PASTE_PREVIEW_MAX_LINES + 1 }, (_, i) => `l${i}`).join('\n')
    const wrapper = mountDialog({ open: true, text })

    expect(wrapper.find('.paste-confirm-truncated').text()).toBe(`ssh.pasteConfirm.truncated:{"max":${PASTE_PREVIEW_MAX_LINES}}`)
  })

  it('confirms without the opt-out by default and forwards cancel', async () => {
    const wrapper = mountDialog({ open: true, text: 'a\nb' })
    const modal = wrapper.findComponent(ModalStub)

    await modal.vm.$emit('ok')
    await modal.vm.$emit('cancel')

    expect(wrapper.emitted('confirm')).toEqual([[false]])
    expect(wrapper.emitted('cancel')).toHaveLength(1)
  })

  it('reports the opt-out when the box is ticked', async () => {
    const wrapper = mountDialog({ open: true, text: 'a\nb' })

    await wrapper.findComponent(CheckboxStub).vm.$emit('update:checked', true)
    await wrapper.findComponent(ModalStub).vm.$emit('ok')

    expect(wrapper.emitted('confirm')).toEqual([[true]])
  })

  it('clears the opt-out each time the dialog opens', async () => {
    const wrapper = mountDialog({ open: true, text: 'a\nb' })
    await wrapper.findComponent(CheckboxStub).vm.$emit('update:checked', true)

    await wrapper.setProps({ open: false })
    await wrapper.setProps({ open: true })
    await wrapper.findComponent(ModalStub).vm.$emit('ok')

    expect(wrapper.emitted('confirm')).toEqual([[false]])
  })
})
