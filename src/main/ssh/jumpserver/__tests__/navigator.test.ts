import { describe, it, expect } from 'vitest'
import { hasNoAssetsPrompt, hasPasswordError } from '../navigator'

describe('hasNoAssetsPrompt', () => {
  it('detects english message', () => {
    expect(hasNoAssetsPrompt('No Assets')).toBe(true)
    expect(hasNoAssetsPrompt('no assets found')).toBe(true)
  })

  it('detects chinese message', () => {
    expect(hasNoAssetsPrompt('没有资产')).toBe(true)
  })

  it('detects japanese message', () => {
    expect(hasNoAssetsPrompt('資産なし')).toBe(true)
  })

  it('detects korean message', () => {
    expect(hasNoAssetsPrompt('자산이 없습니다')).toBe(true)
  })

  it('returns false for unrelated text', () => {
    expect(hasNoAssetsPrompt('Assets list loaded')).toBe(false)
  })

  it('detects an empty JumpServer v5 search result in any language', () => {
    expect(hasNoAssetsPrompt('10.9.9.9\r\n未找到符合当前条件的资产\r\n[b] 返回帮助页\r\nAsset> ')).toBe(true)
  })

  it('returns false for a JumpServer v5 search result that lists assets', () => {
    const list = ['  序号 | 名称   | 地址', '-------+--------+-----------', '  1    | host-5 | 172.16.0.5', 'Asset> '].join('\r\n')

    expect(hasNoAssetsPrompt(list)).toBe(false)
  })
})

describe('hasPasswordError', () => {
  it('detects the return to the asset list of JumpServer v4', () => {
    expect(hasPasswordError('[Host]> ')).toBe(true)
  })

  it('detects the return to the account choice of JumpServer v5', () => {
    expect(hasPasswordError('Connection failed\r\nAccount> ')).toBe(true)
  })

  it('returns false while the login is still in progress', () => {
    expect(hasPasswordError('Connecting to root@172.16.0.5')).toBe(false)
  })
})
