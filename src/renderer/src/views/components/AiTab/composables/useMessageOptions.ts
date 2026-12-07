import { ref } from 'vue'
import type { ChatMessage, MessageContent } from '../types'
import type { WebviewMessage } from '@shared/WebviewMessage'
import { useSessionState, type SessionState } from './useSessionState'

const logger = createRendererLogger('ai.messageOptions')

/**
 * Composable for follow-up question interaction.
 * A preset option is sent as soon as it is clicked; a custom answer is typed
 * into the input row and sent with Enter (Shift+Enter inserts a newline) or the
 * submit button. The same button reads "skip" while the input is empty.
 * A multi-select question toggles options on click instead and sends every
 * chosen option, plus the custom answer if any, on submit.
 */
export function useMessageOptions() {
  const { currentSession, attachTabContext } = useSessionState()

  const messageCustomInputs = ref<Record<string, string>>({})

  const handleCustomInputChange = (message: ChatMessage, value: string) => {
    messageCustomInputs.value[message.id] = value
  }

  const getCustomInput = (message: ChatMessage): string => {
    return messageCustomInputs.value[message.id] || ''
  }

  const hasCustomInput = (message: ChatMessage): boolean => {
    return getCustomInput(message).trim().length > 0
  }

  const messageSelections = ref<Record<string, string[]>>({})

  const isMultiSelect = (message: ChatMessage): boolean => {
    return typeof message.content === 'object' && !!(message.content as MessageContent).multiSelect
  }

  const isOptionSelected = (message: ChatMessage, option: string): boolean => {
    return (messageSelections.value[message.id] ?? []).includes(option)
  }

  const handleOptionToggle = (message: ChatMessage, option: string) => {
    const selected = messageSelections.value[message.id] ?? []
    messageSelections.value[message.id] = selected.includes(option) ? selected.filter((item) => item !== option) : [...selected, option]
  }

  const hasAnswer = (message: ChatMessage): boolean => {
    return hasCustomInput(message) || (messageSelections.value[message.id] ?? []).length > 0
  }

  const isOptionAnswered = (message: ChatMessage): boolean => {
    return !!message.selectedOption || !!message.skipped
  }

  const sendFollowupResponse = async (session: SessionState, message: ChatMessage, askResponse: WebviewMessage['askResponse'], text: string) => {
    try {
      const messageRsp: WebviewMessage = { type: 'askResponse', askResponse, text }
      logger.info('Send message to main process', { data: messageRsp })

      const response = await window.api.sendToMain(attachTabContext(messageRsp))
      logger.info('Main process response', { data: response })

      session.responseLoading = true
    } catch (error) {
      // The answer never reached the agent, so reopen the question
      message.selectedOption = undefined
      message.skipped = undefined
      logger.error('Failed to send message to main process', { error: error })
    }
  }

  const handleOptionChoose = async (message: ChatMessage, option: string) => {
    const session = currentSession.value
    if (!session || isOptionAnswered(message)) return

    message.selectedOption = option
    await sendFollowupResponse(session, message, 'optionResponse', option)
  }

  const handleOptionSubmit = async (message: ChatMessage) => {
    const custom = getCustomInput(message).trim()
    // Chosen options are sent in the order the question listed them, one per line
    const chosen = isMultiSelect(message)
      ? ((message.content as MessageContent).options ?? []).filter((option) => isOptionSelected(message, option))
      : []
    const content = [...chosen, ...(custom ? [custom] : [])].join('\n')
    if (!content) return

    await handleOptionChoose(message, content)
  }

  const handleOptionSkip = async (message: ChatMessage) => {
    const session = currentSession.value
    if (!session || isOptionAnswered(message)) return

    message.skipped = true
    await sendFollowupResponse(session, message, 'noButtonClicked', '')
  }

  const handleCustomInputKeydown = (message: ChatMessage, e: KeyboardEvent) => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return

    e.preventDefault()
    handleOptionSubmit(message)
  }

  return {
    messageCustomInputs,
    handleCustomInputChange,
    getCustomInput,
    hasCustomInput,
    isMultiSelect,
    isOptionSelected,
    handleOptionToggle,
    hasAnswer,
    isOptionAnswered,
    handleOptionChoose,
    handleOptionSubmit,
    handleOptionSkip,
    handleCustomInputKeydown
  }
}
