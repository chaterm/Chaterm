import { createServer, type IncomingHttpHeaders, type Server } from 'node:http'
import { connect, type AddressInfo } from 'node:net'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { parseAssistantMessageV2 } from '../../../core/assistant-message'
import { buildApiHandler } from '../../index'
import type { ApiStreamChunk } from '../../transform/stream'
import { closeAllDispatchers } from '../proxy/index'

type RecordedRequest = {
  url?: string
  headers: IncomingHttpHeaders
  body: string
}

type RelayResponse = { status: number; body: string; contentType: string }

const CHAT_COMPLETION_BODY = {
  id: 'chatcmpl-openai-provider-test',
  object: 'chat.completion',
  model: 'relay-openai-model',
  choices: [{ index: 0, message: { role: 'assistant', content: 'ok' }, finish_reason: 'stop' }]
}

const openServers: Server[] = []

async function listen(server: Server): Promise<string> {
  openServers.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address() as AddressInfo | null
  if (!address || typeof address === 'string') throw new Error('Test server did not expose a port')
  return `http://127.0.0.1:${address.port}`
}

/** Relay that records what actually reached the wire. */
async function startRelay(respond?: () => RelayResponse) {
  const requests: RecordedRequest[] = []
  const server = createServer((request, response) => {
    const recorded: RecordedRequest = { url: request.url, headers: request.headers, body: '' }
    requests.push(recorded)
    request.setEncoding('utf8')
    request.on('data', (chunk: string) => {
      recorded.body += chunk
    })
    request.on('end', () => {
      const custom = respond?.()
      response.writeHead(custom?.status ?? 200, { 'content-type': custom?.contentType ?? 'application/json' })
      response.end(custom?.body ?? JSON.stringify(CHAT_COMPLETION_BODY))
    })
  })
  return { baseUrl: await listen(server), requests }
}

/**
 * Forward proxy implementing only CONNECT tunnelling, which is what undici's
 * ProxyAgent uses. Counting tunnels makes a silently ignored dispatcher fail.
 */
async function startForwardProxy() {
  const tunnelled: string[] = []
  const server = createServer((_request, response) => {
    response.writeHead(405).end()
  })
  server.on('connect', (request, clientSocket, head) => {
    tunnelled.push(request.url ?? '')
    const [host, port] = (request.url ?? '').split(':')
    const upstream = connect(Number(port), host, () => {
      clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      if (head?.length) upstream.write(head)
      upstream.pipe(clientSocket)
      clientSocket.pipe(upstream)
    })
    const destroy = () => {
      upstream.destroy()
      clientSocket.destroy()
    }
    upstream.on('error', destroy)
    clientSocket.on('error', destroy)
  })
  const baseUrl = await listen(server)
  return { port: Number(new URL(baseUrl).port), tunnelled }
}

function sseBody(events: unknown[]): string {
  return `${events.map((event) => `data: ${JSON.stringify(event)}`).join('\n\n')}\n\ndata: [DONE]\n\n`
}

describe('OpenAI compatible provider', () => {
  afterEach(async () => {
    vi.unstubAllGlobals()
    await closeAllDispatchers()
    await Promise.all(
      openServers.splice(0).map(
        (server) =>
          new Promise<void>((resolve, reject) => {
            server.closeAllConnections?.()
            server.close((error) => (error ? reject(error) : resolve()))
          })
      )
    )
  })

  it('validates without relying on the host global fetch', async () => {
    const { baseUrl, requests } = await startRelay()

    // The SDK captures globalThis.fetch at construction time, so a provider that
    // stopped passing undici's fetch would pick this up and fail.
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('host global fetch should not be used')
      })
    )

    const handler = buildApiHandler({
      apiProvider: 'openai',
      needProxy: false,
      openAiBaseUrl: baseUrl,
      openAiApiKey: 'openai-provider-test-key',
      openAiModelId: 'relay-openai-model'
    })

    await expect(handler.validateApiKey()).resolves.toEqual({ isValid: true })
    expect(requests[0]?.url).toBe('/v1/chat/completions')
  })

  it('strips x-stainless-* telemetry headers while keeping auth and custom headers', async () => {
    const { baseUrl, requests } = await startRelay()

    const handler = buildApiHandler({
      apiProvider: 'openai',
      needProxy: false,
      openAiBaseUrl: baseUrl,
      openAiApiKey: 'openai-provider-test-key',
      openAiModelId: 'relay-openai-model',
      openAiHeaders: { 'X-Relay-Tenant': 'acme' }
    })

    await expect(handler.validateApiKey()).resolves.toEqual({ isValid: true })

    const headers = requests[0]?.headers ?? {}
    expect(Object.keys(headers).filter((name) => name.startsWith('x-stainless-'))).toEqual([])
    expect(headers.authorization).toBe('Bearer openai-provider-test-key')
    expect(headers['x-relay-tenant']).toBe('acme')
    // Stripping the UA makes undici substitute `user-agent: undici`, a worse WAF
    // signal than the SDK's own value, so it must stay on the wire.
    expect(headers['user-agent']).toMatch(/^OpenAI\/JS/)
  })

  it('sends requests through the configured proxy', async () => {
    const { baseUrl, requests } = await startRelay()
    const proxy = await startForwardProxy()

    const handler = buildApiHandler({
      apiProvider: 'openai',
      needProxy: true,
      proxyConfig: { type: 'HTTP', host: '127.0.0.1', port: proxy.port },
      openAiBaseUrl: baseUrl,
      openAiApiKey: 'openai-provider-test-key',
      openAiModelId: 'relay-openai-model'
    })

    await expect(handler.validateApiKey()).resolves.toEqual({ isValid: true })

    expect(proxy.tunnelled).toEqual([new URL(baseUrl).host])
    expect(requests).toHaveLength(1)
  })

  // SOCKS4 used to reach undici's ProxyAgent and fail with an opaque
  // "Invalid URL protocol", taking down handler construction.
  it('reports an actionable error for SOCKS4 proxies', () => {
    expect(() =>
      buildApiHandler({
        apiProvider: 'openai',
        needProxy: true,
        proxyConfig: { type: 'SOCKS4', host: '127.0.0.1', port: 1080 },
        openAiBaseUrl: 'http://127.0.0.1:1',
        openAiApiKey: 'openai-provider-test-key',
        openAiModelId: 'relay-openai-model'
      })
    ).toThrow(/SOCKS4 proxy is not supported/)
  })

  it('parses streamed chat completion chunks', async () => {
    const { baseUrl } = await startRelay(() => ({
      status: 200,
      contentType: 'text/event-stream',
      body: sseBody([
        { choices: [{ index: 0, delta: { content: 'Hel' } }] },
        { choices: [{ index: 0, delta: { content: 'lo' } }] },
        { choices: [{ index: 0, delta: { reasoning_content: 'because' } }] },
        { choices: [], usage: { prompt_tokens: 11, completion_tokens: 3 } }
      ])
    }))

    const handler = buildApiHandler({
      apiProvider: 'openai',
      needProxy: false,
      openAiBaseUrl: baseUrl,
      openAiApiKey: 'openai-provider-test-key',
      openAiModelId: 'relay-openai-model'
    })

    const chunks: ApiStreamChunk[] = []
    for await (const chunk of handler.createMessage('system', [{ role: 'user', content: 'hi' }])) {
      chunks.push(chunk)
    }

    expect(chunks).toEqual([
      { type: 'text', text: 'Hel' },
      { type: 'text', text: 'lo' },
      { type: 'reasoning', reasoning: 'because' },
      { type: 'usage', inputTokens: 11, outputTokens: 3 }
    ])
  })

  describe('native tool calling', () => {
    const TOOL_CALL_SSE = sseBody([
      { choices: [{ index: 0, delta: { content: 'Checking.' } }] },
      {
        choices: [
          { index: 0, delta: { tool_calls: [{ index: 0, id: 'call_1', function: { name: 'execute_command', arguments: '{"command":"ls' } }] } }
        ]
      },
      { choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: ' -la","ip":"10.0.0.1"}' } }] } }] },
      { choices: [{ index: 0, delta: { tool_calls: [{ index: 1, id: 'call_2', function: { name: 'execute_command', arguments: '{}' } }] } }] },
      { choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] }
    ])
    const TEXT_SSE = sseBody([{ choices: [{ index: 0, delta: { content: 'ok' } }] }])
    const sseResponse = (body: string): RelayResponse => ({ status: 200, contentType: 'text/event-stream', body })
    const badRequest = (message: string): RelayResponse => ({
      status: 400,
      contentType: 'application/json',
      body: JSON.stringify({ error: { message } })
    })

    const nativeHandler = (baseUrl: string, options: Record<string, unknown> = {}) =>
      buildApiHandler({
        apiProvider: 'openai',
        needProxy: false,
        openAiBaseUrl: baseUrl,
        openAiApiKey: 'openai-provider-test-key',
        openAiModelId: 'relay-openai-model',
        useNativeTools: true,
        ...options
      })

    const collect = async (handler: ReturnType<typeof buildApiHandler>) => {
      const chunks: ApiStreamChunk[] = []
      for await (const chunk of handler.createMessage('system', [{ role: 'user', content: 'hi' }])) {
        chunks.push(chunk)
      }
      return chunks
    }

    it('offers the tools and bridges the first streamed call into XML after the text', async () => {
      const { baseUrl, requests } = await startRelay(() => sseResponse(TOOL_CALL_SSE))

      const chunks = await collect(nativeHandler(baseUrl))

      const body = JSON.parse(requests[0].body)
      expect(body.tools.length).toBeGreaterThan(0)
      expect(body).not.toHaveProperty('tool_choice')
      expect(body.messages[0].content).toContain('Native tool calling')

      expect(chunks[0]).toEqual({ type: 'text', text: 'Checking.' })
      const bridged = chunks.at(-1) as { type: string; text: string; nativeToolCall?: boolean }
      expect(bridged.nativeToolCall).toBe(true)
      expect(parseAssistantMessageV2(bridged.text, { nativeToolCall: true })).toEqual([
        { type: 'tool_use', name: 'execute_command', params: { command: 'ls -la', ip: '10.0.0.1' }, partial: false }
      ])
    })

    it('sends no tools outside agent mode or for models that need the R1 format', async () => {
      const { baseUrl, requests } = await startRelay(() => sseResponse(TEXT_SSE))

      await collect(nativeHandler(baseUrl, { useNativeTools: false }))
      await collect(nativeHandler(baseUrl, { openAiModelInfo: { supportsPromptCache: false, isR1FormatRequired: true } }))

      for (const request of requests) {
        const body = JSON.parse(request.body)
        expect(body).not.toHaveProperty('tools')
        expect(JSON.stringify(body.messages)).not.toContain('Native tool calling')
      }
      expect(JSON.parse(requests[1].body).messages[0].role).toBe('user')
    })

    it('falls back to XML tool calls for an endpoint that rejects tools, and remembers it', async () => {
      let call = 0
      const { baseUrl, requests } = await startRelay(() => (call++ === 0 ? badRequest('tools is not supported') : sseResponse(TEXT_SSE)))
      const handler = nativeHandler(baseUrl)

      expect(await collect(handler)).toEqual([{ type: 'text', text: 'ok' }])
      await collect(handler)

      const bodies = requests.map((request) => JSON.parse(request.body))
      expect(bodies).toHaveLength(3)
      expect(bodies[0]).toHaveProperty('tools')
      expect(bodies[1]).not.toHaveProperty('tools')
      expect(bodies[1].messages[0].content).toBe('system')
      expect(bodies[2]).not.toHaveProperty('tools')
    })

    it('keeps offering tools when the request fails without them as well', async () => {
      let call = 0
      const { baseUrl, requests } = await startRelay(() => (call++ < 2 ? badRequest('model not found') : sseResponse(TEXT_SSE)))
      const handler = nativeHandler(baseUrl)

      await expect(collect(handler)).rejects.toThrow('model not found')
      await collect(handler)

      const bodies = requests.map((request) => JSON.parse(request.body))
      expect(bodies).toHaveLength(3)
      expect(bodies[2]).toHaveProperty('tools')
    })

    it('does not blame the tools for a context overflow', async () => {
      const { baseUrl, requests } = await startRelay(() => badRequest("This model's maximum context length is 8192 tokens"))

      await expect(collect(nativeHandler(baseUrl))).rejects.toThrow('maximum context length')
      expect(requests).toHaveLength(1)
    })
  })

  it.each([
    ['gpt-6-sol', 'max_completion_tokens', 'max_tokens'],
    ['o3-mini', 'max_completion_tokens', 'max_tokens'],
    ['relay-openai-model', 'max_tokens', 'max_completion_tokens']
  ])('sends the output limit of %s as %s', async (modelId, expectedField, absentField) => {
    const { baseUrl, requests } = await startRelay(() => ({
      status: 200,
      contentType: 'text/event-stream',
      body: sseBody([{ choices: [{ index: 0, delta: { content: 'ok' } }] }])
    }))

    const handler = buildApiHandler({
      apiProvider: 'openai',
      needProxy: false,
      openAiBaseUrl: baseUrl,
      openAiApiKey: 'openai-provider-test-key',
      openAiModelId: modelId,
      openAiModelInfo: { supportsPromptCache: false, maxTokens: 4096 }
    })

    for await (const _chunk of handler.createMessage('system', [{ role: 'user', content: 'hi' }])) {
      // Drain the stream so the request is sent.
    }
    await expect(handler.validateApiKey()).resolves.toEqual({ isValid: true })

    const [streamBody, validationBody] = requests.map((request) => JSON.parse(request.body))
    expect(streamBody[expectedField]).toBe(4096)
    expect(streamBody).not.toHaveProperty(absentField)
    expect(validationBody[expectedField]).toBe(16)
    expect(validationBody).not.toHaveProperty(absentField)
  })

  it.each([
    ['high', 'high'],
    ['unsupported', 'medium'],
    [undefined, 'medium']
  ])('sends reasoning effort %s from settings as %s for o-series models', async (configured, sent) => {
    const { baseUrl, requests } = await startRelay(() => ({
      status: 200,
      contentType: 'text/event-stream',
      body: sseBody([{ choices: [{ index: 0, delta: { content: 'ok' } }] }])
    }))

    const handler = buildApiHandler({
      apiProvider: 'openai',
      needProxy: false,
      openAiBaseUrl: baseUrl,
      openAiApiKey: 'openai-provider-test-key',
      openAiModelId: 'o3-mini',
      reasoningEffort: configured
    })

    for await (const _chunk of handler.createMessage('system', [{ role: 'user', content: 'hi' }])) {
      // Drain the stream so the request is sent.
    }

    expect(JSON.parse(requests[0].body).reasoning_effort).toBe(sent)
  })

  it('exposes configured context and output limits for custom models', () => {
    const handler = buildApiHandler({
      apiProvider: 'openai',
      openAiBaseUrl: 'http://127.0.0.1:1',
      openAiApiKey: 'openai-provider-test-key',
      openAiModelId: 'claude-opus-5',
      openAiModelInfo: {
        supportsPromptCache: false,
        contextWindow: 1_000_000,
        maxTokens: 32_768,
        apiFormat: 'chat-completions'
      }
    })

    expect(handler.getModel().info).toMatchObject({
      contextWindow: 1_000_000,
      maxTokens: 32_768
    })
  })

  it('uses configured limits for a LiteLLM-backed default model', () => {
    const handler = buildApiHandler({
      apiProvider: 'default',
      defaultBaseUrl: 'http://127.0.0.1:1',
      defaultApiKey: 'default-provider-test-key',
      defaultModelId: 'claude-opus-5',
      defaultModelInfoMap: {
        'claude-opus-5': { contextWindow: 1_000_000, maxTokens: 32_768 }
      }
    })

    expect(handler.getModel().info).toMatchObject({
      contextWindow: 1_000_000,
      maxTokens: 32_768
    })
  })

  it('uses the Azure client shape when an API version is configured', async () => {
    const { baseUrl, requests } = await startRelay()

    const handler = buildApiHandler({
      apiProvider: 'openai',
      needProxy: false,
      openAiBaseUrl: `${baseUrl}#`,
      openAiApiKey: 'azure-provider-test-key',
      openAiModelId: 'relay-azure-model',
      azureApiVersion: '2024-08-01-preview'
    })

    await expect(handler.validateApiKey()).resolves.toEqual({ isValid: true })

    // AzureOpenAI authenticates with api-key and pins the version via query string.
    expect(requests[0]?.url).toContain('api-version=2024-08-01-preview')
    expect(requests[0]?.headers['api-key']).toBe('azure-provider-test-key')
  })
})
