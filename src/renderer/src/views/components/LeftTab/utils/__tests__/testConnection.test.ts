import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CONNECTION_TEST_TIMEOUT_MS, testAssetConnection } from '../testConnection'
import type { AssetFormData } from '../types'

const mocks = vi.hoisted(() => ({
  connect: vi.fn(),
  disconnect: vi.fn(),
  getKeyChainInfo: vi.fn(),
  getConfig: vi.fn()
}))

vi.mock('@/services/userConfigStoreService', () => ({
  userConfigStore: { getConfig: mocks.getConfig }
}))

const form: AssetFormData = {
  username: ' root ',
  password: 'secret',
  ip: ' 10.0.0.1 ',
  label: '',
  group_name: 'Hosts',
  auth_type: 'password',
  port: 22,
  asset_type: 'person',
  needProxy: false,
  proxyName: ''
}

describe('testAssetConnection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.connect.mockResolvedValue({ status: 'connected' })
    mocks.disconnect.mockResolvedValue({ status: 'success' })
    vi.stubGlobal('api', { connect: mocks.connect, disconnect: mocks.disconnect, getKeyChainInfo: mocks.getKeyChainInfo })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('connects with the form values as a throwaway session and closes it', async () => {
    expect(await testAssetConnection(form)).toEqual({ ok: true })

    const info = mocks.connect.mock.calls[0][0]
    expect(info).toMatchObject({
      host: '10.0.0.1',
      port: 22,
      username: 'root',
      password: 'secret',
      source: 'connection-test',
      disablePoolReuse: true,
      disablePostConnectProbe: true
    })
    expect(info.needProxy).toBeUndefined()
    expect(info.connIdentToken).toBeUndefined()
    expect(mocks.disconnect).toHaveBeenCalledWith({ id: info.id })
  })

  it('loads the private key, proxy and jump host the form refers to', async () => {
    mocks.getKeyChainInfo.mockResolvedValue({ private_key: 'KEY', passphrase: 'phrase' })
    mocks.getConfig.mockResolvedValue({ sshProxyConfigs: [{ name: 'office', host: 'proxy.local', port: 1080 }] })

    await testAssetConnection({ ...form, auth_type: 'keyBased', keyChain: 4, needProxy: true, proxyName: 'office', jumpHostUuid: 'jump-1' })

    expect(mocks.getKeyChainInfo).toHaveBeenCalledWith({ id: 4 })
    expect(mocks.connect.mock.calls[0][0]).toMatchObject({
      password: '',
      privateKey: 'KEY',
      passphrase: 'phrase',
      jumpHostUuid: 'jump-1',
      needProxy: true,
      proxyConfig: { name: 'office', host: 'proxy.local', port: 1080 }
    })
  })

  it('tests a switch with its own algorithms and a bastion as a plain SSH login', async () => {
    await testAssetConnection({ ...form, asset_type: 'person-switch-huawei' })
    expect(mocks.connect.mock.calls[0][0]).toMatchObject({ sshType: 'ssh', asset_type: 'person-switch-huawei' })

    localStorage.setItem('jms-token', 'token-1')
    await testAssetConnection({ ...form, asset_type: 'organization' })
    expect(mocks.connect.mock.calls[1][0]).toMatchObject({ sshType: 'ssh', asset_type: 'organization', connIdentToken: 'token-1' })

    localStorage.removeItem('jms-token')
    await testAssetConnection({ ...form, asset_type: 'organization-qizhi' })
    expect(mocks.connect.mock.calls[2][0]).toMatchObject({ sshType: 'ssh', connIdentToken: '' })
  })

  it('tolerates a missing key or proxy and lets the connection report it', async () => {
    mocks.getKeyChainInfo.mockResolvedValue(null)
    mocks.getConfig.mockResolvedValue({ sshProxyConfigs: [] })
    mocks.connect.mockResolvedValue({ status: 'error' })

    expect(await testAssetConnection({ ...form, auth_type: 'keyBased', keyChain: 4, needProxy: true, proxyName: 'gone' })).toEqual({
      ok: false,
      error: ''
    })
    expect(mocks.connect.mock.calls[0][0]).toMatchObject({ privateKey: '', passphrase: '', proxyConfig: undefined })
  })

  it('reports why the connection failed', async () => {
    mocks.connect.mockResolvedValue({ status: 'error', message: 'Permission denied' })
    expect(await testAssetConnection(form)).toEqual({ ok: false, error: 'Permission denied' })

    mocks.connect.mockRejectedValue(new Error("Error invoking remote method 'ssh:connect': Error: All configured authentication methods failed"))
    mocks.disconnect.mockRejectedValue(new Error('no connection'))
    expect(await testAssetConnection(form)).toEqual({ ok: false, error: 'All configured authentication methods failed' })

    mocks.connect.mockRejectedValue('refused')
    expect(await testAssetConnection(form)).toEqual({ ok: false, error: 'refused' })
  })

  it('gives up after the timeout and still closes a connection that succeeds later', async () => {
    vi.useFakeTimers()
    let finish: (value: unknown) => void = () => {}
    mocks.connect.mockReturnValue(new Promise((resolve) => (finish = resolve)))

    const pending = testAssetConnection(form)
    await vi.advanceTimersByTimeAsync(CONNECTION_TEST_TIMEOUT_MS)
    expect(await pending).toEqual({ ok: false, timedOut: true })
    expect(mocks.disconnect).not.toHaveBeenCalled()

    finish({ status: 'connected' })
    await vi.advanceTimersByTimeAsync(0)
    expect(mocks.disconnect).toHaveBeenCalledOnce()
  })

  it('ignores a timed-out attempt that fails later', async () => {
    vi.useFakeTimers()
    let fail: (reason: unknown) => void = () => {}
    mocks.connect.mockReturnValue(new Promise((_resolve, reject) => (fail = reject)))

    const pending = testAssetConnection(form)
    await vi.advanceTimersByTimeAsync(CONNECTION_TEST_TIMEOUT_MS)
    expect(await pending).toEqual({ ok: false, timedOut: true })

    fail(new Error('late failure'))
    await vi.advanceTimersByTimeAsync(0)
    expect(mocks.disconnect).not.toHaveBeenCalled()
  })
})
