import { beforeEach, describe, expect, it } from 'vitest'
import { ref } from 'vue'
import type { ContentPart } from '@shared/WebviewMessage'
import { clearInputHistory, recordInputHistory, useInputHistory } from '../useInputHistory'

const text = (value: string): ContentPart[] => [{ type: 'text', text: value }]
const image: ContentPart = { type: 'image', mediaType: 'image/png', data: 'AAAA' }

describe('useInputHistory', () => {
  beforeEach(() => {
    clearInputHistory()
  })

  it('leaves the input alone when nothing was sent yet', () => {
    const parts = ref<ContentPart[]>(text('draft'))
    const { navigateInputHistory } = useInputHistory(parts)

    expect(navigateInputHistory('older')).toBe(false)
    expect(navigateInputHistory('newer')).toBe(false)
    expect(parts.value).toEqual(text('draft'))
  })

  it('walks back through sent inputs and returns to the draft', () => {
    recordInputHistory(text('first'))
    recordInputHistory(text('second\nline'))
    const parts = ref<ContentPart[]>(text('draft'))
    const { navigateInputHistory } = useInputHistory(parts)

    expect(navigateInputHistory('older')).toBe(true)
    expect(parts.value).toEqual(text('second\nline'))
    expect(navigateInputHistory('older')).toBe(true)
    expect(parts.value).toEqual(text('first'))
    // Oldest entry reached
    expect(navigateInputHistory('older')).toBe(false)
    expect(parts.value).toEqual(text('first'))

    expect(navigateInputHistory('newer')).toBe(true)
    expect(parts.value).toEqual(text('second\nline'))
    expect(navigateInputHistory('newer')).toBe(true)
    expect(parts.value).toEqual(text('draft'))
    expect(navigateInputHistory('newer')).toBe(false)
  })

  it('treats an edited entry as a new draft', () => {
    recordInputHistory(text('first'))
    recordInputHistory(text('second'))
    const parts = ref<ContentPart[]>([])
    const { navigateInputHistory } = useInputHistory(parts)

    navigateInputHistory('older')
    parts.value = text('second, edited')

    // Not browsing any more, so there is nothing newer to go to
    expect(navigateInputHistory('newer')).toBe(false)
    expect(navigateInputHistory('older')).toBe(true)
    expect(parts.value).toEqual(text('second'))
    expect(navigateInputHistory('newer')).toBe(true)
    expect(parts.value).toEqual(text('second, edited'))
  })

  it('starts again from the newest entry after a send', () => {
    recordInputHistory(text('first'))
    recordInputHistory(text('second'))
    const parts = ref<ContentPart[]>([])
    const { navigateInputHistory } = useInputHistory(parts)

    navigateInputHistory('older')
    navigateInputHistory('older')
    recordInputHistory(parts.value)
    parts.value = []

    expect(navigateInputHistory('older')).toBe(true)
    expect(parts.value).toEqual(text('first'))
  })

  it('skips consecutive duplicates and image-only inputs, and drops the oldest entries', () => {
    recordInputHistory(text('same'))
    recordInputHistory(text('same'))
    recordInputHistory([image])
    const parts = ref<ContentPart[]>([])
    const { navigateInputHistory } = useInputHistory(parts)

    expect(navigateInputHistory('older')).toBe(true)
    expect(navigateInputHistory('older')).toBe(false)

    for (let i = 0; i < 60; i++) recordInputHistory(text(`entry ${i}`))
    parts.value = []
    let steps = 0
    while (navigateInputHistory('older')) steps++
    expect(steps).toBe(50)
    expect(parts.value).toEqual(text('entry 10'))
  })

  it('keeps the attached images of the draft and stores none', () => {
    recordInputHistory([image, ...text('with image')])
    const parts = ref<ContentPart[]>([image, ...text('draft')])
    const { navigateInputHistory } = useInputHistory(parts)

    navigateInputHistory('older')
    expect(parts.value).toEqual([image, ...text('with image')])
    navigateInputHistory('newer')
    expect(parts.value).toEqual([image, ...text('draft')])
  })
})
