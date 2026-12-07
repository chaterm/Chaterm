import { computed, defineComponent, h, mergeProps, reactive, ref, nextTick } from 'vue'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { message, notification } from 'ant-design-vue'
import AiTab from '../index.vue'
import SubagentsCard from '../components/SubagentsCard.vue'
import type { ChatTab } from '../composables/useSessionState'
import type { ChatMessage, HistoryItem } from '../types'

const mocks = vi.hoisted(() => ({
  state: {} as ReturnType<typeof createMockState>,
  eventBus: { emit: vi.fn(), on: vi.fn(), off: vi.fn() },
  contextMenuShow: vi.fn(),
  contextMenuHide: vi.fn(),
  unsubscribeExplainResponse: vi.fn(),
  getGlobalState: vi.fn()
}))

vi.mock('../composables/useSessionState', () => ({ useSessionState: () => mocks.state.session }))
vi.mock('../composables/useAutoScroll', () => ({ useAutoScroll: () => mocks.state.autoScroll }))
vi.mock('../composables/useAiChatSearch', () => ({ useAiChatSearch: () => mocks.state.aiChatSearch }))
vi.mock('../composables/useChatNavRail', () => ({ useChatNavRail: () => mocks.state.chatNavRail }))
vi.mock('../composables/useChatHistory', () => ({ useChatHistory: () => mocks.state.chatHistory }))
vi.mock('../composables/useChatMessages', () => ({ useChatMessages: () => mocks.state.chatMessages }))
vi.mock('../composables/useCommandInteraction', () => ({ useCommandInteraction: () => mocks.state.commandInteraction }))
vi.mock('../composables/useEventBusListeners', () => ({ useEventBusListeners: vi.fn() }))
vi.mock('../composables/useHostState', () => ({ useHostState: () => mocks.state.hostState }))
vi.mock('../composables/useMessageOptions', () => ({ useMessageOptions: () => mocks.state.messageOptions }))
vi.mock('../composables/useModelConfiguration', () => ({ useModelConfiguration: () => mocks.state.modelConfiguration }))
vi.mock('../composables/useStateSnapshot', () => ({ useStateSnapshot: () => mocks.state.stateSnapshot }))
vi.mock('../composables/useTabManagement', () => ({ useTabManagement: () => mocks.state.tabManagement }))
vi.mock('../composables/useTodo', () => ({ useTodo: () => mocks.state.todo }))
vi.mock('../composables/useWatchers', () => ({ useWatchers: vi.fn() }))
vi.mock('../composables/useExportChat', () => ({ useExportChat: () => mocks.state.exportChat }))
vi.mock('@/composables/useInteractiveInput', () => ({ useInteractiveInput: () => mocks.state.interactiveInput }))
vi.mock('@/utils/domUtils', () => ({ isFocusInAiTab: vi.fn(() => true) }))
vi.mock('@/utils/eventBus', () => ({ default: mocks.eventBus }))
vi.mock('@/utils/perf', () => ({ mark: vi.fn() }))
vi.mock('@/locales', () => ({ default: { global: { t: (key: string) => (key === 'ai.favorite' ? 'Favorites' : key) } } }))
vi.mock('@renderer/agent/storage/state', () => ({ getGlobalState: mocks.getGlobalState }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('../components/InputSendContainer.vue', () => ({ default: defineComponent({ setup: () => () => h('div') }) }))
vi.mock('../components/AiChatSearchBar.vue', () => ({ default: defineComponent({ setup: () => () => h('div') }) }))
vi.mock('../components/ChatNavRail.vue', () => ({ default: defineComponent({ setup: () => () => h('div') }) }))
vi.mock('../components/format/markdownRenderer.vue', () => ({ default: defineComponent({ setup: () => () => h('div') }) }))
vi.mock('../components/DbQueryResultCard.vue', () => ({ default: defineComponent({ setup: () => () => h('div') }) }))
vi.mock('../components/todo/TodoInlineDisplay.vue', () => ({ default: defineComponent({ setup: () => () => h('div') }) }))
vi.mock('../components/message/UserMessage.vue', () => ({ default: defineComponent({ setup: () => () => h('div') }) }))
vi.mock('@/components/agent/CommandInteractionInput.vue', () => ({
  default: defineComponent({
    name: 'CommandInteractionInput',
    props: { visible: Boolean },
    setup: () => () => h('div')
  })
}))
vi.mock('@/components/agent/CommandInputBar.vue', () => ({
  default: defineComponent({
    name: 'CommandInputBar',
    props: {
      commandId: String,
      startedAt: Number,
      lastOutputAt: Number,
      forceVisible: Boolean,
      submitInput: Function,
      canBackground: Boolean,
      background: Function
    },
    emits: ['cancel'],
    setup: () => () => h('div', { class: 'command-input-bar-stub' })
  })
}))
vi.mock('@views/components/Database/components/ConnectionPicker.vue', () => ({ default: defineComponent({ setup: () => () => h('div') }) }))
vi.mock('@views/components/Database/components/DatabasePicker.vue', () => ({ default: defineComponent({ setup: () => () => h('div') }) }))
vi.mock('@views/components/Database/components/SchemaPicker.vue', () => ({ default: defineComponent({ setup: () => () => h('div') }) }))
vi.mock('@ant-design/icons-vue', () => {
  const Icon = defineComponent({ setup: () => () => h('span') })
  return {
    BookOutlined: Icon,
    BranchesOutlined: Icon,
    CheckCircleFilled: Icon,
    CheckCircleOutlined: Icon,
    CheckOutlined: Icon,
    ClockCircleFilled: Icon,
    ClockCircleOutlined: Icon,
    CloseCircleFilled: Icon,
    CloseOutlined: Icon,
    ClusterOutlined: Icon,
    CompressOutlined: Icon,
    CopyOutlined: Icon,
    DeleteOutlined: Icon,
    DislikeOutlined: Icon,
    DownOutlined: Icon,
    EditOutlined: Icon,
    EllipsisOutlined: Icon,
    ExportOutlined: Icon,
    FileAddOutlined: Icon,
    FileTextOutlined: Icon,
    LikeOutlined: Icon,
    LoadingOutlined: Icon,
    MinusCircleFilled: Icon,
    PlayCircleOutlined: Icon,
    ReloadOutlined: Icon,
    RightOutlined: Icon,
    SearchOutlined: Icon,
    StarFilled: Icon,
    StarOutlined: Icon,
    ThunderboltOutlined: Icon,
    UndoOutlined: Icon
  }
})

const childStub = defineComponent({ setup: () => () => h('div') })
const contextMenuStub = defineComponent({
  setup(_, { expose, slots }) {
    expose({ show: mocks.contextMenuShow, hide: mocks.contextMenuHide })
    return () => h('div', { class: 'v-contextmenu' }, slots.default?.())
  }
})
const contextMenuItemStub = defineComponent({
  inheritAttrs: false,
  setup(_, { attrs, slots }) {
    return () => h('button', { ...attrs, class: 'context-menu-item' }, slots.default?.())
  }
})
const tabsStub = defineComponent({
  inheritAttrs: false,
  setup(_, { slots }) {
    return () => h('div', { class: 'tabs-stub' }, [slots.default?.(), slots.rightExtra?.()])
  }
})
const tabPaneStub = defineComponent({
  inheritAttrs: false,
  setup(_, { slots }) {
    return () => h('section', { class: 'tab-pane-stub' }, [slots.tab?.(), slots.default?.()])
  }
})
const inputStub = defineComponent({
  inheritAttrs: false,
  props: ['value', 'modelValue', 'size'],
  emits: ['update:value', 'pressEnter'],
  setup(props, { attrs, slots, emit, expose }) {
    const input = ref<HTMLInputElement | null>(null)
    expose({ focus: () => input.value?.focus() })
    return () =>
      h('span', [
        slots.prefix?.(),
        h(
          'input',
          mergeProps(attrs, {
            ref: input,
            value: props.value ?? props.modelValue,
            onInput: (event: Event) => emit('update:value', (event.target as HTMLInputElement).value),
            onKeydown: (event: KeyboardEvent) => {
              if (event.key === 'Enter') emit('pressEnter', event)
            }
          })
        )
      ])
  }
})
const textareaStub = defineComponent({
  inheritAttrs: false,
  props: ['value', 'placeholder', 'disabled'],
  emits: ['input', 'keydown'],
  setup(props, { attrs, emit }) {
    return () =>
      h(
        'textarea',
        mergeProps(attrs, {
          value: props.value,
          placeholder: props.placeholder,
          disabled: props.disabled,
          onInput: (event: Event) => emit('input', event),
          onKeydown: (event: KeyboardEvent) => emit('keydown', event)
        })
      )
  }
})
const buttonStub = defineComponent({
  inheritAttrs: false,
  setup(_, { attrs, slots }) {
    return () => h('button', attrs, [slots.default?.(), slots.icon?.()])
  }
})
const dropdownStub = defineComponent({
  setup(_, { slots }) {
    return () => h('div', [slots.default?.(), slots.overlay?.()])
  }
})
const menuStub = defineComponent({
  setup(_, { slots }) {
    return () => h('div', slots.default?.())
  }
})
const menuItemStub = defineComponent({
  inheritAttrs: false,
  setup(_, { attrs, slots }) {
    return () => h('div', attrs, slots.default?.())
  }
})
const tooltipStub = defineComponent({
  setup(_, { slots }) {
    return () => h('span', slots.default?.())
  }
})

const createSession = (): ChatTab['session'] => ({
  chatHistory: [],
  lastChatMessageId: '',
  responseLoading: false,
  showRetryButton: false,
  showSendButton: true,
  buttonsDisabled: false,
  isExecutingCommand: false,
  lastStreamMessage: null,
  lastPartialMessage: null,
  lastStateChatermMessages: null,
  shouldStickToBottom: true,
  isCancelled: false,
  messageQueue: [],
  backgroundCommands: []
})

const createMockState = () => {
  const tab: ChatTab = {
    id: 'tab-1',
    title: 'Chat 1',
    hosts: [],
    chatType: 'agent',
    autoUpdateHost: true,
    session: createSession(),
    modelValue: 'test-model',
    welcomeTip: 'Welcome'
  }
  const chatTabs = ref([tab])
  const currentChatId = ref('tab-1')
  const currentTab = computed(() => chatTabs.value[0])
  const currentSession = computed(() => currentTab.value.session)
  const session = {
    chatTabs,
    currentChatId,
    currentTab,
    currentSession,
    isEmptyTab: vi.fn(() => true),
    isLastMessage: vi.fn(() => false),
    messageFeedbacks: ref({}),
    buttonsDisabled: ref(false),
    shouldStickToBottom: ref(true),
    getTabUserAssistantPairs: vi.fn((): unknown[] => []),
    getTabHasOlderHistory: vi.fn(() => false),
    getTabChatTypeValue: vi.fn(() => 'agent'),
    getTabLastChatMessageId: vi.fn(() => ''),
    getTabResponseLoading: vi.fn(() => false)
  }

  const autoScroll = {
    chatContainer: ref(null),
    chatResponse: ref(null),
    historyTopSentinel: ref(null),
    scrollToBottom: vi.fn(),
    scrollToBottomWithRetry: vi.fn(),
    initializeAutoScroll: vi.fn(),
    handleTabSwitch: vi.fn(),
    getMessagePairStyle: vi.fn(() => ({}))
  }
  const aiChatSearch = {
    isSearchOpen: ref(false),
    searchTerm: ref(''),
    matchCount: ref(0),
    currentMatchIndex: ref(0),
    searchFocusToken: ref(0),
    openSearch: vi.fn(),
    closeSearch: vi.fn(),
    findNext: vi.fn(),
    findPrevious: vi.fn()
  }
  const chatNavRail = {
    markers: ref([]),
    isVisible: ref(false),
    activePairIndex: ref(-1),
    jumpTo: vi.fn()
  }
  const historyOne: HistoryItem = {
    chatContent: [],
    id: 'history-1',
    chatTitle: 'History 1',
    isFavorite: false,
    isEditing: false,
    editingTitle: 'History 1'
  }
  const historyTwo: HistoryItem = {
    chatContent: [],
    id: 'history-2',
    chatTitle: 'History 2',
    isFavorite: true,
    isEditing: true,
    editingTitle: 'History 2 edited'
  }
  const historyGroup = { dateLabel: 'Favorites', items: [historyOne, historyTwo] }
  const refreshHistoryList = vi.fn()
  const loadMoreHistory = vi.fn()
  const editHistory = vi.fn((history: HistoryItem) => {
    history.isEditing = true
  })
  const saveHistoryTitle = vi.fn((history: HistoryItem) => {
    history.isEditing = false
  })
  const cancelEdit = vi.fn((history: HistoryItem) => {
    history.isEditing = false
  })
  const toggleFavorite = vi.fn((history: HistoryItem) => {
    history.isFavorite = !history.isFavorite
  })
  const chatHistory = {
    historySearchValue: ref(''),
    showOnlyFavorites: ref(false),
    historySourceFilter: ref('all'),
    contentMatches: ref(new Map([['history-1', '...restart nginx...']])),
    foldedRunCounts: ref(new Map([['history-1', 3]])),
    hasScheduledHistory: ref(true),
    toggleScheduledRuns: vi.fn(),
    isLoadingMore: ref(false),
    groupedPaginatedHistory: ref([historyGroup]),
    hasMoreHistory: ref(true),
    loadMoreHistory,
    handleIntersection: vi.fn(),
    editHistory,
    saveHistoryTitle,
    cancelEdit,
    deleteHistory: vi.fn(),
    toggleFavorite,
    loadHistoryList: vi.fn(),
    refreshHistoryList
  }
  const chatMessages = {
    markdownRendererRefs: ref({}),
    sendMessage: vi.fn(),
    sendMessageWithContent: vi.fn(),
    messageQueue: { sendNow: vi.fn(), remove: vi.fn(), edit: vi.fn(), move: vi.fn() },
    setMarkdownRendererRef: vi.fn(),
    formatParamValue: vi.fn((value: unknown) => value),
    handleFeedback: vi.fn(),
    getMessageFeedback: vi.fn(),
    handleTruncateAndSend: vi.fn(),
    handleSummarizeToKnowledge: vi.fn(),
    handleSummarizeToSkill: vi.fn(),
    stopBackgroundCommand: vi.fn()
  }
  const commandInteraction = {
    handleApplyCommand: vi.fn(),
    handleCopyContent: vi.fn(),
    handleRejectContent: vi.fn(),
    handleApproveCommand: vi.fn(),
    handleApproveAndAutoApproveReadOnly: vi.fn(),
    handleApproveAndAutoApprove: vi.fn(),
    handleCancel: vi.fn(),
    handleRetry: vi.fn()
  }
  const hostState = { updateHosts: vi.fn(), updateHostsForCommandMode: vi.fn(), getCurentTabAssetInfo: vi.fn() }
  const customInput = ref('')
  const messageOptions = {
    customInput,
    handleCustomInputChange: vi.fn(),
    getCustomInput: vi.fn(() => customInput.value),
    hasCustomInput: vi.fn(() => customInput.value.trim().length > 0),
    isMultiSelect: vi.fn(() => false),
    isOptionSelected: vi.fn(() => false),
    handleOptionToggle: vi.fn(),
    hasAnswer: vi.fn(() => customInput.value.trim().length > 0),
    isOptionAnswered: vi.fn((message: ChatMessage) => !!message.selectedOption || !!message.skipped),
    handleOptionChoose: vi.fn(),
    handleOptionSubmit: vi.fn(),
    handleOptionSkip: vi.fn(),
    handleCustomInputKeydown: vi.fn()
  }
  const modelConfiguration = {
    hasAvailableModels: ref(true),
    initModel: vi.fn(),
    checkModelConfig: vi.fn(),
    initModelOptions: vi.fn(),
    refreshModelOptions: vi.fn()
  }
  const stateSnapshot = { getCurrentState: vi.fn(), restoreState: vi.fn(), emitStateChange: vi.fn() }
  const tabManagement = {
    createNewEmptyTab: vi.fn(),
    restoreHistoryTab: vi.fn(),
    loadOlderHistoryForTab: vi.fn(),
    handleTabRemove: vi.fn(),
    renameTab: vi.fn(),
    editingTabId: ref<string | null>(null),
    editingTitle: ref(''),
    cancelTabRename: vi.fn(),
    handleRenameKeydown: vi.fn(),
    handleTabMenuClick: vi.fn()
  }
  const todo = {
    currentTodos: ref([]),
    shouldShowTodoAfterMessage: vi.fn(() => false),
    getTodosForMessage: vi.fn(),
    markLatestMessageWithTodoUpdate: vi.fn(),
    clearTodoState: vi.fn()
  }
  const runningCommands = ref(
    new Map<
      string,
      { commandId: string; taskId: string; startedAt: number; lastOutputAt: number | null; running: boolean; canBackground?: boolean }
    >()
  )
  const interactionStates = ref(new Map<string, { visible: boolean; commandId: string; interactionType: string }>())
  const interactiveInput = {
    runningCommands,
    interactionStates,
    getInteractionStateForTab: vi.fn((tabId: string) => interactionStates.value.get(tabId)),
    getRunningCommandForTab: vi.fn((tabId: string) => runningCommands.value.get(tabId)),
    submitInteraction: vi.fn(),
    cancelInteraction: vi.fn(),
    backgroundCommand: vi.fn(),
    dismissInteraction: vi.fn(),
    suppressInteraction: vi.fn(),
    unsuppressInteraction: vi.fn(),
    clearError: vi.fn()
  }
  const exportChat = { exportChat: vi.fn() }
  return {
    session,
    autoScroll,
    aiChatSearch,
    chatNavRail,
    chatHistory,
    chatMessages,
    commandInteraction,
    hostState,
    messageOptions,
    modelConfiguration,
    stateSnapshot,
    tabManagement,
    todo,
    interactiveInput,
    exportChat
  }
}

const globalStubs = {
  'a-tabs': tabsStub,
  'a-tab-pane': tabPaneStub,
  'a-input': inputStub,
  'a-textarea': textareaStub,
  'a-button': buttonStub,
  'a-dropdown': dropdownStub,
  'a-menu': menuStub,
  'a-menu-item': menuItemStub,
  'a-tooltip': tooltipStub,
  'v-contextmenu': contextMenuStub,
  'v-contextmenu-item': contextMenuItemStub,
  AiChatSearchBar: childStub,
  ChatNavRail: childStub,
  ConnectionPicker: childStub,
  DatabasePicker: childStub,
  SchemaPicker: childStub,
  InputSendContainer: childStub,
  MarkdownRenderer: childStub,
  DbQueryResultCard: childStub,
  TodoInlineDisplay: childStub,
  UserMessage: childStub
}

describe('AiTab changed interactions', () => {
  let wrapper: VueWrapper

  beforeEach(async () => {
    mocks.state = createMockState()
    mocks.getGlobalState.mockResolvedValue({})
    vi.clearAllMocks()
    const onCommandExplainResponse = vi.fn(() => mocks.unsubscribeExplainResponse)
    Object.assign(window, {
      api: { onCommandExplainResponse, sendToMain: vi.fn(), getTaskList: vi.fn() }
    })
    localStorage.clear()
    wrapper = mount(AiTab, {
      attachTo: document.body,
      props: { toggleSidebar: vi.fn() },
      global: { stubs: globalStubs, mocks: { $t: (key: string) => key } }
    })
    await flushPromises()
    await nextTick()
  })

  afterEach(() => {
    wrapper.unmount()
    document.body.replaceChildren()
  })

  describe('follow-up question card', () => {
    const mountFollowup = async (content: Record<string, unknown>, overrides: Partial<ChatMessage> = {}, isLast = true) => {
      const message = reactive({
        id: 'followup-1',
        role: 'assistant',
        ask: 'followup',
        content,
        ...overrides
      }) as ChatMessage
      const later = { id: 'later', role: 'assistant', content: 'moved on', ask: '', say: 'text' } as ChatMessage
      mocks.state.session.chatTabs.value[0].session.chatHistory = isLast ? [message] : [message, later]
      mocks.state.session.getTabUserAssistantPairs.mockReturnValue([
        { user: { message: { id: 'user-1', role: 'user', content: 'hi', ts: 1 } }, assistants: [{ message, historyIndex: 0 }] }
      ] as never)
      mocks.state.session.isEmptyTab.mockReturnValue(false)
      wrapper.unmount()
      wrapper = mount(AiTab, {
        attachTo: document.body,
        props: { toggleSidebar: vi.fn() },
        global: { stubs: globalStubs, mocks: { $t: (key: string) => key } }
      })
      await flushPromises()
      await nextTick()
      return message
    }

    it('docks the card above the input box, below the question', async () => {
      await mountFollowup({ title: 'Next step', question: 'How to proceed?', options: ['Read only'] })

      expect(wrapper.find('.message-actions .followup-options').exists()).toBe(false)
      expect(wrapper.find('.bottom-container .followup-options').exists()).toBe(true)
    })

    it('renders the title, numbered options and a skip button', async () => {
      await mountFollowup({ title: 'Next step', question: 'How to proceed?', options: ['Read only', 'Plan A'] })

      expect(wrapper.get('.followup-title').text()).toBe('Next step')
      const options = wrapper.findAll('.followup-option')
      expect(options.map((o) => o.get('.followup-option-index').text())).toEqual(['1', '2'])
      expect(options.map((o) => o.get('.followup-option-label').text())).toEqual(['Read only', 'Plan A'])
      expect(wrapper.get('.followup-skip-btn').text()).toBe('ai.skip')
      expect(wrapper.find('.followup-custom button:not(.followup-skip-btn)').exists()).toBe(false)
    })

    it('answers immediately when an option is clicked', async () => {
      const message = await mountFollowup({ question: 'How to proceed?', options: ['Read only', 'Plan A'] })

      await wrapper.findAll('.followup-option')[1].trigger('click')

      expect(mocks.state.messageOptions.handleOptionChoose).toHaveBeenCalledExactlyOnceWith(message, 'Plan A')
      expect(wrapper.find('.followup-title').exists()).toBe(false)
    })

    it('swaps skip for submit once a custom answer is typed', async () => {
      const message = await mountFollowup({ question: 'How to proceed?', options: ['Read only', 'Plan A'] })
      const { messageOptions } = mocks.state

      await wrapper.get('.followup-skip-btn').trigger('click')
      expect(messageOptions.handleOptionSkip).toHaveBeenCalledExactlyOnceWith(message)

      messageOptions.customInput.value = 'my own plan'
      await nextTick()
      expect(wrapper.find('.followup-skip-btn').exists()).toBe(false)
      const submit = wrapper.get('.followup-custom .followup-action-btn')
      expect(submit.text()).toBe('ai.submit')

      await submit.trigger('click')
      expect(messageOptions.handleOptionSubmit).toHaveBeenCalledExactlyOnceWith(message)
    })

    it('forwards typing and key presses of the custom answer', async () => {
      const message = await mountFollowup({ question: 'How to proceed?', options: ['Read only', 'Plan A'] })
      const { messageOptions } = mocks.state
      const textarea = wrapper.get('.followup-custom textarea')

      await textarea.setValue('typed answer')
      expect(messageOptions.handleCustomInputChange).toHaveBeenCalledWith(message, 'typed answer')

      await textarea.trigger('keydown', { key: 'Enter' })
      expect(messageOptions.handleCustomInputKeydown).toHaveBeenCalledWith(message, expect.objectContaining({ key: 'Enter' }))
    })

    it('replaces the card with the recorded answer once answered', async () => {
      await mountFollowup({ question: 'How to proceed?', options: ['Read only', 'Plan A'] }, { selectedOption: 'Plan A' })

      expect(wrapper.find('.followup-options').exists()).toBe(false)
      const answer = wrapper.get('.followup-answer')
      expect(answer.text()).toBe('Plan A')
      expect(answer.classes('is-skipped')).toBe(false)
    })

    it('records a skipped question with the skip label', async () => {
      await mountFollowup({ question: 'How to proceed?', options: ['Read only', 'Plan A'] }, { skipped: true })

      expect(wrapper.find('.followup-options').exists()).toBe(false)
      const answer = wrapper.get('.followup-answer')
      expect(answer.text()).toBe('ai.skip')
      expect(answer.classes('is-skipped')).toBe(true)
    })

    it('keeps the recorded answer after the question is no longer the last message', async () => {
      await mountFollowup({ title: 'Next step', question: 'How to proceed?', options: ['Read only', 'Plan A'] }, { selectedOption: 'Plan A' }, false)

      expect(wrapper.get('.followup-title').text()).toBe('Next step')
      expect(wrapper.get('.followup-answer').text()).toBe('Plan A')
    })

    it('shows no answer record while the question is unanswered', async () => {
      await mountFollowup({ question: 'How to proceed?', options: ['Read only', 'Plan A'] })

      expect(wrapper.find('.followup-answer').exists()).toBe(false)
    })

    it('shows no answer record for other ask types', async () => {
      await mountFollowup({ question: 'Run it?', options: ['Yes', 'No'] }, { ask: 'command', selectedOption: 'Yes' })

      expect(wrapper.find('.followup-answer').exists()).toBe(false)
    })

    it('locks the card while the question is still streaming', async () => {
      await mountFollowup({ question: 'How to proceed?', options: ['Read only'] }, { partial: true })

      expect(wrapper.get('.followup-option').attributes('disabled')).toBeDefined()
      expect(wrapper.get('.followup-skip-btn').attributes('disabled')).toBeDefined()
    })

    it('hides the options once the question is no longer the last message', async () => {
      await mountFollowup({ title: 'Next step', question: 'How to proceed?', options: ['Read only'] }, {}, false)

      expect(wrapper.find('.followup-options').exists()).toBe(false)
      expect(wrapper.get('.followup-title').text()).toBe('Next step')
    })

    it('renders no card while the question content is still plain text', async () => {
      await mountFollowup({ question: 'How to proceed?', options: ['Read only'] }, { content: 'raw text' as never })

      expect(wrapper.find('.followup-options').exists()).toBe(false)
    })

    it('renders no card for a question without options', async () => {
      await mountFollowup({ question: 'How to proceed?', options: [] })

      expect(wrapper.find('.followup-options').exists()).toBe(false)
    })
  })

  it('lists the background commands of the tab and stops the one the user picks', async () => {
    expect(wrapper.find('[data-testid="background-commands-panel"]').exists()).toBe(false)

    mocks.state.session.chatTabs.value[0].session.backgroundCommands = [{ id: 'bg-1', command: 'tail -f app.log', host: '10.0.0.1', startedAt: 1000 }]
    await nextTick()

    expect(wrapper.get('[data-testid="background-command-item"]').text()).toContain('tail -f app.log')
    await wrapper.get('[data-testid="background-command-stop"]').trigger('click')
    expect(mocks.state.chatMessages.stopBackgroundCommand).toHaveBeenCalledWith('tab-1', 'bg-1')
  })

  it('mounts the command input bar while a command runs and wires its actions', async () => {
    const { interactiveInput } = mocks.state
    expect(wrapper.find('.command-input-bar-stub').exists()).toBe(false)

    interactiveInput.runningCommands.value.set('tab-1', {
      commandId: 'cmd-1',
      taskId: 'tab-1',
      startedAt: 1000,
      lastOutputAt: 2000,
      running: true,
      canBackground: true
    })
    await nextTick()

    const bar = wrapper.getComponent({ name: 'CommandInputBar' })
    const { submitInput, background, ...barProps } = bar.props() as Record<string, unknown> & {
      submitInput: (id: string, input: string) => Promise<unknown>
      background: (id: string) => Promise<unknown>
    }
    expect(barProps).toEqual({ commandId: 'cmd-1', startedAt: 1000, lastOutputAt: 2000, forceVisible: false, canBackground: true })
    interactiveInput.backgroundCommand.mockResolvedValueOnce({ success: true })
    await expect(background('cmd-1')).resolves.toEqual({ success: true })
    expect(interactiveInput.backgroundCommand).toHaveBeenCalledWith('cmd-1')
    interactiveInput.submitInteraction.mockResolvedValueOnce({ success: true })
    await expect(submitInput('cmd-1', 'yes')).resolves.toEqual({ success: true })
    bar.vm.$emit('cancel', 'cmd-1')
    expect(interactiveInput.submitInteraction).toHaveBeenCalledWith('cmd-1', 'yes', true, 'freeform')
    expect(interactiveInput.cancelInteraction).toHaveBeenCalledWith('cmd-1')
  })

  describe('finished run folding', () => {
    const mountRun = async (responseLoading = false) => {
      const messages = [
        { id: 'cmd', role: 'assistant', content: 'ls', say: 'command', ts: 2000 },
        { id: 'out', role: 'assistant', content: 'a.txt', say: 'command_output', ts: 3000 },
        { id: 'done', role: 'assistant', content: 'All good', say: 'completion_result', ts: 253000 }
      ] as ChatMessage[]
      const tab = mocks.state.session.chatTabs.value[0]
      tab.session.chatHistory = messages
      tab.session.responseLoading = responseLoading
      mocks.state.session.isEmptyTab.mockReturnValue(false)
      mocks.state.session.getTabUserAssistantPairs.mockReturnValue([
        {
          user: { message: { id: 'user-1', role: 'user', content: 'check disk', ts: 1000 }, historyIndex: 0 },
          assistants: messages.map((message, index) => ({ message, historyIndex: index + 1 }))
        }
      ])
      // The mocked state is not reactive, so mount again to render the configured messages
      wrapper.unmount()
      wrapper = mount(AiTab, {
        attachTo: document.body,
        props: { toggleSidebar: vi.fn() },
        global: { stubs: globalStubs, mocks: { $t: (key: string) => key } }
      })
      await flushPromises()
      await nextTick()
    }
    const renderedMessages = () => wrapper.findAll('.assistant-message-container').length

    it('shows only the final reply of a finished run and unfolds the process on click', async () => {
      await mountRun()

      const toggle = wrapper.get('.run-summary-toggle')
      expect(toggle.text()).not.toBe('')
      expect(renderedMessages()).toBe(1)

      await toggle.trigger('click')
      expect(toggle.classes('is-expanded')).toBe(true)
      expect(renderedMessages()).toBe(3)

      await toggle.trigger('click')
      expect(renderedMessages()).toBe(1)
    })

    it('keeps the process visible while the run is still going', async () => {
      await mountRun(true)

      expect(wrapper.find('.run-summary-toggle').exists()).toBe(false)
      expect(renderedMessages()).toBe(3)
    })

    it('unfolds every run while the chat search is open', async () => {
      mocks.state.aiChatSearch.isSearchOpen.value = true
      await mountRun()

      expect(wrapper.find('.run-summary-toggle').exists()).toBe(true)
      expect(renderedMessages()).toBe(3)
    })
  })

  describe('forking a conversation from a completion', () => {
    const forkTask = vi.fn()
    let notifySuccess: ReturnType<typeof vi.spyOn>
    let notifyError: ReturnType<typeof vi.spyOn>

    const renderCompletion = async () => {
      mocks.state.session.isEmptyTab.mockReturnValue(false)
      mocks.state.session.getTabUserAssistantPairs.mockReturnValue([
        {
          user: { message: { id: 'user-1', role: 'user', content: 'check disk', ts: 1000 }, historyIndex: 0 },
          assistants: [{ message: { id: 'done-1', role: 'assistant', content: 'All good', say: 'completion_result', ts: 2000 }, historyIndex: 1 }]
        }
      ])
      // The mocked state is not reactive, so mount again to render the configured messages
      wrapper.unmount()
      wrapper = mount(AiTab, {
        attachTo: document.body,
        props: { toggleSidebar: vi.fn() },
        global: { stubs: globalStubs, mocks: { $t: (key: string) => key } }
      })
      await flushPromises()
      await nextTick()
    }

    const clickFork = async () => {
      const actions = wrapper.findAll('.completion-action-btn')
      await actions[actions.length - 1].trigger('click')
      await flushPromises()
    }

    beforeEach(() => {
      forkTask.mockReset()
      ;(window as unknown as { api: Record<string, unknown> }).api.forkTask = forkTask
      notifySuccess = vi.spyOn(message, 'success').mockImplementation(() => undefined as never)
      notifyError = vi.spyOn(notification, 'error').mockImplementation(() => undefined)
    })

    afterEach(() => {
      notifySuccess.mockRestore()
      notifyError.mockRestore()
    })

    it('opens the forked tab and reports success only after it was restored', async () => {
      forkTask.mockResolvedValue({ success: true, data: { taskId: 'fork-1', title: 'Chat 1 (Fork)' } })
      mocks.state.tabManagement.restoreHistoryTab.mockResolvedValue(true)
      await renderCompletion()

      await clickFork()

      expect(forkTask).toHaveBeenCalledExactlyOnceWith({ sourceTaskId: 'tab-1', cutoffTs: 2000 })
      expect(mocks.state.tabManagement.restoreHistoryTab).toHaveBeenCalledExactlyOnceWith(
        { id: 'fork-1', chatTitle: 'Chat 1 (Fork)', chatContent: [] },
        { forceNewTab: true }
      )
      expect(notifySuccess).toHaveBeenCalledExactlyOnceWith('ai.forkConversationSuccess', 2)
      expect(notifyError).not.toHaveBeenCalled()
    })

    it('reports copying a completion, and a failed copy, as toasts', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined)
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
      await renderCompletion()

      await wrapper.findAll('.completion-action-btn')[0].trigger('click')
      await flushPromises()
      expect(writeText).toHaveBeenCalledWith('All good')
      expect(notifySuccess).toHaveBeenCalledExactlyOnceWith('ai.copyCompletionSuccess', 2)

      const copyFailed = vi.spyOn(message, 'error').mockImplementation(() => undefined as never)
      writeText.mockRejectedValue(new Error('denied'))
      await wrapper.findAll('.completion-action-btn')[0].trigger('click')
      await flushPromises()
      expect(copyFailed).toHaveBeenCalledExactlyOnceWith('ai.copyCompletionFailed', 2)
      copyFailed.mockRestore()
    })

    it('highlights only the feedback button that matches the recorded feedback', async () => {
      mocks.state.chatMessages.getMessageFeedback.mockReturnValue('like')
      await renderCompletion()
      expect(wrapper.get('.like-btn').classes()).toContain('active')
      expect(wrapper.get('.dislike-btn').classes()).not.toContain('active')

      mocks.state.chatMessages.getMessageFeedback.mockReturnValue('dislike')
      await renderCompletion()
      expect(wrapper.get('.like-btn').classes()).not.toContain('active')
      expect(wrapper.get('.dislike-btn').classes()).toContain('active')
      mocks.state.chatMessages.getMessageFeedback.mockReset()
    })

    it('reports a failure instead of success when the forked tab could not be opened', async () => {
      forkTask.mockResolvedValue({ success: true, data: { taskId: 'fork-2', title: 'Chat 1 (Fork)' } })
      mocks.state.tabManagement.restoreHistoryTab.mockResolvedValue(false)
      await renderCompletion()

      await clickFork()

      expect(notifySuccess).not.toHaveBeenCalled()
      expect(notifyError).toHaveBeenCalledTimes(1)
    })

    it('reports the reason when the fork itself fails', async () => {
      forkTask.mockResolvedValue({ success: false, error: { message: 'Fork boundary was not found' } })
      await renderCompletion()

      await clickFork()

      expect(mocks.state.tabManagement.restoreHistoryTab).not.toHaveBeenCalled()
      expect(notifySuccess).not.toHaveBeenCalled()
      expect(notifyError).toHaveBeenCalledWith(expect.objectContaining({ description: 'Fork boundary was not found' }))
    })
  })

  it('answers free-text prompts in the bar and typed prompts in the interaction panel', async () => {
    const { interactiveInput } = mocks.state
    const panel = () => wrapper.getComponent({ name: 'CommandInteractionInput' })

    // A free-text prompt without a tracked command still gets the bar, shown at once
    interactiveInput.interactionStates.value.set('tab-1', { visible: true, commandId: 'cmd-2', interactionType: 'freeform' })
    await nextTick()
    expect(wrapper.getComponent({ name: 'CommandInputBar' }).props()).toEqual({
      commandId: 'cmd-2',
      startedAt: 0,
      lastOutputAt: null,
      forceVisible: true,
      submitInput: expect.any(Function),
      canBackground: false,
      background: expect.any(Function)
    })
    expect(panel().props('visible')).toBe(false)

    interactiveInput.interactionStates.value.set('tab-1', { visible: true, commandId: 'cmd-2', interactionType: 'password' })
    await nextTick()
    expect(wrapper.find('.command-input-bar-stub').exists()).toBe(false)
    expect(panel().props('visible')).toBe(true)
  })

  it('warms history on mount and wires up the new-tab and refresh buttons', async () => {
    expect(mocks.state.chatHistory.loadHistoryList).toHaveBeenCalledExactlyOnceWith()
    expect(mocks.state.chatHistory.refreshHistoryList).not.toHaveBeenCalled()
    expect(wrapper.findAll('.history-menu-item')).toHaveLength(2)
    await wrapper.get('[data-testid="new-tab-button"]').trigger('click')
    expect(mocks.state.tabManagement.createNewEmptyTab).toHaveBeenCalled()
    await wrapper.get('[data-icon="history"]').trigger('click')
    expect(mocks.state.chatHistory.refreshHistoryList).toHaveBeenCalled()
  })

  it('updates the search and favorites controls in the history dropdown', async () => {
    await wrapper.get('.history-search-input').setValue('deployment')
    expect(mocks.state.chatHistory.historySearchValue.value).toBe('deployment')
    expect(wrapper.find('.favorite-header').exists()).toBe(true)
    await wrapper.get('.favorites-button').trigger('click')
    expect(mocks.state.chatHistory.showOnlyFavorites.value).toBe(true)
    expect(wrapper.find('.star-outline-icon').exists()).toBe(false)
    await wrapper.get('.favorites-button').trigger('click')
    expect(mocks.state.chatHistory.showOnlyFavorites.value).toBe(false)
    expect(wrapper.find('.star-outline-icon').exists()).toBe(true)
  })

  it('filters history by source and shows the run count and matching snippet of a row', async () => {
    await wrapper.get('[data-testid="history-source-scheduled"]').trigger('click')
    expect(mocks.state.chatHistory.historySourceFilter.value).toBe('scheduled')
    expect(wrapper.get('[data-testid="history-source-scheduled"]').classes()).toContain('active')

    const historyItem = wrapper.findAll('.history-menu-item')[0]
    expect(historyItem.get('.history-snippet').text()).toBe('...restart nginx...')
    await historyItem.get('[data-testid="history-run-count"]').trigger('click')
    expect(mocks.state.chatHistory.toggleScheduledRuns).toHaveBeenCalledWith(expect.objectContaining({ id: 'history-1' }))
    expect(mocks.state.tabManagement.restoreHistoryTab).not.toHaveBeenCalled()
  })

  it('restores a history item unless its title is being edited', async () => {
    await wrapper.findAll('.history-menu-item')[0].trigger('click')
    expect(mocks.state.tabManagement.restoreHistoryTab).toHaveBeenCalledWith(expect.objectContaining({ id: 'history-1' }))
    await wrapper.findAll('.history-menu-item')[1].trigger('click')
    expect(mocks.state.tabManagement.restoreHistoryTab).toHaveBeenCalledTimes(1)
  })

  it('keeps history actions from restoring the conversation and saves edited titles', async () => {
    const historyItem = wrapper.findAll('.history-menu-item')[0]
    await historyItem.get('.favorite-btn').trigger('click')
    expect(mocks.state.chatHistory.toggleFavorite).toHaveBeenCalledWith(expect.objectContaining({ id: 'history-1' }))
    expect(historyItem.classes()).toContain('favorite-item')
    await historyItem.findAll('.menu-action-btn')[1].trigger('click')
    expect(mocks.state.chatHistory.editHistory).toHaveBeenCalledWith(expect.objectContaining({ id: 'history-1' }))
    const editingItem = wrapper.findAll('.history-menu-item')[0]
    await editingItem.get('.history-title-input').setValue('New history title')
    await editingItem.get('.history-title-input').trigger('click')
    await editingItem.get('.history-title-input').trigger('blur')
    await editingItem.get('.history-title-input').trigger('keydown', { key: 'Enter' })
    expect(mocks.state.chatHistory.saveHistoryTitle).toHaveBeenCalledWith(expect.objectContaining({ editingTitle: 'New history title' }))
    await wrapper.findAll('.history-menu-item')[1].get('.save-btn').trigger('click')
    expect(mocks.state.chatHistory.saveHistoryTitle).toHaveBeenCalledTimes(2)
    expect(mocks.state.tabManagement.restoreHistoryTab).not.toHaveBeenCalled()
  })

  it('cancels history editing and deletes without selecting the history item', async () => {
    await wrapper.findAll('.history-menu-item')[1].get('.cancel-btn').trigger('click')
    expect(mocks.state.chatHistory.cancelEdit).toHaveBeenCalledWith(expect.objectContaining({ id: 'history-2' }))
    expect(wrapper.findAll('.history-menu-item')[1].find('.history-title-input').exists()).toBe(false)
    await wrapper.findAll('.history-menu-item')[0].findAll('.menu-action-btn')[2].trigger('click')
    expect(mocks.state.chatHistory.deleteHistory).toHaveBeenCalledWith(expect.objectContaining({ id: 'history-1' }))
    expect(mocks.state.tabManagement.restoreHistoryTab).not.toHaveBeenCalled()
  })

  it('loads more history from click or intersection and exports from the overflow menu', async () => {
    await wrapper.get('.history-load-more').trigger('click')
    await wrapper.get('.history-load-more').trigger('intersection')
    expect(mocks.state.chatHistory.loadMoreHistory).toHaveBeenCalled()
    expect(mocks.state.chatHistory.handleIntersection).toHaveBeenCalled()
    mocks.state.chatHistory.isLoadingMore.value = true
    await nextTick()
    expect(wrapper.get('.history-load-more').text()).toBe('ai.loading')
    await wrapper.findAllComponents(menuItemStub).at(-1)!.trigger('click')
    expect(mocks.state.exportChat.exportChat).toHaveBeenCalled()
  })

  it('exports tab context as draggable HTML and tolerates missing dataTransfer', async () => {
    const tabTitle = wrapper.get('.tab-title')
    await tabTitle.trigger('dragstart')
    const dataTransfer = { setData: vi.fn(), effectAllowed: '' }
    await tabTitle.trigger('dragstart', { dataTransfer })
    const payload = encodeURIComponent(JSON.stringify({ contextType: 'chat', id: 'tab-1', title: 'Chat 1' }))
    expect(dataTransfer.setData).toHaveBeenCalledWith('text/html', `<span data-chaterm-context="${payload}"></span>`)
    expect(dataTransfer.effectAllowed).toBe('copy')
  })

  it.each(['rename', 'close', 'closeOthers', 'closeAll'])('dispatches %s to the right-clicked tab instead of the active tab', async (action) => {
    const activeTab = mocks.state.session.chatTabs.value[0]
    mocks.state.session.chatTabs.value.push({ ...activeTab, id: 'tab-2', title: 'Chat 2', session: createSession() })
    await nextTick()
    const target = wrapper.findAll('.tab-title-container')[1]
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    target.element.dispatchEvent(event)
    await nextTick()
    expect(event.defaultPrevented).toBe(true)
    expect(mocks.contextMenuShow).toHaveBeenCalledExactlyOnceWith(event)
    const actionIndex = ['rename', 'close', 'closeOthers', 'closeAll'].indexOf(action)
    await wrapper.findAll('.context-menu-item')[actionIndex].trigger('click')
    expect(mocks.state.tabManagement.handleTabMenuClick).toHaveBeenCalledWith(action, expect.objectContaining({ id: 'tab-2' }))
    expect(mocks.state.session.currentChatId.value).toBe('tab-1')
  })

  it('ignores menu actions before any tab has been right-clicked', async () => {
    await wrapper.findAll('.context-menu-item')[0].trigger('click')
    expect(mocks.state.tabManagement.handleTabMenuClick).not.toHaveBeenCalled()
  })

  it('dismisses on capture-phase outside clicks and keydown, but not inside-menu clicks', async () => {
    await wrapper.get('.tab-title-container').trigger('contextmenu')
    await wrapper.get('.context-menu-item').trigger('click')
    expect(mocks.contextMenuHide).not.toHaveBeenCalled()
    const title = wrapper.get('.tab-title').element
    title.addEventListener('click', (event) => event.stopPropagation(), { once: true })
    await wrapper.get('.tab-title').trigger('click')
    expect(mocks.contextMenuHide).toHaveBeenCalledTimes(1)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(mocks.contextMenuHide).toHaveBeenCalledTimes(2)
  })

  describe('subagents card', () => {
    const agent = { taskId: 'sub-1', host: '10.0.0.1', task: 'check disk', status: 'success', durationMs: 4000 }

    const renderSubagents = async (content: string) => {
      mocks.state.session.isEmptyTab.mockReturnValue(false)
      mocks.state.session.getTabUserAssistantPairs.mockReturnValue([
        {
          user: { message: { id: 'user-1', role: 'user', content: 'check the fleet', ts: 1000 }, historyIndex: 0 },
          assistants: [{ message: { id: 'sub-msg', role: 'assistant', content, say: 'subagents', ts: 2000 }, historyIndex: 1 }]
        }
      ])
      // The mocked state is not reactive, so mount again to render the configured messages
      wrapper.unmount()
      wrapper = mount(AiTab, {
        attachTo: document.body,
        props: { toggleSidebar: vi.fn() },
        global: { stubs: globalStubs, mocks: { $t: (key: string) => key } }
      })
      await flushPromises()
      await nextTick()
    }

    it('lists the subagents and opens the conversation of one in a tab of its own', async () => {
      mocks.state.tabManagement.restoreHistoryTab.mockResolvedValue(true)
      await renderSubagents(JSON.stringify([agent]))

      const card = wrapper.findComponent(SubagentsCard)
      expect(card.props('agents')).toEqual([agent])
      card.vm.$emit('open', agent)
      await flushPromises()

      expect(mocks.state.tabManagement.restoreHistoryTab).toHaveBeenCalledExactlyOnceWith(
        { id: 'sub-1', chatTitle: '10.0.0.1', chatContent: [] },
        { forceNewTab: true }
      )
    })

    it('shows no card for a malformed payload', async () => {
      await renderSubagents('not json')

      expect(wrapper.findComponent(SubagentsCard).exists()).toBe(false)
    })
  })

  describe('find shortcut', () => {
    const pressFind = (target: EventTarget = window) => {
      const event = new KeyboardEvent('keydown', { key: 'f', metaKey: true, ctrlKey: true, bubbles: true, cancelable: true })
      target.dispatchEvent(event)
      return event
    }

    it('opens the chat search and keeps the event from reaching the focused element', () => {
      const reachedTarget = vi.fn()
      document.body.addEventListener('keydown', reachedTarget)

      const event = pressFind(document.body)

      expect(mocks.state.aiChatSearch.openSearch).toHaveBeenCalledTimes(1)
      expect(event.defaultPrevented).toBe(true)
      expect(reachedTarget).not.toHaveBeenCalled()
      document.body.removeEventListener('keydown', reachedTarget)
    })

    it('hands the focus token to the search bar of a conversation with messages', async () => {
      wrapper.unmount()
      mocks.state.session.isEmptyTab.mockReturnValue(false)
      mocks.state.aiChatSearch.isSearchOpen.value = true
      mocks.state.aiChatSearch.searchFocusToken.value = 3
      wrapper = mount(AiTab, {
        attachTo: document.body,
        props: { toggleSidebar: vi.fn() },
        global: { stubs: globalStubs, mocks: { $t: (key: string) => key } }
      })
      await flushPromises()

      expect(wrapper.find('[focus-token="3"]').exists()).toBe(true)
    })

    it('ignores other keys', () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', metaKey: true, ctrlKey: true }))

      expect(mocks.state.aiChatSearch.openSearch).not.toHaveBeenCalled()
    })

    it('stops responding once unmounted', () => {
      wrapper.unmount()

      pressFind()

      expect(mocks.state.aiChatSearch.openSearch).not.toHaveBeenCalled()
    })
  })

  it('removes window listeners and unsubscribes when unmounted', () => {
    const removeListener = vi.spyOn(window, 'removeEventListener')
    wrapper.unmount()
    expect(removeListener).toHaveBeenCalledWith('click', expect.any(Function), true)
    expect(removeListener).toHaveBeenCalledWith('keydown', expect.any(Function), true)
    expect(mocks.unsubscribeExplainResponse).toHaveBeenCalledExactlyOnceWith()
    mocks.contextMenuHide.mockClear()
    window.dispatchEvent(new MouseEvent('click'))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(mocks.contextMenuHide).not.toHaveBeenCalled()
    removeListener.mockRestore()
  })

  it('binds and focuses tab rename input and forwards keyboard, blur and close actions', async () => {
    mocks.state.tabManagement.editingTabId.value = 'tab-1'
    mocks.state.tabManagement.editingTitle.value = 'Renamed'
    await nextTick()
    await nextTick()
    const input = wrapper.get('.tab-title-input')
    expect(document.activeElement).toBe(input.element)
    await input.setValue('New tab title')
    expect(mocks.state.tabManagement.editingTitle.value).toBe('New tab title')
    await input.trigger('click')
    await input.trigger('keydown', { key: 'Enter' })
    await input.trigger('blur')
    expect(mocks.state.tabManagement.handleRenameKeydown).toHaveBeenCalledWith(expect.objectContaining({ key: 'Enter' }), 'tab-1')
    expect(mocks.state.tabManagement.cancelTabRename).toHaveBeenCalled()
    await wrapper.get('.tab-close-icon').trigger('click')
    expect(mocks.state.tabManagement.handleTabRemove).toHaveBeenCalledWith('tab-1')
  })
})
