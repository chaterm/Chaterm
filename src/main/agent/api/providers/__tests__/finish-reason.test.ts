import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

import { afterEach, describe, expect, it } from 'vitest'

import type { ApiConfiguration } from '@shared/api'
import { buildApiHandler, type ApiHandler } from '../../index'
import { yieldFinishReason } from '../../transform/stream'
import { AwsBedrockHandler } from '../bedrock'
import { OllamaHandler } from '../ollama'
import { closeAllDispatchers } from '../proxy/index'

const openServers: Server[] = []

/** Relay that answers every request with the given SSE body. */
async function startRelay(sseBody: string) {
  const server = createServer((request, response) => {
    request.resume()
    request.on('end', () => {
      response.writeHead(200, { 'content-type': 'text/event-stream' })
      response.end(sseBody)
    })
  })
  openServers.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

const sse = (events: unknown[]) => events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('')
const anthropicSse = (events: Array<{ type: string }>) => events.map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join('')

async function collect(handler: ApiHandler) {
  const chunks: unknown[] = []
  for await (const chunk of handler.createMessage('system', [{ role: 'user', content: 'hi' }])) {
    chunks.push(chunk)
  }
  return chunks
}

async function collectFromRelay(sseBody: string, configure: (baseUrl: string) => ApiConfiguration) {
  const baseUrl = await startRelay(sseBody)
  return collect(buildApiHandler({ needProxy: false, ...configure(baseUrl) }))
}

const asyncIterable = (items: unknown[]) =>
  (async function* () {
    yield* items
  })()

describe('finish reason reporting', () => {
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

  it('maps provider stop reasons and stays silent on a normal stop', () => {
    expect([...yieldFinishReason('length')]).toEqual([{ type: 'finish', reason: 'length' }])
    expect([...yieldFinishReason('max_tokens')]).toEqual([{ type: 'finish', reason: 'length' }])
    expect([...yieldFinishReason('refusal')]).toEqual([{ type: 'finish', reason: 'content_filter' }])
    expect([...yieldFinishReason('guardrail_intervened')]).toEqual([{ type: 'finish', reason: 'content_filter' }])
    expect([...yieldFinishReason('stop')]).toEqual([])
    expect([...yieldFinishReason(null)]).toEqual([])
    expect([...yieldFinishReason(undefined)]).toEqual([])
  })

  const chatCompletions = `${sse([
    { choices: [{ index: 0, delta: { content: 'cut' } }] },
    { choices: [{ index: 0, delta: {}, finish_reason: 'length' }] }
  ])}data: [DONE]\n\n`

  it('reports the output limit on OpenAI compatible chat completions', async () => {
    const chunks = await collectFromRelay(chatCompletions, (baseUrl) => ({
      apiProvider: 'openai',
      openAiBaseUrl: baseUrl,
      openAiApiKey: 'test-key',
      openAiModelId: 'gpt-5.6'
    }))

    expect(chunks).toContainEqual({ type: 'finish', reason: 'length' })
  })

  it('reports the content filter on the OpenAI responses API', async () => {
    const body = sse([{ type: 'response.incomplete', response: { incomplete_details: { reason: 'content_filter' } } }])
    const chunks = await collectFromRelay(body, (baseUrl) => ({
      apiProvider: 'openai',
      openAiBaseUrl: baseUrl,
      openAiApiKey: 'test-key',
      openAiModelId: 'gpt-5.6',
      openAiModelInfo: { apiFormat: 'responses' }
    }))

    expect(chunks).toEqual([{ type: 'finish', reason: 'content_filter' }])
  })

  it('reports the output limit on LiteLLM', async () => {
    const chunks = await collectFromRelay(chatCompletions, (baseUrl) => ({
      apiProvider: 'litellm',
      liteLlmBaseUrl: baseUrl,
      liteLlmApiKey: 'test-key',
      liteLlmModelId: 'gpt-5.6'
    }))

    expect(chunks).toContainEqual({ type: 'finish', reason: 'length' })
  })

  it('reports the output limit on Anthropic', async () => {
    const body = anthropicSse([
      { type: 'message_delta', delta: { stop_reason: 'max_tokens' }, usage: { output_tokens: 5 } } as { type: string },
      { type: 'message_stop' }
    ])
    const chunks = await collectFromRelay(body, (baseUrl) => ({
      apiProvider: 'anthropic',
      anthropicBaseUrl: baseUrl,
      anthropicApiKey: 'test-key',
      anthropicModelId: 'claude-opus-5-5'
    }))

    expect(chunks).toContainEqual({ type: 'finish', reason: 'length' })
  })

  it('reports the output limit on Ollama', async () => {
    const handler = new OllamaHandler({ ollamaModelId: 'llama3' })
    Object.assign(handler, {
      client: { chat: async () => asyncIterable([{ message: { content: 'cut' } }, { message: { content: '' }, done_reason: 'length' }]) }
    })

    expect(await collect(handler)).toContainEqual({ type: 'finish', reason: 'length' })
  })

  it('reports the output limit on Bedrock Claude models', async () => {
    const handler = new AwsBedrockHandler({ apiModelId: 'us.anthropic.claude-3-5-sonnet-20241022-v2:0' })
    const events = [{ type: 'message_delta', delta: { stop_reason: 'max_tokens' }, usage: { output_tokens: 5 } }]
    Object.assign(handler, { getAnthropicClient: async () => ({ messages: { create: async () => asyncIterable(events) } }) })

    expect(await collect(handler)).toContainEqual({ type: 'finish', reason: 'length' })
  })

  it('reports a guardrail stop on Bedrock Nova models', async () => {
    const handler = new AwsBedrockHandler({ apiModelId: 'us.amazon.nova-lite-v1:0' })
    const events = [{ messageStop: { stopReason: 'guardrail_intervened' } }]
    Object.assign(handler, { getBedrockClient: async () => ({ send: async () => ({ stream: asyncIterable(events) }) }) })

    expect(await collect(handler)).toContainEqual({ type: 'finish', reason: 'content_filter' })
  })
})
