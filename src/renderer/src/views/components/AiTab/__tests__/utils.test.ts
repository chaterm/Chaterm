import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { copyImageToClipboard, formatHosts, formatTokenCount, isKnownTextOnlyModel, isSupportedImageType } from '../utils'
import type { TreeHostOption } from '../types'

describe('formatTokenCount', () => {
  it('formats million-token context windows with M units', () => {
    expect(formatTokenCount(1_000_000)).toBe('1M')
    expect(formatTokenCount(1_500_000)).toBe('1.5M')
  })

  it('keeps smaller token counts in compact K units', () => {
    expect(formatTokenCount(1_000)).toBe('1K')
    expect(formatTokenCount(16_800)).toBe('16.8K')
    expect(formatTokenCount(999)).toBe('999')
  })
})

describe('copyImageToClipboard', () => {
  const write = vi.fn<(items: ClipboardItem[]) => Promise<void>>()
  let lastImage: { onload: (() => void) | null; onerror: (() => void) | null; src: string; naturalWidth: number; naturalHeight: number }

  beforeEach(() => {
    write.mockReset().mockResolvedValue()
    vi.stubGlobal('navigator', { clipboard: { write } })
    vi.stubGlobal(
      'ClipboardItem',
      class {
        constructor(public items: Record<string, Promise<Blob>>) {}
      }
    )
    vi.stubGlobal(
      'Image',
      class {
        onload: (() => void) | null = null
        onerror: (() => void) | null = null
        naturalWidth = 2
        naturalHeight = 3
        private _src = ''
        constructor() {
          // eslint-disable-next-line @typescript-eslint/no-this-alias
          lastImage = this
        }
        get src() {
          return this._src
        }
        set src(value: string) {
          this._src = value
        }
      }
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const writtenBlob = () => (write.mock.calls[0][0][0] as unknown as { items: Record<string, Promise<Blob>> }).items['image/png']

  it('writes PNG data straight to the clipboard', async () => {
    await copyImageToClipboard('image/png', btoa('png-bytes'))

    const blob = await writtenBlob()
    expect(blob.type).toBe('image/png')
    expect(blob.size).toBe('png-bytes'.length)
  })

  it('re-encodes other formats to PNG through a canvas', async () => {
    const pngBlob = new Blob(['x'], { type: 'image/png' })
    const drawImage = vi.fn()
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({ drawImage }),
      toBlob: (cb: (b: Blob | null) => void) => cb(pngBlob)
    }
    const realCreate = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) =>
      tag === 'canvas' ? canvas : realCreate(tag)) as typeof document.createElement)

    const pending = copyImageToClipboard('image/jpeg', 'abc')
    expect(lastImage.src).toBe('data:image/jpeg;base64,abc')
    lastImage.onload?.()
    await pending

    await expect(writtenBlob()).resolves.toBe(pngBlob)
    expect(canvas.width).toBe(2)
    expect(canvas.height).toBe(3)
    expect(drawImage).toHaveBeenCalled()
  })

  it('rejects when the image cannot be decoded', async () => {
    const pending = copyImageToClipboard('image/webp', 'bad')
    const assertion = expect(writtenBlob()).rejects.toThrow('Image decode failed')
    lastImage.onerror?.()
    await assertion
    await pending
  })

  it('rejects when no 2D context is available', async () => {
    const realCreate = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) =>
      tag === 'canvas' ? { getContext: () => null } : realCreate(tag)) as typeof document.createElement)

    const pending = copyImageToClipboard('image/gif', 'abc')
    const assertion = expect(writtenBlob()).rejects.toThrow('Canvas 2D context unavailable')
    lastImage.onload?.()
    await assertion
    await pending
  })

  it('rejects when PNG encoding yields no blob', async () => {
    const realCreate = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) =>
      tag === 'canvas'
        ? { getContext: () => ({ drawImage: vi.fn() }), toBlob: (cb: (b: Blob | null) => void) => cb(null) }
        : realCreate(tag)) as typeof document.createElement)

    const pending = copyImageToClipboard('image/gif', 'abc')
    const assertion = expect(writtenBlob()).rejects.toThrow('PNG encoding failed')
    lastImage.onload?.()
    await assertion
    await pending
  })
})

describe('image input checks', () => {
  it('accepts only the image formats the providers take', () => {
    expect(['image/jpeg', 'image/png', 'image/gif', 'image/webp'].every(isSupportedImageType)).toBe(true)
    expect(isSupportedImageType('image/bmp')).toBe(false)
    expect(isSupportedImageType('image/svg+xml')).toBe(false)
  })

  it.each([
    'deepseek-chat',
    'deepseek-reasoner',
    'deepseek-r1:8b',
    'deepseek-v3.2',
    'deepseek-v4-flash',
    'GPT-3.5-turbo',
    'gpt-4',
    'openai/gpt-4-0613',
    'o3-mini',
    'gpt-oss-120b',
    'claude-2.1',
    'glm-4-plus',
    'glm-4.6',
    'glm-4.7-flash',
    'glm-5',
    'glm-5.2',
    'moonshot-v1-32k',
    'kimi-k2-0905-preview',
    'qwen3-coder-plus',
    'qwq-32b',
    'hunyuan-turbos-latest',
    'MiniMax-M2',
    'ernie-4.0-8k',
    'step-2-16k',
    'doubao-1.5-pro-32k',
    'codestral-latest',
    'grok-3-mini',
    'grok-code-fast-1',
    'llama3.1:8b',
    'llama-3.3-70b-versatile',
    'phi-4',
    'gemma2:9b',
    'amazon.nova-micro-v1:0',
    'command-r-plus'
  ])('flags the text-only model %s', (model) => {
    expect(isKnownTextOnlyModel(model)).toBe(true)
  })

  it.each([
    'claude-sonnet-5-5',
    'claude-3-5-sonnet-20241022',
    'gpt-4o',
    'gpt-4-turbo',
    'gpt-4.1',
    'gpt-5.6',
    'o1',
    'o4-mini',
    'gemini-2.5-pro',
    'deepseek-vl2',
    'deepseek-ocr',
    'deepseek-v4-flash-vision-exp',
    'deepseek-flash',
    'deepseek-v4.1-flash',
    'deepseek-v4-pro',
    'glm-4v-plus',
    'glm-4.6v',
    'glm-5v-turbo',
    'glm-5.3-flash',
    'glm-5.4',
    'moonshot-v1-8k-vision-preview',
    'kimi-k2.5',
    'qwen-vl-max',
    'qwen3-vl-plus',
    'qwen3.5-coder',
    'qwen3.7-plus',
    'qwen-turbo',
    'MiniMax-M2.5',
    'devstral-latest',
    'mistral-large-latest',
    'hunyuan-turbos-vision',
    'ernie-4.5-turbo-vl',
    'step-1v-8k',
    'step-3',
    'doubao-1.5-vision-pro-32k',
    'doubao-seed-1.6',
    'pixtral-large-latest',
    'grok-2-vision-1212',
    'grok-4',
    'llama3.2-vision',
    'llama-4-maverick',
    'phi-4-multimodal-instruct',
    'gemma3:12b',
    'nova-pro',
    'my-custom-model'
  ])('does not flag %s', (model) => {
    expect(isKnownTextOnlyModel(model)).toBe(false)
  })
})

describe('formatHosts', () => {
  const personal = (uuid: string, groupName?: string): TreeHostOption => ({
    key: `personal_${uuid}`,
    label: `10.0.0.${uuid}`,
    type: 'personal',
    selectable: true,
    uuid,
    connection: 'person',
    assetType: 'person',
    groupName
  })

  it('lists ungrouped hosts first, then asset groups, then bastion hosts', () => {
    const bastionChild: TreeHostOption = {
      key: 'bastion_b1_c1',
      label: '172.16.0.1',
      type: 'bastion_child',
      selectable: true,
      uuid: 'c1',
      connection: 'jumpserver',
      organizationUuid: 'b1'
    }
    const result = formatHosts({
      personal: [personal('1', 'prod'), personal('2'), personal('3', 'staging'), personal('4', 'prod')],
      jumpservers: [
        {
          key: 'bastion_b1',
          label: '192.168.1.1',
          title: 'bastion',
          type: 'bastion',
          selectable: false,
          uuid: 'b1',
          connection: 'organization',
          children: [bastionChild]
        }
      ]
    })

    expect(result.map((o) => [o.key, o.type, o.childrenCount])).toEqual([
      ['personal_2', 'personal', undefined],
      ['group_prod', 'group', 2],
      ['group_staging', 'group', 1],
      ['bastion_b1', 'bastion', 1]
    ])
    expect(result[0]).toMatchObject({ label: '10.0.0.2', uuid: '2', connect: 'person', assetType: 'person', selectable: true, level: 0 })
    expect(result[1]).toMatchObject({ label: 'prod', selectable: false, level: 0 })
    expect(result[1].children?.map((c) => c.uuid)).toEqual(['1', '4'])
    expect(result[3]).toMatchObject({ title: 'bastion', selectable: false, children: [bastionChild] })
  })

  it('lists custom folders of bastion assets as groups between asset groups and bastion hosts', () => {
    const child: TreeHostOption = {
      key: 'folder_f1_c1',
      label: '10.2.1.24',
      type: 'bastion_child',
      selectable: true,
      uuid: 'c1',
      connection: 'jumpserver',
      organizationUuid: 'b1'
    }
    const folder = (key: string, children?: TreeHostOption[]): TreeHostOption => ({
      key,
      label: key,
      type: 'group',
      selectable: false,
      uuid: key,
      connection: '',
      children
    })
    const result = formatHosts({
      personal: [personal('1', 'prod')],
      jumpservers: [{ key: 'bastion_b1', label: '192.168.1.1', type: 'bastion', selectable: false, uuid: 'b1', connection: 'organization' }],
      folders: [folder('folder_f1', [child]), folder('folder_f2')]
    })

    expect(result.map((o) => [o.key, o.type, o.childrenCount])).toEqual([
      ['group_prod', 'group', 1],
      ['folder_f1', 'group', 1],
      ['folder_f2', 'group', 0],
      ['bastion_b1', 'bastion', 0]
    ])
    expect(result[1]).toMatchObject({ label: 'folder_f1', selectable: false, level: 0, children: [child] })
  })

  it('keeps the favorites of personal hosts and of bastion assets in separate groups, ahead of the other groups', () => {
    const favorite = { ...personal('1', 'prod'), key: 'favorite_personal_1' }
    const bastionFavorite: TreeHostOption = {
      key: 'favorite_c1',
      label: '10.2.1.24',
      type: 'bastion_child',
      selectable: true,
      uuid: 'c1',
      connection: 'jumpserver',
      organizationUuid: 'b1'
    }
    const labels = { favorites: 'Favorites', personal: 'Direct', bastion: 'Bastion' }
    const result = formatHosts({ personal: [personal('1', 'prod'), personal('2')], favorites: [bastionFavorite, favorite] }, labels)

    expect(result.map((o) => [o.key, o.title, o.label, o.childrenCount])).toEqual([
      ['personal_2', undefined, '10.0.0.2', undefined],
      ['favorites_personal', 'Favorites', 'Direct', 1],
      ['favorites_bastion', 'Favorites', 'Bastion', 1],
      ['group_prod', undefined, 'prod', 1]
    ])
    expect(result[1]).toMatchObject({ type: 'group', selectable: false, level: 0, children: [favorite] })
    expect(result[2].children).toEqual([bastionFavorite])
    // A workspace without favorites has no group
    expect(formatHosts({ favorites: [] }, labels)).toEqual([])
    expect(formatHosts({ favorites: [favorite] }, labels).map((o) => o.key)).toEqual(['favorites_personal'])
    expect(formatHosts({ favorites: [bastionFavorite] })[0]).toMatchObject({ key: 'favorites_bastion', title: '', label: '' })
  })

  it('returns an empty list when the backend sends nothing', () => {
    expect(formatHosts({})).toEqual([])
    expect(
      formatHosts({ jumpservers: [{ key: 'b', label: '', type: 'bastion', selectable: false, uuid: 'b', connection: 'organization' }] })[0]
    ).toMatchObject({
      label: '',
      childrenCount: 0
    })
  })
})
