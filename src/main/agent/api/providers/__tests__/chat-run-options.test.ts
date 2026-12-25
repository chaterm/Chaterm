import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

import { afterEach, describe, expect, it } from 'vitest'

import { chatRunOptionsKey, type ApiConfiguration } from '@shared/api'
import { buildApiHandler } from '../../index'
import { closeAllDispatchers } from '../proxy/index'

const openServers: Server[] = []

/** Relay that answers every request with the given SSE body and records the parsed request bodies. */
async function startRelay(sseBody: string) {
  const bodies: Record<string, unknown>[] = []
  const server = createServer((request, response) => {
    let raw = ''
    request.setEncoding('utf8')
    request.on('data', (chunk: string) => {
      raw += chunk
    })
    request.on('end', () => {
      bodies.push(JSON.parse(raw))
      response.writeHead(200, { 'content-type': 'text/event-stream' })
      response.end(sseBody)
    })
  })
  openServers.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return { baseUrl: `http://127.0.0.1:${port}`, bodies }
}

const sse = (events: unknown[]) => events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('')

const CHAT_COMPLETIONS_SSE = `${sse([{ choices: [{ index: 0, delta: { content: 'ok' } }] }])}data: [DONE]\n\n`
const RESPONSES_SSE = sse([{ type: 'response.completed', response: { usage: { input_tokens: 1, output_tokens: 1 } } }])
const ANTHROPIC_SSE = sse([{ type: 'message_stop' }])

/** Sends one message through the handler and returns the request body that reached the wire. */
async function sendMessage(sseBody: string, configure: (baseUrl: string) => ApiConfiguration) {
  const { baseUrl, bodies } = await startRelay(sseBody)
  const handler = buildApiHandler({ needProxy: false, ...configure(baseUrl) })
  for await (const chunk of handler.createMessage('system', [{ role: 'user', content: 'hi' }])) {
    void chunk
  }
  expect(bodies).toHaveLength(1)
  return bodies[0]
}

const liteLlm =
  (options: ApiConfiguration) =>
  (baseUrl: string): ApiConfiguration => ({ apiProvider: 'litellm', liteLlmBaseUrl: baseUrl, liteLlmApiKey: 'test-key', ...options })

const openAi =
  (options: ApiConfiguration) =>
  (baseUrl: string): ApiConfiguration => ({ apiProvider: 'openai', openAiBaseUrl: baseUrl, openAiApiKey: 'test-key', ...options })

describe('chat run options', () => {
  afterEach(async () => {
    await closeAllDispatchers()
    await Promise.all(
      openServers.splice(0).map(
        (server) =>
          new Promise<void>((resolve) => {
            server.closeAllConnections?.()
            server.close(() => resolve())
          })
      )
    )
  })

  describe('LiteLLM', () => {
    it('sends nothing extra when no option is picked', async () => {
      const body = await sendMessage(CHAT_COMPLETIONS_SSE, liteLlm({ liteLlmModelId: 'claude-opus-5-5' }))

      expect(body).not.toHaveProperty('reasoning_effort')
      expect(body).not.toHaveProperty('speed')
      expect(body).not.toHaveProperty('service_tier')
    })

    it('sends the picked effort and Anthropic speed for Claude models', async () => {
      const body = await sendMessage(
        CHAT_COMPLETIONS_SSE,
        liteLlm({ liteLlmModelId: 'claude-opus-5-5', chatReasoningEffort: 'xhigh', chatFastMode: true })
      )

      expect(body.reasoning_effort).toBe('xhigh')
      expect(body.speed).toBe('fast')
      expect(body).not.toHaveProperty('service_tier')
    })

    it('uses the priority service tier for non-Claude models', async () => {
      const body = await sendMessage(CHAT_COMPLETIONS_SSE, liteLlm({ liteLlmModelId: 'gpt-5.6', chatFastMode: true }))

      expect(body.service_tier).toBe('priority')
      expect(body).not.toHaveProperty('speed')
    })

    it('drops effort values outside the known levels', async () => {
      const body = await sendMessage(CHAT_COMPLETIONS_SSE, liteLlm({ liteLlmModelId: 'claude-opus-5-5', chatReasoningEffort: 'ultracode' }))

      expect(body).not.toHaveProperty('reasoning_effort')
    })

    it('keeps the fixed thinking budget of -Thinking models instead of the effort', async () => {
      const body = await sendMessage(CHAT_COMPLETIONS_SSE, liteLlm({ liteLlmModelId: 'glm-5-Thinking', chatReasoningEffort: 'high' }))

      expect(body).not.toHaveProperty('reasoning_effort')
      expect(body.enable_thinking).toBe(true)
    })
  })

  describe('OpenAI compatible', () => {
    it('sends the picked effort and fast mode on chat completions', async () => {
      const body = await sendMessage(CHAT_COMPLETIONS_SSE, openAi({ openAiModelId: 'gpt-5.6', chatReasoningEffort: 'high', chatFastMode: true }))

      expect(body.reasoning_effort).toBe('high')
      expect(body.service_tier).toBe('priority')
    })

    it('lets the picked effort win over the settings value for reasoning models', async () => {
      const body = await sendMessage(CHAT_COMPLETIONS_SSE, openAi({ openAiModelId: 'o3-mini', reasoningEffort: 'low', chatReasoningEffort: 'high' }))

      expect(body.reasoning_effort).toBe('high')
    })

    it('sends the picked effort and fast mode on the responses API', async () => {
      const body = await sendMessage(
        RESPONSES_SSE,
        openAi({ openAiModelId: 'gpt-5.6', openAiModelInfo: { apiFormat: 'responses' }, chatReasoningEffort: 'max', chatFastMode: true })
      )

      expect(body.reasoning).toEqual({ effort: 'max' })
      expect(body.service_tier).toBe('priority')
    })

    it('sends nothing extra on the responses API when no option is picked', async () => {
      const body = await sendMessage(RESPONSES_SSE, openAi({ openAiModelId: 'gpt-5.6', openAiModelInfo: { apiFormat: 'responses' } }))

      expect(body).not.toHaveProperty('reasoning')
      expect(body).not.toHaveProperty('service_tier')
    })
  })

  describe('Anthropic', () => {
    const anthropic =
      (options: ApiConfiguration) =>
      (baseUrl: string): ApiConfiguration => ({
        apiProvider: 'anthropic',
        anthropicBaseUrl: baseUrl,
        anthropicApiKey: 'test-key',
        anthropicModelId: 'claude-opus-5-5',
        ...options
      })

    it('sends output_config.effort and speed when picked', async () => {
      const body = await sendMessage(ANTHROPIC_SSE, anthropic({ chatReasoningEffort: 'medium', chatFastMode: true }))

      expect(body.output_config).toEqual({ effort: 'medium' })
      expect(body.speed).toBe('fast')
    })

    it('sends nothing extra when no option is picked', async () => {
      const body = await sendMessage(ANTHROPIC_SSE, anthropic({}))

      expect(body).not.toHaveProperty('output_config')
      expect(body).not.toHaveProperty('speed')
    })

    it('uses adaptive thinking instead of a budget on models that require it', async () => {
      const body = await sendMessage(ANTHROPIC_SSE, anthropic({ thinkingBudgetTokens: 2048 }))

      expect(body.thinking).toEqual({ type: 'adaptive', display: 'summarized' })
    })

    it('omits thinking and sampling when adaptive thinking is off', async () => {
      const body = await sendMessage(ANTHROPIC_SSE, anthropic({}))

      expect(body).not.toHaveProperty('thinking')
      expect(body).not.toHaveProperty('temperature')
    })

    it('keeps the thinking budget and sampling on older Claude models', async () => {
      const enabled = await sendMessage(ANTHROPIC_SSE, anthropic({ anthropicModelId: 'claude-sonnet-4-20250514', thinkingBudgetTokens: 2048 }))
      expect(enabled.thinking).toEqual({ type: 'enabled', budget_tokens: 2048 })
      expect(enabled).not.toHaveProperty('temperature')

      const disabled = await sendMessage(ANTHROPIC_SSE, anthropic({ anthropicModelId: 'claude-sonnet-4-20250514' }))
      expect(disabled).not.toHaveProperty('thinking')
      expect(disabled.temperature).toBe(0)
    })
  })

  it('builds a key that changes with the effort and fast mode', () => {
    expect(chatRunOptionsKey({})).toBe('|')
    expect(chatRunOptionsKey({ chatReasoningEffort: 'high', chatFastMode: true })).toBe('high|fast')
    expect(chatRunOptionsKey({ chatReasoningEffort: 'bogus' })).toBe('|')
  })
})
