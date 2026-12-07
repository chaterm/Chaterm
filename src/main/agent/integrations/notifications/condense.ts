//  Copyright (c) 2025-present, chaterm.ai  All rights reserved.
//  This source code is licensed under the GPL-3.0

import { buildApiHandler } from '@api/index'
import { buildApiConfigurationForModel, getAllExtensionState } from '@core/storage/state'

const condensePrompt = (maxChars: number): string =>
  [
    `You shorten reports so they fit in a chat notification. Rewrite the report in the user message in at most ${maxChars} characters.`,
    'Keep the conclusions, the abnormal findings, the key numbers and the actions that are needed. Drop explanations and items that are normal.',
    'Keep the language of the report and its Markdown formatting. Output only the rewritten report.'
  ].join(' ')

/**
 * Ask a model to rewrite `report` in at most `maxChars` characters. `modelName` is the name of a configured model;
 * without it, or when it is no longer configured, the default model is used.
 * Throws when no model is available or it answers nothing.
 */
export async function condenseReport(report: string, maxChars: number, modelName = ''): Promise<string> {
  const { apiConfiguration } = await getAllExtensionState()
  if (!apiConfiguration) throw new Error('API configuration not found')
  const api = buildApiHandler(await buildApiConfigurationForModel(apiConfiguration, modelName))
  let text = ''
  for await (const chunk of api.createMessage(condensePrompt(maxChars), [{ role: 'user', content: report }])) {
    if (chunk.type === 'text') text += chunk.text
  }
  // Some models put their reasoning in think tags in front of the answer.
  const condensed = text.replace(/<think>[\s\S]*?<\/think>/g, '').trim()
  if (!condensed) throw new Error('The model returned no text')
  return condensed
}
