import type { Ref } from 'vue'
import type { ContentPart, ImageContentPart } from '@shared/WebviewMessage'

const MAX_ENTRIES = 50

// Inputs the user sent, newest first. Shared by every chat tab and kept for the app session only.
const entries: ContentPart[][] = []

// Images are left out: they are large, and recalling text should not swap the attachments of the draft.
const withoutImages = (parts: ContentPart[]) => parts.filter((part) => part.type !== 'image')
const isSameContent = (a: ContentPart[], b: ContentPart[] | undefined) => JSON.stringify(a) === JSON.stringify(b)

export const recordInputHistory = (parts: ContentPart[]) => {
  const entry = withoutImages(parts)
  if (entry.length === 0 || isSameContent(entry, entries[0])) return
  entries.unshift(entry)
  entries.splice(MAX_ENTRIES)
}

export const clearInputHistory = () => {
  entries.length = 0
}

/**
 * Step through sent inputs the way a shell does: older entries one way, back to
 * the unsent draft the other way.
 */
export function useInputHistory(chatInputParts: Ref<ContentPart[]>) {
  // -1 means the input holds the draft, otherwise the entry being shown
  let index = -1
  let draft: ContentPart[] = []

  /** Returns false when there is nothing to show in that direction, so the key keeps its normal meaning. */
  const navigateInputHistory = (direction: 'older' | 'newer'): boolean => {
    const current = withoutImages(chatInputParts.value)
    // Editing a recalled entry, sending it or switching tabs turns the input back into a draft.
    if (index !== -1 && !isSameContent(current, entries[index])) {
      index = -1
    }

    if (direction === 'older') {
      if (index + 1 >= entries.length) return false
      if (index === -1) draft = current
      index++
    } else {
      if (index === -1) return false
      index--
    }

    const images = chatInputParts.value.filter((part): part is ImageContentPart => part.type === 'image')
    chatInputParts.value = [...images, ...(index === -1 ? draft : entries[index])]
    return true
  }

  return { navigateInputHistory }
}
