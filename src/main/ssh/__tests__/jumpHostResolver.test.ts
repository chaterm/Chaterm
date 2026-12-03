import { beforeEach, describe, expect, it, vi } from 'vitest'

const { connectAssetInfo, createJumpHostTunnel } = vi.hoisted(() => ({
  connectAssetInfo: vi.fn(),
  createJumpHostTunnel: vi.fn()
}))

vi.mock('../../storage/database', () => ({ connectAssetInfo }))

vi.mock('../jumpHost', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../jumpHost')>()
  return { ...actual, createJumpHostTunnel }
})

import { buildJumpHostAuth } from '../jumpHost'
import { createJumpHostTunnelByUuid } from '../jumpHostResolver'

describe('buildJumpHostAuth', () => {
  it('uses the password for password based jump hosts', () => {
    const auth = buildJumpHostAuth({
      asset_ip: '10.0.0.2',
      port: 2222,
      username: 'jump',
      asset_type: 'person',
      auth_type: 'password',
      password: 'secret',
      privateKey: 'unused-key'
    })

    expect(auth).toEqual({
      host: '10.0.0.2',
      port: 2222,
      username: 'jump',
      asset_type: 'person',
      password: 'secret',
      privateKey: undefined,
      passphrase: undefined
    })
  })

  it('uses the private key for key based jump hosts and falls back to host and default port', () => {
    const auth = buildJumpHostAuth({
      host: '10.0.0.3',
      username: 'jump',
      auth_type: 'keyBased',
      password: 'unused-password',
      privateKey: 'key-content',
      passphrase: 'key-pass'
    })

    expect(auth).toMatchObject({
      host: '10.0.0.3',
      port: 22,
      password: undefined,
      privateKey: 'key-content',
      passphrase: 'key-pass'
    })
  })
})

describe('createJumpHostTunnelByUuid', () => {
  beforeEach(() => {
    connectAssetInfo.mockReset()
    createJumpHostTunnel.mockReset()
  })

  it('opens a tunnel through the resolved jump host asset', async () => {
    const tunnel = { sock: {}, jumpClient: {} }
    connectAssetInfo.mockResolvedValue({ asset_ip: '10.0.0.2', port: 22, username: 'jump', auth_type: 'password', password: 'secret' })
    createJumpHostTunnel.mockResolvedValue(tunnel)

    await expect(createJumpHostTunnelByUuid('jump-uuid', '192.168.1.10', 2222)).resolves.toBe(tunnel)

    expect(connectAssetInfo).toHaveBeenCalledWith('jump-uuid')
    expect(createJumpHostTunnel).toHaveBeenCalledWith(
      expect.objectContaining({ host: '10.0.0.2', username: 'jump', password: 'secret' }),
      '192.168.1.10',
      2222
    )
  })

  it('rejects when the jump host asset no longer exists', async () => {
    connectAssetInfo.mockResolvedValue(null)

    await expect(createJumpHostTunnelByUuid('missing', '192.168.1.10', 22)).rejects.toThrow('Jump host asset not found')
    expect(createJumpHostTunnel).not.toHaveBeenCalled()
  })
})
