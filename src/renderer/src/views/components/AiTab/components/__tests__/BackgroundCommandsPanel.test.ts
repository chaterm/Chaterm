import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import BackgroundCommandsPanel from '../BackgroundCommandsPanel.vue'
import type { BackgroundCommandInfo } from '@shared/ExtensionMessage'
import i18n from '@/locales'

const command = (id: string, text: string, host = '10.0.0.1'): BackgroundCommandInfo => ({ id, command: text, host, startedAt: 1000 })

const mountPanel = (commands: BackgroundCommandInfo[]) => mount(BackgroundCommandsPanel, { props: { commands }, global: { plugins: [i18n] } })

const rows = (wrapper: ReturnType<typeof mountPanel>) => wrapper.findAll('[data-testid="background-command-item"]')

describe('BackgroundCommandsPanel', () => {
  it('renders nothing when no command runs in the background', () => {
    expect(mountPanel([]).find('[data-testid="background-commands-panel"]').exists()).toBe(false)
  })

  it('lists each command with its host under a header with the count', () => {
    const wrapper = mountPanel([command('a', 'tail -f app.log'), command('b', 'npm run dev', '127.0.0.1')])

    expect(wrapper.get('[data-testid="background-commands-toggle"]').text()).toContain('2')
    expect(rows(wrapper).map((row) => [row.get('.background-command').text(), row.get('.background-host').text()])).toEqual([
      ['tail -f app.log', '10.0.0.1'],
      ['npm run dev', '127.0.0.1']
    ])
    expect(rows(wrapper)[0].get('.background-command').attributes('title')).toBe('tail -f app.log')
  })

  it('asks to stop only the command whose button was clicked', async () => {
    const wrapper = mountPanel([command('a', 'tail -f app.log'), command('b', 'npm run dev')])

    await rows(wrapper)[1].get('[data-testid="background-command-stop"]').trigger('click')

    expect(wrapper.emitted('stop')).toEqual([['b']])
  })

  it('collapses and expands the list from the header with the mouse and the keyboard', async () => {
    const wrapper = mountPanel([command('a', 'tail -f app.log')])
    const toggle = wrapper.get('[data-testid="background-commands-toggle"]')

    await toggle.trigger('click')
    expect(rows(wrapper)).toHaveLength(0)
    expect(toggle.attributes('aria-expanded')).toBe('false')

    await toggle.trigger('keydown.enter')
    expect(rows(wrapper)).toHaveLength(1)

    await toggle.trigger('keydown.space')
    expect(rows(wrapper)).toHaveLength(0)
  })
})
