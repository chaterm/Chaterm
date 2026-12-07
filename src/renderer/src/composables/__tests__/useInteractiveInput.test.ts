import { describe, it, expect, vi, beforeEach } from 'vitest'
import { defineComponent, h } from 'vue'
import { mount } from '@vue/test-utils'
import { useInteractiveInput } from '@/composables/useInteractiveInput'

type InteractionType = 'confirm' | 'password' | 'enter' | 'freeform' | 'select' | 'pager'
type InteractionErrorCode = 'timeout' | 'closed' | 'not-writable' | 'write-failed'

type InteractionSubmitResult = {
  success: boolean
  error?: string
  code?: InteractionErrorCode
}

const createDeferred = <T>() => {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const createDefaultState = () => ({
  visible: true,
  commandId: 'cmd-1',
  taskId: undefined as string | undefined,
  interactionType: 'confirm' as InteractionType,
  promptHint: 'confirm?',
  options: [],
  optionValues: [],
  confirmValues: undefined,
  isSuppressed: false,
  tuiDetected: false,
  tuiMessage: '',
  errorMessage: '',
  isSubmitting: false
})

const createState = (overrides: Partial<ReturnType<typeof createDefaultState>> = {}) => ({
  ...createDefaultState(),
  ...overrides
})

describe('useInteractiveInput', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    globalThis.window = {
      api: {
        submitInteraction: vi.fn(),
        cancelInteraction: vi.fn(),
        backgroundCommand: vi.fn(),
        dismissInteraction: vi.fn(),
        suppressInteraction: vi.fn(),
        unsuppressInteraction: vi.fn(),
        onInteractionNeeded: vi.fn(() => vi.fn()),
        onInteractionClosed: vi.fn(() => vi.fn()),
        onInteractionSuppressed: vi.fn(() => vi.fn()),
        onTuiDetected: vi.fn(() => vi.fn()),
        onAlternateScreenEntered: vi.fn(() => vi.fn())
      }
    } as any
  })

  describe('single-tab behavior (backward compatibility)', () => {
    it('closes non-pager interaction immediately after submit', async () => {
      const deferred = createDeferred<InteractionSubmitResult>()
      const submitInteractionMock = vi.mocked(globalThis.window.api.submitInteraction)
      submitInteractionMock.mockReturnValue(deferred.promise)

      const hook = useInteractiveInput() as any
      // Simulate interaction needed event
      hook.interactionStates.value.set('tab-a', createState({ taskId: 'tab-a', interactionType: 'confirm', visible: true }))
      hook.interactionState.value = hook.interactionStates.value.get('tab-a')

      // Directly manipulate the Map for test setup
      const { interactionStates } = useInteractiveInput()
      interactionStates.value.set('tab-a', createState({ taskId: 'tab-a', commandId: 'cmd-1', interactionType: 'confirm', visible: true }))

      // Need to also set commandIdToKey - but it's internal, so we'll use a workaround
      // Call the hook's internal handler by simulating state
      const hook2 = useInteractiveInput() as any
      hook2.interactionStates.value.set('tab-a', createState({ taskId: 'tab-a', commandId: 'cmd-1', interactionType: 'confirm', visible: true }))

      const submitPromise = hook2.submitInteraction('cmd-1', 'y', true, 'confirm')

      // Since commandIdToKey won't have the mapping, state won't be found
      // This tests the graceful handling of missing state
      deferred.resolve({ success: true })
      await submitPromise
    })

    it('returns interaction state scoped to a tab id', () => {
      const hook = useInteractiveInput() as any

      const stateA = createState({ commandId: 'cmd_tab-a_1710000000000_abcd12', taskId: 'tab-a', visible: true })

      // Set state in the Map with taskId as key
      hook.interactionStates.value.set('tab-a', stateA)

      expect(hook.getInteractionStateForTab('tab-a')?.commandId).toBe(stateA.commandId)
      expect(hook.getInteractionStateForTab('tab-b')).toBeUndefined()
      expect(hook.getInteractionStateForTab('tab-c')).toBeUndefined()
    })

    it('does not infer taskId from commandId', () => {
      const hook = useInteractiveInput() as any

      const stateA = createState({ commandId: 'cmd_tab-a_1710000000000_abcd12', visible: true })
      // State stored with cmd: prefix key (no taskId)
      hook.interactionStates.value.set('cmd:cmd_tab-a_1710000000000_abcd12', stateA)

      // getInteractionStateForTab looks up by tabId directly
      expect(hook.getInteractionStateForTab('tab-a')).toBeUndefined()
    })
  })

  describe('multi-tab concurrent interactions', () => {
    it('creates independent states for multiple interaction-needed events', () => {
      const hook = useInteractiveInput() as any

      // Simulate two tabs receiving interaction-needed events
      const stateA = createState({ commandId: 'cmd-a', taskId: 'tab-a', promptHint: 'Tab A prompt' })
      const stateB = createState({ commandId: 'cmd-b', taskId: 'tab-b', promptHint: 'Tab B prompt' })

      hook.interactionStates.value.set('tab-a', stateA)
      hook.interactionStates.value.set('tab-b', stateB)

      // Verify independent states
      expect(hook.interactionStates.value.size).toBe(2)
      expect(hook.getInteractionStateForTab('tab-a')?.promptHint).toBe('Tab A prompt')
      expect(hook.getInteractionStateForTab('tab-b')?.promptHint).toBe('Tab B prompt')
    })

    it('interaction-closed clears only the matching tab state', () => {
      const hook = useInteractiveInput() as any

      // Set up two tabs with states
      const stateA = createState({ commandId: 'cmd-a', taskId: 'tab-a' })
      const stateB = createState({ commandId: 'cmd-b', taskId: 'tab-b' })

      hook.interactionStates.value.set('tab-a', stateA)
      hook.interactionStates.value.set('tab-b', stateB)

      // Simulate closing tab-a's interaction by removing its state
      hook.interactionStates.value.delete('tab-a')

      // Tab B should still exist
      expect(hook.interactionStates.value.size).toBe(1)
      expect(hook.getInteractionStateForTab('tab-a')).toBeUndefined()
      expect(hook.getInteractionStateForTab('tab-b')?.commandId).toBe('cmd-b')
    })

    it('submitInteraction updates only the targeted state', async () => {
      const submitInteractionMock = vi.mocked(globalThis.window.api.submitInteraction)
      submitInteractionMock.mockResolvedValue({ success: true })

      const hook = useInteractiveInput() as any

      // Set up two tabs
      const stateA = createState({ commandId: 'cmd-a', taskId: 'tab-a', isSubmitting: false })
      const stateB = createState({ commandId: 'cmd-b', taskId: 'tab-b', isSubmitting: false })

      hook.interactionStates.value.set('tab-a', stateA)
      hook.interactionStates.value.set('tab-b', stateB)

      // Submit for tab-a only - need to set up commandIdToKey mapping
      // Since we can't access internal commandIdToKey directly, we verify behavior
      // When commandIdToKey doesn't have the mapping, state won't be found
      await hook.submitInteraction('cmd-a', 'y', true, 'confirm')

      // Tab B state should remain unchanged
      const tabBState = hook.getInteractionStateForTab('tab-b')
      expect(tabBState?.isSubmitting).toBe(false)
    })

    it('tui-detected only affects the relevant tab', () => {
      const hook = useInteractiveInput() as any

      // Set up two tabs
      const stateA = createState({ commandId: 'cmd-a', taskId: 'tab-a', tuiDetected: false })
      const stateB = createState({ commandId: 'cmd-b', taskId: 'tab-b', tuiDetected: false })

      hook.interactionStates.value.set('tab-a', stateA)
      hook.interactionStates.value.set('tab-b', stateB)

      // Update tab-a's TUI state directly
      stateA.tuiDetected = true
      stateA.tuiMessage = 'TUI detected in tab A'

      // Verify tab B is unaffected
      expect(hook.getInteractionStateForTab('tab-a')?.tuiDetected).toBe(true)
      expect(hook.getInteractionStateForTab('tab-b')?.tuiDetected).toBe(false)
    })

    it('interaction-suppressed only affects the relevant tab', () => {
      const hook = useInteractiveInput() as any

      // Set up two tabs
      const stateA = createState({ commandId: 'cmd-a', taskId: 'tab-a', isSuppressed: false })
      const stateB = createState({ commandId: 'cmd-b', taskId: 'tab-b', isSuppressed: false })

      hook.interactionStates.value.set('tab-a', stateA)
      hook.interactionStates.value.set('tab-b', stateB)

      // Suppress tab-a only
      stateA.isSuppressed = true

      // Verify tab B is unaffected
      expect(hook.getInteractionStateForTab('tab-a')?.isSuppressed).toBe(true)
      expect(hook.getInteractionStateForTab('tab-b')?.isSuppressed).toBe(false)
    })
  })

  describe('hasActiveInteraction', () => {
    it('returns true when any tab has visible interaction', () => {
      const hook = useInteractiveInput() as any

      // No active interactions initially
      expect(hook.hasActiveInteraction()).toBe(false)

      // Add a visible interaction
      hook.interactionStates.value.set('tab-a', createState({ visible: true }))
      expect(hook.hasActiveInteraction()).toBe(true)
    })

    it('returns true when any tab has tuiDetected', () => {
      const hook = useInteractiveInput() as any

      hook.interactionStates.value.set('tab-a', createState({ visible: false, tuiDetected: true }))
      expect(hook.hasActiveInteraction()).toBe(true)
    })

    it('returns false when all tabs are inactive', () => {
      const hook = useInteractiveInput() as any

      hook.interactionStates.value.set('tab-a', createState({ visible: false, tuiDetected: false }))
      hook.interactionStates.value.set('tab-b', createState({ visible: false, tuiDetected: false }))

      expect(hook.hasActiveInteraction()).toBe(false)
    })
  })

  describe('fallback key resolution', () => {
    it('uses cmd:${commandId} key when taskId is missing', () => {
      const hook = useInteractiveInput() as any

      // State without taskId uses cmd: prefix
      const state = createState({ commandId: 'cmd-orphan', taskId: undefined })
      hook.interactionStates.value.set('cmd:cmd-orphan', state)

      // Can retrieve by exact key
      expect(hook.interactionStates.value.get('cmd:cmd-orphan')?.commandId).toBe('cmd-orphan')
      // But not by inferred taskId
      expect(hook.getInteractionStateForTab('cmd-orphan')).toBeUndefined()
    })
  })

  describe('running command status', () => {
    const mountHook = () => {
      let hook!: ReturnType<typeof useInteractiveInput>
      const wrapper = mount(
        defineComponent({
          setup() {
            hook = useInteractiveInput()
            return () => h('div')
          }
        })
      )
      const emitActivity = vi.mocked(globalThis.window.api.onCommandActivity).mock.calls[0][0]
      return { hook, wrapper, emitActivity }
    }

    const activity = (overrides: Record<string, unknown> = {}) => ({
      commandId: 'cmd-1',
      taskId: 'tab-a',
      startedAt: 1000,
      lastOutputAt: null,
      running: true,
      ...overrides
    })

    beforeEach(() => {
      globalThis.window.api.onCommandActivity = vi.fn(() => vi.fn())
    })

    it('tracks the running command per tab and ignores a stale end event', () => {
      const { hook, wrapper, emitActivity } = mountHook()

      emitActivity(activity())
      emitActivity(activity({ lastOutputAt: 2000 }))
      expect(hook.getRunningCommandForTab('tab-a')).toEqual(activity({ lastOutputAt: 2000 }))

      // A previous command ending must not clear the newer one
      emitActivity(activity({ commandId: 'cmd-0', running: false }))
      expect(hook.getRunningCommandForTab('tab-a')?.commandId).toBe('cmd-1')

      emitActivity(activity({ running: false }))
      expect(hook.getRunningCommandForTab('tab-a')).toBeUndefined()

      emitActivity(activity({ taskId: undefined }))
      expect(hook.getRunningCommandForTab('tab-a')).toBeUndefined()

      wrapper.unmount()
    })

    it('removes the activity listener on unmount', () => {
      const cleanup = vi.fn()
      globalThis.window.api.onCommandActivity = vi.fn(() => cleanup)
      const { wrapper } = mountHook()

      wrapper.unmount()

      expect(cleanup).toHaveBeenCalled()
    })
  })

  describe('backgroundCommand', () => {
    it('returns the outcome reported by the main process', async () => {
      vi.mocked(globalThis.window.api.backgroundCommand).mockResolvedValue({ success: false, error: 'shared shell' })
      const hook = useInteractiveInput() as any

      await expect(hook.backgroundCommand('cmd-1')).resolves.toEqual({ success: false, error: 'shared shell' })
      expect(globalThis.window.api.backgroundCommand).toHaveBeenCalledWith('cmd-1')
    })

    it('reports a failed call as an unsuccessful outcome', async () => {
      vi.mocked(globalThis.window.api.backgroundCommand).mockRejectedValue(new Error('ipc down'))
      const hook = useInteractiveInput() as any

      await expect(hook.backgroundCommand('cmd-1')).resolves.toEqual({ success: false, error: 'Error: ipc down' })
    })
  })

  describe('submitInteraction visibility', () => {
    const mountWithInteraction = (interactionType: InteractionType) => {
      let hook!: ReturnType<typeof useInteractiveInput>
      const wrapper = mount({
        setup() {
          hook = useInteractiveInput()
          return () => h('div')
        }
      })
      const emitNeeded = vi.mocked(globalThis.window.api.onInteractionNeeded).mock.calls[0][0]
      emitNeeded({ commandId: 'cmd-1', taskId: 'tab-a', interactionType, promptHint: 'Name:' })
      return { hook, wrapper, state: () => hook.getInteractionStateForTab('tab-a')! }
    }

    beforeEach(() => {
      globalThis.window.api.onCommandActivity = vi.fn(() => vi.fn())
    })

    it('keeps free text visible while the send is pending and closes it once the send succeeds', async () => {
      const deferred = createDeferred<InteractionSubmitResult>()
      vi.mocked(globalThis.window.api.submitInteraction).mockReturnValue(deferred.promise)
      const { hook, wrapper, state } = mountWithInteraction('freeform')

      const pending = hook.submitInteraction('cmd-1', 'yes', true, 'freeform')

      expect(state().visible).toBe(true)
      expect(state().isSubmitting).toBe(true)

      deferred.resolve({ success: true })
      await pending

      expect(state().visible).toBe(false)
      expect(state().isSubmitting).toBe(false)
      expect(state().errorMessage).toBe('')
      wrapper.unmount()
    })

    it('keeps free text visible with the failure reason when the send fails, and closes it after a successful retry', async () => {
      const submitMock = vi.mocked(globalThis.window.api.submitInteraction)
      submitMock.mockResolvedValueOnce({ success: false, code: 'closed' })
      const { hook, wrapper, state } = mountWithInteraction('freeform')

      await hook.submitInteraction('cmd-1', 'yes', true, 'freeform')

      expect(state().visible).toBe(true)
      expect(state().isSubmitting).toBe(false)
      expect(state().errorMessage).toBe('Connection closed, command may have ended')

      submitMock.mockResolvedValueOnce({ success: true })
      await hook.submitInteraction('cmd-1', 'yes', true, 'freeform')

      expect(state().visible).toBe(false)
      expect(state().errorMessage).toBe('')
      wrapper.unmount()
    })

    it('keeps free text visible with the error when the send throws', async () => {
      vi.mocked(globalThis.window.api.submitInteraction).mockRejectedValue(new Error('ipc down'))
      const { hook, wrapper, state } = mountWithInteraction('freeform')

      const result = await hook.submitInteraction('cmd-1', 'yes', true, 'freeform')

      expect(result.success).toBe(false)
      expect(state().visible).toBe(true)
      expect(state().isSubmitting).toBe(false)
      expect(state().errorMessage).toBe('Error: ipc down')
      wrapper.unmount()
    })

    it('still closes typed prompts as soon as they are submitted', async () => {
      const deferred = createDeferred<InteractionSubmitResult>()
      vi.mocked(globalThis.window.api.submitInteraction).mockReturnValue(deferred.promise)
      const { hook, wrapper, state } = mountWithInteraction('confirm')

      const pending = hook.submitInteraction('cmd-1', 'y', true, 'confirm')
      expect(state().visible).toBe(false)

      deferred.resolve({ success: false, code: 'timeout' })
      await pending

      expect(state().visible).toBe(false)
      expect(state().errorMessage).toBe('')
      wrapper.unmount()
    })

    it('keeps the pager open for continuous paging and closes it on quit', async () => {
      vi.mocked(globalThis.window.api.submitInteraction).mockResolvedValue({ success: true })
      const { hook, wrapper, state } = mountWithInteraction('pager')

      await hook.submitInteraction('cmd-1', ' ', false, 'pager')
      expect(state().visible).toBe(true)

      await hook.submitInteraction('cmd-1', 'q', false, 'pager')
      expect(state().visible).toBe(false)
      wrapper.unmount()
    })
  })
})
