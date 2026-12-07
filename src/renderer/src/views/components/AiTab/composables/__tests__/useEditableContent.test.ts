import { describe, it, expect, vi } from 'vitest'
import { ref } from 'vue'
import { parseContextDragPayload, useEditableContent } from '../useEditableContent'
import { getImageMediaType, isImageFile } from '../../utils'
import type { ContentPart, ContextDocRef, ContextPastChatRef, ContextCommandRef, ContextSkillRef } from '@shared/WebviewMessage'
import type { DocOption } from '../../types'

describe('useEditableContent', () => {
  const setup = (opts?: { handleShowCommandPopup?: (triggerEl?: HTMLElement | null) => void }) => {
    const editableRef = ref<HTMLDivElement | null>(document.createElement('div'))
    const chatInputParts = ref<ContentPart[]>([])
    const handleChipClick =
      vi.fn<(chipType: 'doc' | 'chat' | 'command' | 'skill', ref: ContextDocRef | ContextPastChatRef | ContextCommandRef | ContextSkillRef) => void>()

    const api = useEditableContent({
      editableRef,
      chatInputParts,
      handleSendClick: vi.fn(),
      handleAddContextClick: vi.fn(),
      handleShowCommandPopup: opts?.handleShowCommandPopup,
      handleChipClick
    })
    return { ...api, editableRef, chatInputParts, handleChipClick }
  }

  it('should call handleChipClick for doc chip', () => {
    const { createChipElement, handleEditableClick, handleChipClick } = setup()
    const docRef: ContextDocRef = { absPath: '/kb/docs/a.md', name: 'a.md', type: 'file' }
    const chip = createChipElement('doc', docRef, 'a.md')

    handleEditableClick({ target: chip } as unknown as MouseEvent)

    expect(chip.getAttribute('title')).toBe('a.md')
    expect(handleChipClick).toHaveBeenCalledWith('doc', docRef)
  })

  it('should not send on Enter when blocked', () => {
    const editableRef = ref<HTMLDivElement | null>(document.createElement('div'))
    const chatInputParts = ref<ContentPart[]>([])
    const handleSendClick = vi.fn()

    const api = useEditableContent({
      editableRef,
      chatInputParts,
      handleSendClick,
      handleAddContextClick: vi.fn(),
      shouldBlockEnterSend: () => true
    })

    const preventDefault = vi.fn()
    const event = { key: 'Enter', shiftKey: false, isComposing: false, preventDefault } as unknown as KeyboardEvent

    api.handleEditableKeyDown(event)

    expect(preventDefault).toHaveBeenCalled()
    expect(handleSendClick).not.toHaveBeenCalled()
  })

  it('should call handleChipClick for chat chip', () => {
    const { createChipElement, handleEditableClick, handleChipClick } = setup()
    const chatRef: ContextPastChatRef = { taskId: 'task-1', title: 'Chat 1' }
    const chip = createChipElement('chat', chatRef, 'Chat 1')

    handleEditableClick({ target: chip } as unknown as MouseEvent)

    expect(handleChipClick).toHaveBeenCalledWith('chat', chatRef)
  })

  it('should remove chip when clicking remove button', () => {
    const { createChipElement, handleEditableClick, handleChipClick } = setup()
    const docRef: ContextDocRef = { absPath: '/kb/docs/a.md', name: 'a.md', type: 'file' }
    const chip = createChipElement('doc', docRef, 'a.md')
    const removeBtn = chip.querySelector('.mention-remove') as HTMLElement

    handleEditableClick({ target: removeBtn } as unknown as MouseEvent)

    expect(handleChipClick).not.toHaveBeenCalled()
  })

  it('should insert chip at end when selection is missing', () => {
    const { editableRef, insertChipAtCursor } = setup()
    const el = editableRef.value as HTMLDivElement
    el.textContent = 'hello'
    document.body.appendChild(el)

    window.getSelection()?.removeAllRanges()

    const doc: DocOption = { absPath: '/kb/docs/a.md', name: 'a.md', type: 'file' }
    insertChipAtCursor('doc', doc, doc.name)

    const chip = el.querySelector('.mention-chip') as HTMLElement | null
    expect(chip).not.toBeNull()
    expect(chip?.getAttribute('data-chip-type')).toBe('doc')

    const lastNode = el.lastChild as Text | null
    expect(lastNode?.nodeType).toBe(Node.TEXT_NODE)
    expect(lastNode?.textContent).toBe(' ')
    expect(chip?.nextSibling).toBe(lastNode)

    el.remove()
  })

  it('should keep images in parts, ahead of text, without touching the editable DOM', () => {
    const { editableRef, chatInputParts, appendImagePart, isSyncingFromEditable } = setup()
    const el = editableRef.value as HTMLDivElement
    el.textContent = 'hello'
    chatInputParts.value = [{ type: 'text', text: 'hello' }]

    appendImagePart({ type: 'image', mediaType: 'image/png', data: 'a' })
    appendImagePart({ type: 'image', mediaType: 'image/jpeg', data: 'b' })

    expect(chatInputParts.value).toEqual([
      { type: 'image', mediaType: 'image/png', data: 'a' },
      { type: 'image', mediaType: 'image/jpeg', data: 'b' },
      { type: 'text', text: 'hello' }
    ])
    expect(isSyncingFromEditable.value).toBe(true)
    expect(el.querySelector('img')).toBeNull()
  })

  it('should remove an image by index and ignore out-of-range indexes', () => {
    const { chatInputParts, removeImagePart } = setup()
    chatInputParts.value = [
      { type: 'image', mediaType: 'image/png', data: 'a' },
      { type: 'image', mediaType: 'image/png', data: 'b' },
      { type: 'text', text: 'hi' }
    ]

    removeImagePart(5)
    expect(chatInputParts.value).toHaveLength(3)

    removeImagePart(0)
    expect(chatInputParts.value).toEqual([
      { type: 'image', mediaType: 'image/png', data: 'b' },
      { type: 'text', text: 'hi' }
    ])
  })

  it('should preserve images when syncing from the editable, including when text is cleared', () => {
    const { editableRef, chatInputParts, syncDraftPartsFromEditable, isEditableEmpty } = setup()
    const el = editableRef.value as HTMLDivElement
    document.body.appendChild(el)
    const image = { type: 'image', mediaType: 'image/png', data: 'a' } as const
    chatInputParts.value = [image]

    el.textContent = 'typed'
    syncDraftPartsFromEditable()
    expect(chatInputParts.value).toEqual([image, { type: 'text', text: 'typed' }])
    expect(isEditableEmpty.value).toBe(false)

    el.textContent = ''
    syncDraftPartsFromEditable()
    expect(chatInputParts.value).toEqual([image])
    expect(isEditableEmpty.value).toBe(true)

    el.remove()
  })

  it('should not render image parts into the editable', () => {
    const { editableRef, renderFromParts, isEditableEmpty } = setup()
    renderFromParts([
      { type: 'image', mediaType: 'image/png', data: 'a' },
      { type: 'text', text: 'hello' }
    ])

    const el = editableRef.value as HTMLDivElement
    expect(el.querySelector('img')).toBeNull()
    expect(el.textContent).toBe('hello')
    expect(isEditableEmpty.value).toBe(false)
  })

  it('should parse doc drag payload from text/html carrier', () => {
    const encoded = encodeURIComponent(JSON.stringify({ contextType: 'doc', relPath: 'guide/intro.md', name: 'intro.md' }))
    const dataTransfer = {
      getData: (type: string) => {
        if (type === 'text/plain') return ''
        if (type === 'text/html') return `<span data-chaterm-context="${encoded}"></span>`
        return ''
      }
    } as unknown as DataTransfer

    expect(parseContextDragPayload(dataTransfer)).toEqual({
      contextType: 'doc',
      relPath: 'guide/intro.md',
      name: 'intro.md'
    })
  })

  it('should parse chat drag payload from text/html carrier', () => {
    const encoded = encodeURIComponent(JSON.stringify({ contextType: 'chat', id: 'chat-1', title: 'Chat 1' }))
    const dataTransfer = {
      getData: (type: string) => {
        if (type === 'text/plain') return ''
        if (type === 'text/html') return `<span data-chaterm-context="${encoded}"></span>`
        return ''
      }
    } as unknown as DataTransfer

    expect(parseContextDragPayload(dataTransfer)).toEqual({
      contextType: 'chat',
      id: 'chat-1',
      title: 'Chat 1'
    })
  })

  it('should parse image drag payload from text/html carrier', () => {
    const encoded = encodeURIComponent(JSON.stringify({ contextType: 'image', relPath: 'images/logo.svg', name: 'logo.svg' }))
    const dataTransfer = {
      getData: (type: string) => {
        if (type === 'text/plain') return ''
        if (type === 'text/html') return `<span data-chaterm-context="${encoded}"></span>`
        return ''
      }
    } as unknown as DataTransfer

    expect(parseContextDragPayload(dataTransfer)).toEqual({
      contextType: 'image',
      relPath: 'images/logo.svg',
      name: 'logo.svg'
    })
  })

  it('should parse host drag payload from text/html carrier', () => {
    const encoded = encodeURIComponent(
      JSON.stringify({
        contextType: 'host',
        uuid: 'host-1',
        label: 'server-1',
        connect: '10.0.0.1',
        assetType: 'linux',
        isLocalHost: false,
        organizationUuid: 'org-1'
      })
    )
    const dataTransfer = {
      getData: (type: string) => {
        if (type === 'text/plain') return ''
        if (type === 'text/html') return `<span data-chaterm-context="${encoded}"></span>`
        return ''
      }
    } as unknown as DataTransfer

    expect(parseContextDragPayload(dataTransfer)).toEqual({
      contextType: 'host',
      uuid: 'host-1',
      label: 'server-1',
      connect: '10.0.0.1',
      assetType: 'linux',
      isLocalHost: false,
      organizationUuid: 'org-1'
    })
  })

  it('should ignore non-context drag payload', () => {
    const dataTransfer = {
      getData: () => ''
    } as unknown as DataTransfer

    expect(parseContextDragPayload(dataTransfer)).toBeNull()
  })

  it('should parse context drag payload from text/html carrier', () => {
    const encoded = encodeURIComponent(JSON.stringify({ contextType: 'doc', relPath: 'mysql.md', name: 'mysql.md' }))
    const dataTransfer = {
      getData: (type: string) => {
        if (type === 'text/plain') return ''
        if (type === 'text/html') return `<span data-chaterm-context="${encoded}"></span>`
        return ''
      }
    } as unknown as DataTransfer

    expect(parseContextDragPayload(dataTransfer)).toEqual({
      contextType: 'doc',
      relPath: 'mysql.md',
      name: 'mysql.md'
    })
  })

  it('should recognize bmp and svg images for knowledge base actions', () => {
    expect(isImageFile('images/photo.bmp')).toBe(true)
    expect(isImageFile('icons/logo.svg')).toBe(true)
    expect(getImageMediaType('images/photo.bmp')).toBe('image/bmp')
    expect(getImageMediaType('icons/logo.svg')).toBe('image/svg+xml')
  })

  it('should draw an outline icon on doc, chat and skill chips but not on command chips', () => {
    const { createChipElement } = setup()
    const skillRef: ContextSkillRef = { skillName: 'deploy' }
    const icon = (chip: HTMLElement) => chip.querySelector('.mention-icon svg')

    const skillIcon = icon(createChipElement('skill', skillRef, 'deploy'))
    expect(skillIcon?.getAttribute('stroke')).toBe('currentColor')
    expect(skillIcon?.getAttribute('fill')).toBe('none')
    expect(skillIcon?.classList.contains('mention-icon-svg')).toBe(true)
    expect(skillIcon?.querySelectorAll('path').length).toBeGreaterThan(0)

    const docIcon = icon(createChipElement('doc', { absPath: '/kb/a.md', name: 'a.md' } as ContextDocRef, 'a.md'))
    expect(docIcon?.classList.contains('mention-icon-svg')).toBe(false)
    expect(docIcon?.querySelector('path')?.getAttribute('d')).not.toBe(skillIcon?.querySelector('path')?.getAttribute('d'))

    expect(icon(createChipElement('command', { command: '/c', label: 'c' }, 'c'))).toBeNull()
  })

  describe('command chip with path', () => {
    it('should create command chip with path attribute', () => {
      const { createChipElement } = setup()
      const cmdRef: ContextCommandRef = {
        command: '/my-command',
        label: 'My Command',
        path: '/path/to/commands/my-command.md'
      }
      const chip = createChipElement('command', cmdRef, 'My Command')

      expect(chip.getAttribute('data-chip-type')).toBe('command')
      expect(chip.getAttribute('data-command')).toBe('/my-command')
      expect(chip.getAttribute('data-label')).toBe('My Command')
      expect(chip.getAttribute('data-path')).toBe('/path/to/commands/my-command.md')
    })

    it('should create command chip without path when not provided', () => {
      const { createChipElement } = setup()
      const cmdRef: ContextCommandRef = {
        command: '/summary-to-doc',
        label: 'Summary to Doc'
      }
      const chip = createChipElement('command', cmdRef, 'Summary to Doc')

      expect(chip.getAttribute('data-chip-type')).toBe('command')
      expect(chip.getAttribute('data-command')).toBe('/summary-to-doc')
      expect(chip.getAttribute('data-label')).toBe('Summary to Doc')
      expect(chip.getAttribute('data-path')).toBeNull()
    })

    it('should parse command chip element with path', () => {
      const { createChipElement, editableRef, chatInputParts, syncDraftPartsFromEditable } = setup()
      const el = editableRef.value as HTMLDivElement
      document.body.appendChild(el)

      const cmdRef: ContextCommandRef = {
        command: '/custom-cmd',
        label: 'Custom Command',
        path: '/kb/commands/custom.md'
      }
      const chip = createChipElement('command', cmdRef, 'Custom Command')
      el.appendChild(chip)

      syncDraftPartsFromEditable()

      expect(chatInputParts.value).toHaveLength(1)
      expect(chatInputParts.value[0]).toEqual({
        type: 'chip',
        chipType: 'command',
        ref: {
          command: '/custom-cmd',
          label: 'Custom Command',
          path: '/kb/commands/custom.md'
        }
      })

      el.remove()
    })

    it('should insert command chip with path using insertCommandChipWithPath', () => {
      const { editableRef, chatInputParts, insertCommandChipWithPath } = setup()
      const el = editableRef.value as HTMLDivElement
      el.textContent = ''
      document.body.appendChild(el)

      window.getSelection()?.removeAllRanges()

      insertCommandChipWithPath('/test-cmd', 'Test Command', '/kb/commands/test.md')

      const chip = el.querySelector('.mention-chip') as HTMLElement | null
      expect(chip).not.toBeNull()
      expect(chip?.getAttribute('data-chip-type')).toBe('command')
      expect(chip?.getAttribute('data-command')).toBe('/test-cmd')
      expect(chip?.getAttribute('data-path')).toBe('/kb/commands/test.md')

      // chatInputParts includes chip + trailing spacer text
      expect(chatInputParts.value.length).toBeGreaterThanOrEqual(1)
      const chipPart = chatInputParts.value.find((p) => p.type === 'chip')
      expect(chipPart).toMatchObject({
        type: 'chip',
        chipType: 'command',
        ref: {
          command: '/test-cmd',
          label: 'Test Command',
          path: '/kb/commands/test.md'
        }
      })

      el.remove()
    })
  })

  describe('command popup trigger with IME', () => {
    it('should open command popup only when actual "/" is inserted', () => {
      vi.useFakeTimers()

      const handleShowCommandPopup = vi.fn()
      const { editableRef, handleEditableKeyDown } = setup({ handleShowCommandPopup })
      const el = editableRef.value as HTMLDivElement
      document.body.appendChild(el)
      el.textContent = 'hello '

      const textNode = el.firstChild as Text
      const range = document.createRange()
      range.setStart(textNode, textNode.data.length)
      range.collapse(true)
      const selection = window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(range)

      // Keydown reports '/', then browser inserts '/' before the scheduled handler runs.
      handleEditableKeyDown({ key: '/', shiftKey: false, isComposing: false } as unknown as KeyboardEvent, 'create')
      textNode.data = 'hello /'
      range.setStart(textNode, textNode.data.length)
      range.collapse(true)
      selection?.removeAllRanges()
      selection?.addRange(range)

      vi.runAllTimers()
      expect(handleShowCommandPopup).toHaveBeenCalledTimes(1)

      el.remove()
      vi.useRealTimers()
    })

    it('should not open command popup when IME inserts "、" for "/" key', () => {
      vi.useFakeTimers()

      const handleShowCommandPopup = vi.fn()
      const { editableRef, handleEditableKeyDown } = setup({ handleShowCommandPopup })
      const el = editableRef.value as HTMLDivElement
      document.body.appendChild(el)
      el.textContent = '中文'

      const textNode = el.firstChild as Text
      const range = document.createRange()
      range.setStart(textNode, textNode.data.length)
      range.collapse(true)
      const selection = window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(range)

      // Keydown reports '/', but the IME inserts '、' before the scheduled handler runs.
      handleEditableKeyDown({ key: '/', shiftKey: false, isComposing: false } as unknown as KeyboardEvent, 'create')
      textNode.data = '中文、'
      range.setStart(textNode, textNode.data.length)
      range.collapse(true)
      selection?.removeAllRanges()
      selection?.addRange(range)

      vi.runAllTimers()
      expect(handleShowCommandPopup).not.toHaveBeenCalled()

      el.remove()
      vi.useRealTimers()
    })
  })

  describe('command popup slash trigger', () => {
    const setupSlash = (initialText: string, caretOffset: number) => {
      const handleShowCommandPopup = vi.fn()
      const { editableRef, handleEditableKeyDown } = setup({ handleShowCommandPopup })
      const el = editableRef.value as HTMLDivElement
      el.textContent = ''
      const textNode = document.createTextNode(initialText)
      el.appendChild(textNode)
      document.body.appendChild(el)

      const selection = window.getSelection()
      const range = document.createRange()
      if (!selection) {
        throw new Error('Selection or text node not available in test environment')
      }
      const safeOffset = Math.max(0, Math.min(caretOffset, textNode.data.length))
      range.setStart(textNode, safeOffset)
      range.collapse(true)
      selection.removeAllRanges()
      selection.addRange(range)

      return { el, textNode, selection, range, handleShowCommandPopup, handleEditableKeyDown }
    }

    const insertSlashAtCaret = (textNode: Text, selection: Selection) => {
      const r = selection.getRangeAt(0)
      const offset = r.startOffset
      textNode.data = textNode.data.slice(0, offset) + '/' + textNode.data.slice(offset)
      const newRange = document.createRange()
      newRange.setStart(textNode, offset + 1)
      newRange.collapse(true)
      selection.removeAllRanges()
      selection.addRange(newRange)
    }

    it('should trigger popup only when slash is surrounded by whitespace or boundaries', () => {
      vi.useFakeTimers()

      const okCases: Array<{ text: string; caretOffset: number }> = [
        { text: '', caretOffset: 0 }, // "/" at start/end
        { text: ' ', caretOffset: 1 }, // " /" (before is space, after is boundary)
        { text: 'a ', caretOffset: 2 }, // "a /" (before is space, after is boundary)
        { text: 'a  b', caretOffset: 2 } // "a / b" (between two spaces)
      ]
      for (const c of okCases) {
        const { el, textNode, selection, handleShowCommandPopup, handleEditableKeyDown } = setupSlash(c.text, c.caretOffset)
        const event = { key: '/', isComposing: false } as unknown as KeyboardEvent
        handleEditableKeyDown(event)
        insertSlashAtCaret(textNode, selection)
        vi.runAllTimers()
        expect(handleShowCommandPopup).toHaveBeenCalledTimes(1)
        el.remove()
      }

      vi.useRealTimers()
    })

    it('should not trigger popup when slash is part of a path token', () => {
      vi.useFakeTimers()

      const badCases: Array<{ text: string; caretOffset: number }> = [
        { text: 'Users', caretOffset: 0 }, // "/Users" (after is 'U')
        { text: 'cd Users', caretOffset: 3 }, // "cd /Users" (after is 'U')
        { text: 'a', caretOffset: 1 }, // "a/" (before is 'a')
        { text: 'ab', caretOffset: 1 } // "a/b" (after is 'b')
      ]
      for (const c of badCases) {
        const { el, textNode, selection, handleShowCommandPopup, handleEditableKeyDown } = setupSlash(c.text, c.caretOffset)
        const event = { key: '/', isComposing: false } as unknown as KeyboardEvent
        handleEditableKeyDown(event)
        insertSlashAtCaret(textNode, selection)
        vi.runAllTimers()
        expect(handleShowCommandPopup).toHaveBeenCalledTimes(0)
        el.remove()
      }

      vi.useRealTimers()
    })
  })
})
