import { v4 as uuidv4 } from 'uuid'
import type { ChatMessage, MessageContent, HostOption, TreeHostOption, HostItemType } from './types'
import type { HostInfo } from '@shared/ExtensionMessage'
import type { ContentPart } from '@shared/WebviewMessage'

export const createNewMessage = (
  role: 'user' | 'assistant',
  content: string | MessageContent,
  type = 'message',
  ask = '',
  say = '',
  ts = 0,
  partial = false,
  hostInfo?: HostInfo
): ChatMessage => ({
  id: uuidv4(),
  role,
  content,
  type,
  ask,
  say,
  ts,
  partial,
  ...(hostInfo && {
    hostId: hostInfo.hostId,
    hostName: hostInfo.hostName,
    colorTag: hostInfo.colorTag
  })
})

export const pickHostInfo = (partial: Partial<ChatMessage>): HostInfo | undefined => {
  const { hostId, hostName, colorTag } = partial
  return hostId || hostName || colorTag ? { hostId, hostName, colorTag } : undefined
}

export const parseMessageContent = (text: string): string | MessageContent => {
  try {
    return JSON.parse(text)
  } catch (e) {
    return text
  }
}

export const truncateText = (text: string, maxLength = 15): string => {
  return text.length > maxLength ? `${text.substring(0, maxLength)}...` : text
}

/** Format token counts using compact K/M units for context usage displays. */
export const formatTokenCount = (tokens: number): string => {
  if (tokens >= 1_000_000) {
    return `${(tokens / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  }
  if (tokens >= 1_000) {
    return `${(tokens / 1_000).toFixed(1).replace(/\.0$/, '')}K`
  }
  return `${tokens}`
}

export const getChipLabel = (part: Extract<ContentPart, { type: 'chip' }>): string => {
  if (part.chipType === 'doc') {
    return part.ref.name || part.ref.absPath
  }
  if (part.chipType === 'command') {
    return part.ref.label || part.ref.command
  }
  if (part.chipType === 'skill') {
    return part.ref.skillName
  }
  return part.ref.title || part.ref.taskId
}

// Check if asset type is a network switch device
export const isSwitchAssetType = (assetType?: string): boolean => {
  return assetType?.startsWith('person-switch-') ?? false
}

/** Match host list row by label (IP) or title (e.g. bastion remark, hostname) */
export const hostLabelOrTitleMatches = (item: { label?: string; title?: string }, searchTerm: string): boolean => {
  const term = searchTerm.toLowerCase()
  const label = (item.label ?? '').toLowerCase()
  const title = (item.title ?? '').toLowerCase()
  return label.includes(term) || title.includes(term)
}

// Convert a tree node from the backend into a host list row
export const treeHostToOption = (item: TreeHostOption, level: number): HostOption => ({
  key: item.key,
  label: item.label || '',
  title: item.title,
  value: item.key,
  uuid: item.uuid,
  connect: item.connection,
  type: item.type as HostItemType,
  selectable: item.selectable !== false,
  organizationUuid: item.organizationUuid,
  assetType: item.assetType,
  level
})

// Format tree structure data from backend to host options.
// Order: personal hosts without a group, favorites of each workspace, personal asset groups,
// folders and categories of bastion assets, bastion hosts.
export const formatHosts = (
  data: { personal?: TreeHostOption[]; jumpservers?: TreeHostOption[]; favorites?: TreeHostOption[]; folders?: TreeHostOption[] },
  labels: { favorites: string; personal: string; bastion: string } = { favorites: '', personal: '', bastion: '' }
): HostOption[] => {
  const result: HostOption[] = []
  const groups = new Map<string, TreeHostOption[]>()

  for (const item of data.personal ?? []) {
    if (!item.groupName) {
      result.push(treeHostToOption(item, 0))
      continue
    }
    const members = groups.get(item.groupName)
    if (members) {
      members.push(item)
    } else {
      groups.set(item.groupName, [item])
    }
  }

  // Personal hosts and bastion assets keep their favorites apart, as the two workspaces do.
  // Shown like a bastion row: the title first, the label (the workspace) as the remark.
  const favorites = data.favorites ?? []
  const favoriteGroups: Array<[string, string, TreeHostOption[]]> = [
    ['favorites_personal', labels.personal, favorites.filter((item) => item.type === 'personal')],
    ['favorites_bastion', labels.bastion, favorites.filter((item) => item.type !== 'personal')]
  ]
  for (const [key, workspace, members] of favoriteGroups) {
    if (members.length === 0) continue
    result.push({
      key,
      label: workspace,
      title: labels.favorites,
      value: key,
      uuid: key,
      connect: '',
      type: 'group',
      selectable: false,
      level: 0,
      children: members,
      childrenCount: members.length
    })
  }

  for (const [name, members] of groups) {
    result.push({
      key: `group_${name}`,
      label: name,
      value: `group_${name}`,
      uuid: `group_${name}`,
      connect: '',
      type: 'group',
      selectable: false,
      level: 0,
      children: members,
      childrenCount: members.length
    })
  }

  for (const folder of data.folders ?? []) {
    result.push({
      ...treeHostToOption(folder, 0),
      children: folder.children,
      childrenCount: folder.children?.length || 0
    })
  }

  // Format bastion host nodes with children
  for (const js of data.jumpservers ?? []) {
    result.push({
      key: js.key,
      label: js.label || '',
      title: js.title,
      value: js.key,
      uuid: js.uuid,
      connect: js.connection,
      type: 'bastion',
      selectable: false,
      level: 0,
      children: js.children,
      childrenCount: js.children?.length || 0
    })
  }

  return result
}

// Type guard to check if content is a string
export const isStringContent = (content: string | MessageContent): content is string => {
  return typeof content === 'string'
}

// Format timestamp to date string (YYYY.MM.DD)
export const formatDateFromTimestamp = (ts: number): string => {
  const date = new Date(ts)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}.${month}.${day}`
}

// Get date label (today, yesterday, or formatted date)
export const getDateLabel = (ts: number, t: (key: string) => string): string => {
  const today = new Date()
  const date = new Date(ts)

  // Reset time to compare only dates
  today.setHours(0, 0, 0, 0)
  date.setHours(0, 0, 0, 0)

  const diffTime = today.getTime() - date.getTime()
  const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24))

  if (diffDays === 0) {
    return t('ai.today')
  } else if (diffDays === 1) {
    return t('ai.yesterday')
  } else {
    return formatDateFromTimestamp(ts)
  }
}

// Image file extensions for detection
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.svg'])

// Check if a file is an image based on extension
export const isImageFile = (relPath: string): boolean => {
  const ext = relPath.toLowerCase().split('.').pop()
  return ext ? IMAGE_EXTS.has(`.${ext}`) : false
}

// Get image media type from file extension
export const getImageMediaType = (relPath: string): 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp' | 'image/bmp' | 'image/svg+xml' => {
  const ext = relPath.toLowerCase().split('.').pop()
  switch (ext) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg'
    case 'gif':
      return 'image/gif'
    case 'bmp':
      return 'image/bmp'
    case 'svg':
      return 'image/svg+xml'
    case 'webp':
      return 'image/webp'
    case 'png':
      return 'image/png'
    default:
      return 'image/png'
  }
}

// Image formats the model providers accept as input
const SUPPORTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'] as const

export const isSupportedImageType = (mediaType: string): mediaType is (typeof SUPPORTED_IMAGE_TYPES)[number] =>
  (SUPPORTED_IMAGE_TYPES as readonly string[]).includes(mediaType)

// Models known to reject image input. Chaterm has no capability data for user-configured
// models, so this lists only well-known text-only families; unknown models get no warning.
// Each entry excludes the vision variants of the same family (e.g. glm-4.6v, grok-2-vision).
const TEXT_ONLY_MODEL_PATTERNS = [
  // OpenAI: legacy chat models, the small o-series and the open-weight models
  /gpt-3\.5/,
  /(^|[/:])gpt-4(-0\d{3}|-32k(-0\d{3})?)?$/,
  /o1-mini|o1-preview|o3-mini/,
  /gpt-oss/,
  // Anthropic: only the models before Claude 3
  /claude-(instant|2)/,
  // DeepSeek: the legacy chat/reasoner/coder names, the V2/V3/R1 open models and V4-Flash.
  // V4-Flash-Vision and V4.1 (API name deepseek-flash) accept images.
  /deepseek-(chat|reasoner|coder|r1|v[23](\.\d)?(?![.\d]))/,
  /deepseek-v4-flash(?!.*vision)/,
  // Zhipu: GLM-4.x and GLM-5 up to 5.2. Vision models carry a trailing "v" on the version
  // (glm-4v, glm-4.6v, glm-5v-turbo), and the series accepts images from GLM-5.3 on.
  /glm-(4(\.\d+)?|5(\.[12])?)(?![.\d]|v)/,
  // Moonshot: moonshot-v1 without "vision", and Kimi K2 (K2.5 accepts images)
  /moonshot-v1(?!.*vision)/,
  /kimi-k2(?!\.\d)/,
  // Alibaba: coder models up to Qwen3 and the QwQ reasoning models. Qwen3.5 and later accept
  // images, and the qwen-plus/max/turbo aliases move between versions, so they are not listed.
  /qwen(2\.5|3)?-coder|qwq/,
  // Tencent Hunyuan and MiniMax: text-only unless the name says "vision"
  /hunyuan(?!.*vision)/,
  /minimax-m[12](?![.\d])|abab/,
  // Baidu ERNIE before 4.5, StepFun step-1/step-2 (step-1v, step-1o and step-3 accept images)
  /ernie-(3\.5|4\.0|speed|lite|tiny)/,
  /step-[12]-(\d+k|mini|flash)/,
  // Doubao pro/lite; the vision models have "vision" in the name
  /doubao-(1[.-]5-)?(pro|lite)(?!.*vision)/,
  // Mistral: Codestral and the older open models (Devstral 2 accepts images)
  /codestral|mixtral|mistral-nemo|mistral-7b/,
  // xAI: Grok 2 and 3 without "vision", and the code model
  /grok-[23](?!.*vision)|grok-code/,
  // Open models commonly served through Ollama or LiteLLM
  /codellama|llama-?[23](?!.*vision)/,
  /phi-?[34](?!.*(vision|multimodal))/,
  /gemma-?2/,
  // Amazon Nova Micro and Cohere Command
  /nova-micro/,
  /command-(r|a)(?!.*vision)/
]

export const isKnownTextOnlyModel = (modelName: string): boolean => {
  const name = modelName.toLowerCase()
  return TEXT_ONLY_MODEL_PATTERNS.some((pattern) => pattern.test(name))
}

const decodeImageToPngBlob = (dataUrl: string): Promise<Blob> => {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        reject(new Error('Canvas 2D context unavailable'))
        return
      }
      ctx.drawImage(img, 0, 0)
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG encoding failed'))), 'image/png')
    }
    img.onerror = () => reject(new Error('Image decode failed'))
    img.src = dataUrl
  })
}

// Copy a base64 image to the system clipboard. Chromium only accepts image/png
// on the async clipboard, so other formats are re-encoded through a canvas.
export const copyImageToClipboard = async (mediaType: string, base64Data: string): Promise<void> => {
  const pngBlob =
    mediaType === 'image/png'
      ? Promise.resolve(new Blob([Uint8Array.from(atob(base64Data), (c) => c.charCodeAt(0))], { type: 'image/png' }))
      : decodeImageToPngBlob(`data:${mediaType};base64,${base64Data}`)
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })])
}
