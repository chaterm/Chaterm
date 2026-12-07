/* eslint-disable require-yield -- attempts that fail before producing output are generators without a yield */
import { describe, expect, it, vi } from 'vitest'

import { isContextWindowExceededError, isTransientApiError, withRetry } from '../retry'

const rateLimited = () => Object.assign(new Error('rate limited'), { status: 429 })

/** A handler whose createMessage runs the given attempts in order, wrapped by the decorator the way providers use it. */
const createHandler = (attempts: Array<() => AsyncGenerator<string>>, options?: Parameters<typeof withRetry>[0]) => {
  const createMessage = vi.fn(() => attempts.shift()!())
  const descriptor: PropertyDescriptor = { value: createMessage }
  withRetry({ baseDelay: 1, ...options })({}, 'createMessage', descriptor)
  return { createMessage, run: () => descriptor.value() as AsyncGenerator<string> }
}

const collect = async (stream: AsyncGenerator<string>) => {
  const chunks: string[] = []
  for await (const chunk of stream) chunks.push(chunk)
  return chunks
}

describe('withRetry', () => {
  it('asks again after a rate limit that arrived before any output', async () => {
    const { createMessage, run } = createHandler([
      async function* () {
        throw rateLimited()
      },
      async function* () {
        yield 'a'
        yield 'b'
      }
    ])

    expect(await collect(run())).toEqual(['a', 'b'])
    expect(createMessage).toHaveBeenCalledTimes(2)
  })

  it('does not ask again once output has reached the caller, so nothing is delivered twice', async () => {
    const { createMessage, run } = createHandler(
      [
        async function* () {
          yield 'a'
          throw new Error('socket closed')
        },
        async function* () {
          yield 'a'
        }
      ],
      { retryAllErrors: true }
    )
    const chunks: string[] = []

    await expect(
      (async () => {
        for await (const chunk of run()) chunks.push(chunk)
      })()
    ).rejects.toThrow('socket closed')
    expect(chunks).toEqual(['a'])
    expect(createMessage).toHaveBeenCalledTimes(1)
  })

  it('leaves other errors to the caller unless every error is retried', async () => {
    const failing = () => [
      async function* (): AsyncGenerator<string> {
        throw new Error('bad request')
      },
      async function* () {
        yield 'a'
      }
    ]

    await expect(collect(createHandler(failing()).run())).rejects.toThrow('bad request')
    expect(await collect(createHandler(failing(), { retryAllErrors: true }).run())).toEqual(['a'])
  })

  it('gives up after the last attempt', async () => {
    const { createMessage, run } = createHandler(
      [1, 2].map(
        () =>
          async function* (): AsyncGenerator<string> {
            throw rateLimited()
          }
      ),
      { maxRetries: 2 }
    )

    await expect(collect(run())).rejects.toThrow('rate limited')
    expect(createMessage).toHaveBeenCalledTimes(2)
  })
})

describe('isTransientApiError', () => {
  it.each([
    [{ status: 429, message: 'Too Many Requests' }],
    [{ status: 503, message: 'upstream down' }],
    [{ statusCode: 529, message: 'overloaded' }],
    [{ code: 'ECONNRESET', message: 'read ECONNRESET' }],
    [{ message: 'fetch failed', cause: { code: 'UND_ERR_SOCKET' } }],
    [{ message: 'terminated' }],
    [{ message: 'Rate limit reached for requests' }],
    [{ message: 'The engine is currently overloaded' }]
  ])('treats %o as transient', (error) => {
    expect(isTransientApiError(error)).toBe(true)
  })

  it.each([
    [{ status: 400, message: 'timeout must be a number' }],
    [{ status: 401, message: 'invalid api key' }],
    [{ message: 'Invalid model' }],
    [undefined]
  ])('does not treat %o as transient', (error) => {
    expect(isTransientApiError(error)).toBe(false)
  })
})

describe('isContextWindowExceededError', () => {
  it.each([
    [{ status: 400, error: { code: 'context_length_exceeded' }, message: 'Bad request' }],
    [{ status: 400, message: "This model's maximum context length is 8192 tokens" }],
    [{ status: 400, message: 'prompt is too long: 210000 tokens > 200000 maximum' }],
    [{ message: 'Input is too long for requested model.' }]
  ])('recognises %o', (error) => {
    expect(isContextWindowExceededError(error)).toBe(true)
  })

  it.each([
    [{ status: 429, message: 'Rate limit reached: token limit per minute' }],
    [{ status: 401, message: 'invalid token' }],
    [{ status: 500, message: 'internal error' }],
    [undefined]
  ])('ignores %o', (error) => {
    expect(isContextWindowExceededError(error)).toBe(false)
  })
})
