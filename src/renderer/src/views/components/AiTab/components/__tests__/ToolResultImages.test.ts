import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import ToolResultImages from '../ToolResultImages.vue'

const global = {
  mocks: { $t: (key: string) => key },
  stubs: {
    'a-image-preview-group': { template: '<div><slot /></div>' },
    'a-image': { template: '<img :src="src" :alt="alt" />', props: ['src', 'alt'] }
  }
}

describe('ToolResultImages', () => {
  it('shows the images among the message parts', () => {
    const wrapper = mount(ToolResultImages, {
      props: {
        parts: [
          { type: 'text', text: 'screenshot' },
          { type: 'image', mediaType: 'image/png', data: 'AAAA' }
        ]
      },
      global
    })

    const images = wrapper.findAll('img')
    expect(images).toHaveLength(1)
    expect(images[0].attributes('src')).toBe('data:image/png;base64,AAAA')
    expect(images[0].attributes('alt')).toBe('ai.toolResultImage')
  })

  it('renders nothing without images', () => {
    expect(
      mount(ToolResultImages, { props: { parts: [{ type: 'text', text: 'done' }] }, global })
        .find('[data-testid="tool-result-images"]')
        .exists()
    ).toBe(false)
    expect(mount(ToolResultImages, { global }).find('[data-testid="tool-result-images"]').exists()).toBe(false)
  })
})
