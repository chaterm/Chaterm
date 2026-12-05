// Logos are the SVGs from lobe-icons (MIT), https://github.com/lobehub/lobe-icons
import baidu from '@/assets/icons/model-providers/baidu-color.svg'
import bedrock from '@/assets/icons/model-providers/bedrock-color.svg'
import claude from '@/assets/icons/model-providers/claude-color.svg'
import deepseek from '@/assets/icons/model-providers/deepseek-color.svg'
import doubao from '@/assets/icons/model-providers/doubao-color.svg'
import gemini from '@/assets/icons/model-providers/gemini-color.svg'
import grok from '@/assets/icons/model-providers/grok.svg'
import hunyuan from '@/assets/icons/model-providers/hunyuan-color.svg'
import kimi from '@/assets/icons/model-providers/kimi.svg'
import minimax from '@/assets/icons/model-providers/minimax-color.svg'
import ollama from '@/assets/icons/model-providers/ollama.svg'
import openai from '@/assets/icons/model-providers/openai.svg'
import qwen from '@/assets/icons/model-providers/qwen-color.svg'
import stepfun from '@/assets/icons/model-providers/stepfun-color.svg'
import zhipu from '@/assets/icons/model-providers/zhipu-color.svg'

export interface ModelLogo {
  src: string
  /** Single-colour logo that has to follow the theme's text colour. */
  mono: boolean
}

const color = (src: string): ModelLogo => ({ src, mono: false })
const mono = (src: string): ModelLogo => ({ src, mono: true })

// Checked in order, so a gateway alias such as "claude-gpt-5" resolves to the model family it serves.
const MODEL_NAME_LOGOS: [RegExp, ModelLogo][] = [
  [/gpt|(^|[-/])o[134](-|$)/, mono(openai)],
  [/claude|fable|opus|sonnet|haiku/, color(claude)],
  [/gemini/, color(gemini)],
  [/deepseek/, color(deepseek)],
  [/qwen|qwq/, color(qwen)],
  [/glm/, color(zhipu)],
  [/minimax/, color(minimax)],
  [/kimi|moonshot/, mono(kimi)],
  [/doubao/, color(doubao)],
  [/grok/, mono(grok)],
  // "hy" and "step" only count as a leading name segment, so they do not match inside other words.
  [/hunyuan|(^|[-/])hy([-_\d]|$)/, color(hunyuan)],
  [/stepfun|(^|[-/])step[-_\d]/, color(stepfun)],
  [/ernie|wenxin|qianfan|baidu/, color(baidu)]
]

const PROVIDER_LOGOS: Record<string, ModelLogo> = {
  anthropic: color(claude),
  openai: mono(openai),
  deepseek: color(deepseek),
  ollama: mono(ollama),
  bedrock: color(bedrock)
}

/** Logo of the vendor behind a model: by model name first, then by the provider it is configured under. */
export function getModelLogo(modelName: string, apiProvider?: string): ModelLogo | undefined {
  const name = modelName.toLowerCase()
  return MODEL_NAME_LOGOS.find(([pattern]) => pattern.test(name))?.[1] ?? PROVIDER_LOGOS[apiProvider ?? '']
}
