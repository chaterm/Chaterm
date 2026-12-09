import { ref, nextTick, type Ref } from 'vue'
import type { ContentPart, ContextDocRef, ContextPastChatRef, ImageContentPart, ContextCommandRef, ContextSkillRef } from '@shared/WebviewMessage'
import type { ChatOption, DocOption } from '../types'
import { getChipLabel } from '../utils'
import { CHAT_ICON_PATHS, type ChatIconName } from '../chatIcons'
import { useInputHistory } from './useInputHistory'

// ============================================================================
// Types
// ============================================================================

const SVG_NS = 'http://www.w3.org/2000/svg'
const CHIP_ICONS: Record<'doc' | 'chat' | 'skill', ChatIconName> = { doc: 'file', chat: 'message', skill: 'skill' }

const CONTEXT_DRAG_HTML_ATTR = 'data-chaterm-context'

export type ContextDragPayload =
  | { contextType: 'doc'; relPath: string; name: string }
  | { contextType: 'image'; relPath: string; name: string }
  | { contextType: 'chat'; id: string; title: string }
  | {
      contextType: 'host'
      uuid: string
      label: string
      connect: string
      assetType?: string
      isLocalHost?: boolean
      organizationUuid?: string
    }

export const parseContextDragPayload = (dataTransfer: DataTransfer | null): ContextDragPayload | null => {
  if (!dataTransfer) return null

  // Only accept our drag data carried in text/html. This avoids relying on custom MIME types
  // which may not be preserved by some drag-and-drop sources in Chromium/Electron.
  const html = dataTransfer.getData('text/html')
  let payloadRaw = ''
  if (html) {
    const re = new RegExp(`${CONTEXT_DRAG_HTML_ATTR}="([^"]+)"`)
    const m = html.match(re)
    if (m?.[1]) {
      try {
        payloadRaw = decodeURIComponent(m[1])
      } catch {
        payloadRaw = ''
      }
    }
  }

  if (!payloadRaw) return null

  let parsed: unknown = null
  try {
    parsed = JSON.parse(payloadRaw)
  } catch {
    return null
  }

  if (!parsed || typeof parsed !== 'object') return null
  const payload = parsed as Record<string, unknown>
  const contextType = payload.contextType

  if (contextType === 'doc' && typeof payload.relPath === 'string' && typeof payload.name === 'string') {
    return { contextType: 'doc', relPath: payload.relPath, name: payload.name }
  }

  if (contextType === 'image' && typeof payload.relPath === 'string' && typeof payload.name === 'string') {
    return { contextType: 'image', relPath: payload.relPath, name: payload.name }
  }

  if (contextType === 'chat' && typeof payload.id === 'string' && typeof payload.title === 'string') {
    return { contextType: 'chat', id: payload.id, title: payload.title }
  }

  if (contextType === 'host' && typeof payload.uuid === 'string' && typeof payload.label === 'string' && typeof payload.connect === 'string') {
    return {
      contextType: 'host',
      uuid: payload.uuid,
      label: payload.label,
      connect: payload.connect,
      assetType: typeof payload.assetType === 'string' ? payload.assetType : undefined,
      isLocalHost: typeof payload.isLocalHost === 'boolean' ? payload.isLocalHost : undefined,
      organizationUuid: typeof payload.organizationUuid === 'string' ? payload.organizationUuid : undefined
    }
  }

  return null
}

// ============================================================================
// Composable
// ============================================================================

export interface UseEditableContentOptions {
  editableRef: Ref<HTMLDivElement | null>
  chatInputParts: Ref<ContentPart[]>
  handleSendClick: (type: string) => void
  handleAddContextClick: (triggerEl?: HTMLElement | null, mode?: 'create' | 'edit') => void
  handleShowCommandPopup?: (triggerEl?: HTMLElement | null) => void
  handleChipClick?: (
    chipType: 'doc' | 'chat' | 'command' | 'skill',
    ref: ContextDocRef | ContextPastChatRef | ContextCommandRef | ContextSkillRef
  ) => void
  shouldBlockEnterSend?: () => boolean
}

export function useEditableContent(options: UseEditableContentOptions) {
  const { editableRef, chatInputParts, handleSendClick, handleAddContextClick, handleShowCommandPopup, handleChipClick, shouldBlockEnterSend } =
    options
  const isEditableEmpty = ref(true)
  const savedSelection = ref<Range | null>(null)
  const isSyncingFromEditable = ref(false)
  const { navigateInputHistory } = useInputHistory(chatInputParts)

  /**
   * Get the character immediately before the caret.
   * Some IMEs report a different key (e.g. '/') than the actual inserted character (e.g. '、'),
   * so we must validate the real inserted character before triggering popups.
   */
  const getCharBeforeCaret = (): string | null => {
    const selection = window.getSelection()
    if (!selection || selection.rangeCount === 0) return null
    const range = selection.getRangeAt(0)
    const editableEl = editableRef.value
    if (!editableEl || !editableEl.contains(range.startContainer)) return null

    const container = range.startContainer
    const offset = range.startOffset

    if (container.nodeType === Node.TEXT_NODE) {
      const text = (container as Text).data
      if (offset <= 0 || offset > text.length) return null
      return text[offset - 1] ?? null
    }

    if (container.nodeType === Node.ELEMENT_NODE) {
      const el = container as Element
      const prevNode = el.childNodes[offset - 1]
      if (!prevNode) return null
      if (prevNode.nodeType === Node.TEXT_NODE) {
        const text = (prevNode as Text).data
        return text.length > 0 ? text[text.length - 1] : null
      }
      const text = (prevNode as HTMLElement).textContent ?? ''
      return text.length > 0 ? text[text.length - 1] : null
    }

    return null
  }

  /**
   * Determine whether a slash just inserted before the caret should trigger the command popup.
   * We only trigger when the slash is a standalone token: both sides are whitespace or boundaries.
   *
   * Note: This is intentionally conservative; if we cannot reliably inspect neighbors, do not trigger.
   */
  const shouldTriggerCommandPopupForSlash = (): boolean => {
    const selection = window.getSelection()
    if (!selection || selection.rangeCount === 0) return false

    const range = selection.getRangeAt(0)
    const editableEl = editableRef.value
    if (!editableEl || !editableEl.contains(range.startContainer)) return false

    if (range.startContainer.nodeType !== Node.TEXT_NODE) return false
    const textNode = range.startContainer as Text
    const text = textNode.data
    const offset = range.startOffset

    // Caret should be positioned right after the inserted '/'.
    if (offset <= 0 || offset > text.length) return false
    if (text[offset - 1] !== '/') return false

    const beforeChar = offset - 2 >= 0 ? text[offset - 2] : null
    const afterChar = offset < text.length ? text[offset] : null

    const isBoundaryOrWs = (ch: string | null) => ch === null || /\s/.test(ch)
    return isBoundaryOrWs(beforeChar) && isBoundaryOrWs(afterChar)
  }

  // ============================================================================
  // Selection Management
  // ============================================================================

  const saveSelection = () => {
    const selection = window.getSelection()
    if (!selection || selection.rangeCount === 0) return
    const range = selection.getRangeAt(0)
    if (!editableRef.value || !editableRef.value.contains(range.startContainer)) return
    savedSelection.value = range.cloneRange()
  }

  const restoreSelection = () => {
    const selection = window.getSelection()
    if (!selection || !savedSelection.value) return
    selection.removeAllRanges()
    selection.addRange(savedSelection.value)
  }

  const moveCaretToEnd = () => {
    const el = editableRef.value
    if (!el) return

    // In edit mode we want a deterministic caret position after rendering.
    // Using a collapsed range at the end avoids the browser defaulting to the line start.
    el.focus()
    const selection = window.getSelection()
    if (!selection) return

    const range = document.createRange()
    range.selectNodeContents(el)
    range.collapse(false)

    selection.removeAllRanges()
    selection.addRange(range)
    saveSelection()
  }

  // ============================================================================
  // SVG Icon Creation (for chip icons)
  // ============================================================================

  // Draws the same outline icon as ChatIcon.vue; chips are built as plain DOM inside the contenteditable.
  const createIconSvg = (name: ChatIconName): SVGElement => {
    const svg = document.createElementNS(SVG_NS, 'svg')
    const attrs = {
      viewBox: '0 0 24 24',
      width: '12',
      height: '12',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '1.7',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
      focusable: 'false'
    }
    for (const [key, value] of Object.entries(attrs)) {
      svg.setAttribute(key, value)
    }
    for (const d of CHAT_ICON_PATHS[name]) {
      const path = document.createElementNS(SVG_NS, 'path')
      path.setAttribute('d', d)
      svg.appendChild(path)
    }
    return svg
  }

  // ============================================================================
  // Chip DOM Element Creation
  // ============================================================================

  const setKbChipAttributes = (chip: HTMLElement, doc: ContextDocRef) => {
    chip.setAttribute('data-abs-path', doc.absPath)
    if (doc.name) {
      chip.setAttribute('data-name', doc.name)
    }
    if (doc.type) {
      chip.setAttribute('data-doc-type', doc.type)
    }
  }

  const setChatChipAttributes = (chip: HTMLElement, chat: ContextPastChatRef) => {
    chip.setAttribute('data-chat-id', chat.taskId)
    if (chat.title) {
      chip.setAttribute('data-title', chat.title)
    }
  }

  const setCommandChipAttributes = (chip: HTMLElement, cmd: ContextCommandRef) => {
    chip.setAttribute('data-command', cmd.command)
    if (cmd.label) {
      chip.setAttribute('data-label', cmd.label)
    }
    if (cmd.path) {
      chip.setAttribute('data-path', cmd.path)
    }
  }

  const setSkillChipAttributes = (chip: HTMLElement, ref: ContextSkillRef) => {
    chip.setAttribute('data-skill-name', ref.skillName)
    if (ref.description) {
      chip.setAttribute('data-description', ref.description)
    }
  }

  const createChipElement = (
    chipType: 'doc' | 'chat' | 'command' | 'skill',
    chipRef: ContextDocRef | ContextPastChatRef | ContextCommandRef | ContextSkillRef,
    label: string
  ): HTMLElement => {
    const chip = document.createElement('span')
    chip.className = `mention-chip mention-chip-${chipType}`
    chip.contentEditable = 'false'
    chip.setAttribute('data-chip-type', chipType)
    chip.setAttribute('title', label)

    // Set chip-type-specific data attributes
    if (chipType === 'doc') {
      setKbChipAttributes(chip, chipRef as ContextDocRef)
    } else if (chipType === 'chat') {
      setChatChipAttributes(chip, chipRef as ContextPastChatRef)
    } else if (chipType === 'command') {
      setCommandChipAttributes(chip, chipRef as ContextCommandRef)
    } else if (chipType === 'skill') {
      setSkillChipAttributes(chip, chipRef as ContextSkillRef)
    }

    // Create icon element (only for doc, chat, and skill chips; command chips display text only)
    if (chipType === 'doc' || chipType === 'chat' || chipType === 'skill') {
      const iconSpan = document.createElement('span')
      iconSpan.className = 'mention-icon'

      const iconSvg = createIconSvg(CHIP_ICONS[chipType])
      if (chipType === 'skill') {
        iconSvg.classList.add('mention-icon-svg')
      }
      iconSpan.appendChild(iconSvg)
      chip.appendChild(iconSpan)
    }

    // Create label element
    const labelSpan = document.createElement('span')
    labelSpan.className = 'mention-label'
    labelSpan.textContent = label

    // Create remove button
    const removeBtn = document.createElement('span')
    removeBtn.className = 'mention-remove'
    removeBtn.setAttribute('data-mention-remove', 'true')
    removeBtn.textContent = '×'

    chip.appendChild(labelSpan)
    chip.appendChild(removeBtn)
    return chip
  }

  // ============================================================================
  // Content Extraction
  // ============================================================================

  const parseTextNode = (node: Node, parts: ContentPart[]) => {
    const text = node.textContent ?? ''
    if (text) {
      parts.push({ type: 'text', text })
    }
  }

  const parseKbChipElement = (el: HTMLElement): ContextDocRef => {
    return {
      absPath: el.dataset.absPath || '',
      name: el.dataset.name || undefined,
      type: (el.dataset.docType as 'file' | 'dir' | undefined) || undefined
    }
  }

  const parseChatChipElement = (el: HTMLElement): ContextPastChatRef => {
    return {
      taskId: el.dataset.chatId || '',
      title: el.dataset.title || undefined
    }
  }

  const parseCommandChipElement = (el: HTMLElement): ContextCommandRef => {
    return {
      command: el.dataset.command || '',
      label: el.dataset.label || undefined,
      path: el.dataset.path || undefined
    }
  }

  const parseSkillChipElement = (el: HTMLElement): ContextSkillRef => {
    return {
      skillName: el.dataset.skillName || '',
      description: el.dataset.description || undefined
    }
  }

  const parseChipElement = (el: HTMLElement, parts: ContentPart[]) => {
    if (el.dataset.chipType === 'doc') {
      parts.push({ type: 'chip', chipType: 'doc', ref: parseKbChipElement(el) })
    } else if (el.dataset.chipType === 'chat') {
      parts.push({ type: 'chip', chipType: 'chat', ref: parseChatChipElement(el) })
    } else if (el.dataset.chipType === 'command') {
      parts.push({ type: 'chip', chipType: 'command', ref: parseCommandChipElement(el) })
    } else if (el.dataset.chipType === 'skill') {
      parts.push({ type: 'chip', chipType: 'skill', ref: parseSkillChipElement(el) })
    }
  }

  const walkNode = (node: Node, parts: ContentPart[]) => {
    if (node.nodeType === Node.TEXT_NODE) {
      parseTextNode(node, parts)
      return
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return
    const el = node as HTMLElement

    if (el.dataset?.chipType) {
      parseChipElement(el, parts)
      return
    }

    if (el.tagName === 'BR') {
      parts.push({ type: 'text', text: '\n' })
      return
    }

    for (const child of Array.from(node.childNodes)) {
      walkNode(child, parts)
    }
  }

  // Images are rendered in a strip above the editable, not inside it, so they only
  // live in chatInputParts. Keep them first, followed by what the editable holds.
  const getImageParts = (): ImageContentPart[] => chatInputParts.value.filter((part): part is ImageContentPart => part.type === 'image')

  const extractEditableParts = (): ContentPart[] => {
    const parts: ContentPart[] = []
    if (!editableRef.value) return parts

    for (const child of Array.from(editableRef.value.childNodes)) {
      walkNode(child, parts)
    }
    return parts
  }

  const extractContentParts = (): ContentPart[] => [...getImageParts(), ...extractEditableParts()]

  const extractPlainTextFromParts = (parts: ContentPart[]): string => {
    return parts
      .filter((part): part is ContentPart & { type: 'text' } => part.type === 'text')
      .map((part) => part.text)
      .join('')
  }

  /**
   * Whether the caret sits on the first or last line of the input, where an
   * arrow key has no line left to move to.
   */
  const isCaretOnEdgeLine = (edge: 'first' | 'last'): boolean => {
    const el = editableRef.value
    const selection = window.getSelection()
    if (!el || !selection || selection.rangeCount === 0 || !selection.isCollapsed) return false
    const caret = selection.getRangeAt(0)
    if (!el.contains(caret.startContainer)) return false

    const content = document.createRange()
    content.selectNodeContents(el)
    const contentRect = content.getBoundingClientRect?.()

    // Hard line breaks between the caret and that edge of the content
    if (edge === 'first') {
      content.setEnd(caret.startContainer, caret.startOffset)
    } else {
      content.setStart(caret.startContainer, caret.startOffset)
    }
    const parts: ContentPart[] = []
    for (const child of Array.from(content.cloneContents().childNodes)) {
      walkNode(child, parts)
    }
    if (extractPlainTextFromParts(parts).includes('\n')) return false

    // Soft-wrapped lines exist only in layout, so compare boxes when the caret has one.
    // It has none on an empty line or between elements.
    const caretRect = caret.getBoundingClientRect?.()
    if (!caretRect || !contentRect || caretRect.height === 0) return true
    const tolerance = caretRect.height / 2
    return edge === 'first' ? caretRect.top - contentRect.top < tolerance : contentRect.bottom - caretRect.bottom < tolerance
  }

  // ============================================================================
  // State Management
  // ============================================================================

  // Reflects only what the editable shows, so the placeholder stays visible while
  // images are attached but no text has been typed.
  const updateEditableEmptyState = (parts: ContentPart[]) => {
    isEditableEmpty.value = parts.every((part) => part.type === 'image' || (part.type === 'text' && part.text.trim() === ''))
  }

  // ============================================================================
  // Content Rendering
  // ============================================================================

  const renderFromParts = (parts: ContentPart[]) => {
    if (!editableRef.value) return

    const container = document.createElement('p')
    container.className = 'editable-line'

    for (const part of parts) {
      if (part.type === 'text') {
        container.appendChild(document.createTextNode(part.text))
      } else if (part.type === 'image') {
        // Rendered by the image strip outside the editable.
        continue
      } else {
        const label = getChipLabel(part)
        const chip = createChipElement(part.chipType, part.ref, label)
        container.appendChild(chip)
        container.appendChild(document.createTextNode(' '))
      }
    }

    editableRef.value.replaceChildren(container)
    // The nodes savedSelection pointed at are now detached. Keeping it would make
    // restoreSelection re-apply a dead range (addRange silently no-ops), so callers
    // would lose the caret instead of falling back to the live selection.
    savedSelection.value = null
    updateEditableEmptyState(parts)
  }

  // ============================================================================
  // Sync & Insertion
  // ============================================================================

  /**
   * Deal with what an edit left behind once the editable is visually empty,
   * without parking the caret on a line below the absolutely positioned
   * placeholder.
   *
   * Blink leaves one of two things after a delete empties the element: a bogus
   * <br> it owns, or - when the content ended in a blank line - its filler
   * newline as a real text node, because select-all never reaches that filler.
   *
   * The <br> is Blink's own placeholder and is safe to drop by script. A text
   * node is not. It is what the delete's UndoStep points at, so detaching it
   * behind Blink's back makes Cmd+Z stop restoring the deleted content; left
   * alone, Blink restores everything on the first Cmd+Z. Routing the removal
   * through `execCommand('delete')` does not help either - Blink merges it with
   * the delete that just ran and the original content becomes unreachable. So
   * the filler stays, and only the caret moves in front of it, which is all the
   * placeholder needs.
   */
  const clearResidualDom = () => {
    const el = editableRef.value
    if (!el || !el.hasChildNodes()) return

    const firstTextNode = Array.from(el.childNodes).find((node) => node.nodeType === Node.TEXT_NODE)
    if (!firstTextNode) {
      el.innerHTML = ''
      // Same reason as in renderFromParts: the saved range is now detached.
      savedSelection.value = null
      return
    }

    const selection = window.getSelection()
    if (!selection) return

    const range = document.createRange()
    range.setStart(firstTextNode, 0)
    range.collapse(true)
    selection.removeAllRanges()
    selection.addRange(range)
    savedSelection.value = null
  }

  const syncDraftPartsFromEditable = () => {
    const parts = extractContentParts()
    chatInputParts.value = parts
    updateEditableEmptyState(parts)

    // Clean up residual DOM elements (e.g. <br>, empty <p>) and chatInputParts when content is empty.
    // This prevents the cursor from appearing below the placeholder after select-all delete,
    // and also prevents residual newlines from being preserved in chatInputParts.
    if (isEditableEmpty.value) {
      clearResidualDom()
      chatInputParts.value = getImageParts()
    }

    markSyncing()
  }

  // Parts changes made here already match the editable DOM; tell the parts watcher
  // not to re-render, which would reset the caret.
  const markSyncing = () => {
    isSyncingFromEditable.value = true
    nextTick(() => {
      isSyncingFromEditable.value = false
    })
  }

  const removeAtSymbolBeforeCursor = (range: Range) => {
    if (range.startContainer.nodeType !== Node.TEXT_NODE) return

    const textNode = range.startContainer as Text
    const offset = range.startOffset
    if (offset > 0 && textNode.data[offset - 1] === '@') {
      textNode.data = textNode.data.slice(0, offset - 1) + textNode.data.slice(offset)
      range.setStart(textNode, offset - 1)
      range.collapse(true)
    }
  }

  const buildChipRef = (chipType: 'doc' | 'chat', ref: DocOption | ChatOption): ContextDocRef | ContextPastChatRef => {
    if (chipType === 'doc') {
      const doc = ref as DocOption
      return { absPath: doc.absPath, name: doc.name, type: doc.type }
    }
    const chat = ref as ChatOption
    return { taskId: chat.id, title: chat.title }
  }

  const getEditableRange = (): Range | null => {
    const selection = window.getSelection()
    if (!selection || selection.rangeCount === 0) return null
    const range = selection.getRangeAt(0)
    if (!editableRef.value || !editableRef.value.contains(range.startContainer)) return null
    return range
  }

  const insertChipAtCursor = (chipType: 'doc' | 'chat', ref: DocOption | ChatOption, label: string) => {
    if (!editableRef.value) return
    restoreSelection()

    let range = getEditableRange()
    if (!range) {
      // Ensure a deterministic fallback when selection is missing (mouse path).
      moveCaretToEnd()
      range = getEditableRange()
    }
    if (!range) return

    const selection = window.getSelection()
    if (!selection) return
    removeAtSymbolBeforeCursor(range)

    const chipRef = buildChipRef(chipType, ref)
    const chip = createChipElement(chipType, chipRef, label)
    range.deleteContents()
    range.insertNode(chip)

    // Add spacer after chip and move cursor after it
    const spacer = document.createTextNode(' ')
    chip.after(spacer)

    const newRange = document.createRange()
    newRange.setStart(spacer, 1)
    newRange.collapse(true)
    selection.removeAllRanges()
    selection.addRange(newRange)

    saveSelection()
    syncDraftPartsFromEditable()
  }

  const appendImagePart = (imagePart: ImageContentPart) => {
    chatInputParts.value = [...getImageParts(), imagePart, ...chatInputParts.value.filter((part) => part.type !== 'image')]
    markSyncing()
  }

  /**
   * Remove an attached image by its position among the image parts.
   */
  const removeImagePart = (imageIndex: number) => {
    const images = getImageParts()
    if (imageIndex < 0 || imageIndex >= images.length) return
    images.splice(imageIndex, 1)
    chatInputParts.value = [...images, ...chatInputParts.value.filter((part) => part.type !== 'image')]
    markSyncing()
  }

  /**
   * Insert a command chip (slash command) at the current cursor position.
   * @param command - The slash command string (e.g., '/summary-to-doc')
   * @param label - Display label for the chip
   */
  const insertCommandChip = (command: string, label: string) => {
    if (!editableRef.value) return
    restoreSelection()

    let range = getEditableRange()
    if (!range) {
      moveCaretToEnd()
      range = getEditableRange()
    }
    if (!range) return

    const selection = window.getSelection()
    if (!selection) return

    const chipRef: ContextCommandRef = { command, label }
    const chip = createChipElement('command', chipRef, label)
    range.deleteContents()
    range.insertNode(chip)

    // Add spacer after chip and move cursor after it
    const spacer = document.createTextNode(' ')
    chip.after(spacer)

    const newRange = document.createRange()
    newRange.setStart(spacer, 1)
    newRange.collapse(true)
    selection.removeAllRanges()
    selection.addRange(newRange)

    saveSelection()
    syncDraftPartsFromEditable()
  }

  /**
   * Insert a command chip with path (from knowledge base) at the current cursor position.
   * @param command - The slash command string (e.g., '/my-command')
   * @param label - Display label for the chip
   * @param path - Absolute path to the command file in knowledge base
   */
  const insertCommandChipWithPath = (command: string, label: string, path: string) => {
    if (!editableRef.value) return
    restoreSelection()

    let range = getEditableRange()
    if (!range) {
      moveCaretToEnd()
      range = getEditableRange()
    }
    if (!range) return

    const selection = window.getSelection()
    if (!selection) return

    // Remove trailing slash before cursor if present
    removeSlashBeforeCursor(range)

    const chipRef: ContextCommandRef = { command, label, path }
    const chip = createChipElement('command', chipRef, label)
    range.deleteContents()
    range.insertNode(chip)

    // Add spacer after chip and move cursor after it
    const spacer = document.createTextNode(' ')
    chip.after(spacer)

    const newRange = document.createRange()
    newRange.setStart(spacer, 1)
    newRange.collapse(true)
    selection.removeAllRanges()
    selection.addRange(newRange)

    saveSelection()
    syncDraftPartsFromEditable()
  }

  /**
   * Insert a skill chip at the current cursor position.
   * @param ref - The skill reference with skillName and optional description
   * @param label - Display label for the chip
   */
  const insertSkillChip = (ref: ContextSkillRef, label: string) => {
    if (!editableRef.value) return
    restoreSelection()

    let range = getEditableRange()
    if (!range) {
      moveCaretToEnd()
      range = getEditableRange()
    }
    if (!range) return

    const selection = window.getSelection()
    if (!selection) return
    removeAtSymbolBeforeCursor(range)

    const chip = createChipElement('skill', ref, label)
    range.deleteContents()
    range.insertNode(chip)

    // Add spacer after chip and move cursor after it
    const spacer = document.createTextNode(' ')
    chip.after(spacer)

    const newRange = document.createRange()
    newRange.setStart(spacer, 1)
    newRange.collapse(true)
    selection.removeAllRanges()
    selection.addRange(newRange)

    saveSelection()
    syncDraftPartsFromEditable()
  }

  /**
   * Remove slash character before cursor position.
   */
  const removeSlashBeforeCursor = (range: Range) => {
    if (range.startContainer.nodeType !== Node.TEXT_NODE) return

    const textNode = range.startContainer as Text
    const offset = range.startOffset
    if (offset > 0 && textNode.data[offset - 1] === '/') {
      textNode.data = textNode.data.slice(0, offset - 1) + textNode.data.slice(offset)
      range.setStart(textNode, offset - 1)
      range.collapse(true)
    }
  }

  // New: Wrapper for handleInputChange to pass mode
  const handleEditableKeyDown = (e: KeyboardEvent, mode: 'create' | 'edit' = 'create') => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault()
      if (shouldBlockEnterSend?.()) {
        return
      }
      handleSendClick('send')
      return
    }

    // Recall sent inputs with the arrow keys, only where the caret cannot move any further.
    const isPlainArrow = (e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey
    if (isPlainArrow && mode === 'create' && !e.isComposing) {
      const older = e.key === 'ArrowUp'
      if (isCaretOnEdgeLine(older ? 'first' : 'last') && navigateInputHistory(older ? 'older' : 'newer')) {
        e.preventDefault()
        // Wait for the parts watcher to render the recalled content
        nextTick(moveCaretToEnd)
      }
      return
    }

    if (e.key === '@' && !e.isComposing) {
      // Use setTimeout (macrotask) instead of nextTick (microtask)
      // so '@' is inserted into editable first, then focus switches to search input
      setTimeout(() => {
        saveSelection()
        handleAddContextClick(editableRef.value, mode)
      }, 0)
    }

    // Trigger command popup when '/' is pressed
    if (e.key === '/' && !e.isComposing && handleShowCommandPopup) {
      setTimeout(() => {
        // Only open when actual '/' was inserted (IME may insert '、' etc. for the same key).
        if (getCharBeforeCaret() !== '/') return
        if (!shouldTriggerCommandPopupForSlash()) return
        saveSelection()
        handleShowCommandPopup(editableRef.value)
      }, 0)
    }
  }

  const handleEditableInput = () => {
    syncDraftPartsFromEditable()
  }

  const handleEditableClick = (e: MouseEvent) => {
    const target = e.target as HTMLElement
    if (target?.dataset?.mentionRemove) {
      const chip = target.closest('.mention-chip')
      if (chip) {
        chip.remove()
        syncDraftPartsFromEditable()
      }
      return
    }

    const chip = target?.closest('.mention-chip') as HTMLElement | null
    if (!chip) return

    if (chip.dataset.chipType === 'doc') {
      handleChipClick?.('doc', parseKbChipElement(chip))
      return
    }
    if (chip.dataset.chipType === 'chat') {
      handleChipClick?.('chat', parseChatChipElement(chip))
      return
    }
    if (chip.dataset.chipType === 'command') {
      handleChipClick?.('command', parseCommandChipElement(chip))
    }
    if (chip.dataset.chipType === 'skill') {
      handleChipClick?.('skill', parseSkillChipElement(chip))
    }
  }

  return {
    // State
    isEditableEmpty,
    savedSelection,
    isSyncingFromEditable,

    // Selection management
    saveSelection,
    restoreSelection,
    moveCaretToEnd,

    // Content extraction
    extractContentParts,
    extractPlainTextFromParts,

    // State management
    updateEditableEmptyState,

    // Rendering
    renderFromParts,

    // Sync & insertion
    syncDraftPartsFromEditable,
    insertChipAtCursor,
    appendImagePart,
    removeImagePart,
    insertCommandChip,
    insertCommandChipWithPath,
    insertSkillChip,

    // DOM creation (exposed for potential external use)
    createChipElement,
    handleEditableKeyDown,
    handleEditableInput,
    handleEditableClick
  }
}
