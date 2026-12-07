import { userConfigStore } from '@/services/userConfigStoreService'
import { isOrganizationAsset, type AssetFormData } from './types'

// The main process skips usage statistics for connections from this source.
export const CONNECTION_TEST_SOURCE = 'connection-test'
export const CONNECTION_TEST_TIMEOUT_MS = 30000

export interface ConnectionTestResult {
  ok: boolean
  timedOut?: boolean
  error?: string
}

const cleanError = (error: unknown): string => {
  const message = error instanceof Error ? error.message : String(error)
  return message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

// Opens a real SSH connection with the values in the form, without saving the host, and closes it again.
// A switch gets its legacy algorithms from asset_type. A bastion is tested as a plain SSH login to the bastion
// itself: its own connection flow needs a target asset behind it, which an unsaved bastion does not have yet.
export const testAssetConnection = async (form: AssetFormData): Promise<ConnectionTestResult> => {
  const api = window.api as any
  const id = `${CONNECTION_TEST_SOURCE}-${Date.now()}`
  const disconnect = () => api.disconnect({ id }).catch(() => undefined)
  let timer: ReturnType<typeof setTimeout> | undefined

  try {
    const connectionInfo: Record<string, unknown> = {
      id,
      host: form.ip.trim(),
      port: Number(form.port),
      username: form.username.trim(),
      password: form.auth_type === 'keyBased' ? '' : form.password,
      sshType: 'ssh',
      asset_type: form.asset_type,
      source: CONNECTION_TEST_SOURCE,
      disablePoolReuse: true,
      disablePostConnectProbe: true
    }

    if (form.auth_type === 'keyBased') {
      const key = await api.getKeyChainInfo({ id: form.keyChain })
      connectionInfo.privateKey = key?.private_key || ''
      connectionInfo.passphrase = key?.passphrase || ''
    }
    if (isOrganizationAsset(form.asset_type)) {
      connectionInfo.connIdentToken = localStorage.getItem('jms-token') || ''
    }
    if (form.jumpHostUuid) {
      connectionInfo.jumpHostUuid = form.jumpHostUuid
    }
    if (form.needProxy) {
      const config = await userConfigStore.getConfig()
      const proxyConfig = config?.sshProxyConfigs?.find((item) => item.name === form.proxyName)
      connectionInfo.needProxy = true
      connectionInfo.proxyConfig = proxyConfig ? { ...proxyConfig } : undefined
    }

    const attempt: Promise<{ status?: string; message?: string }> = api.connect(connectionInfo)
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), CONNECTION_TEST_TIMEOUT_MS)
    })
    const result = await Promise.race([attempt, timeout])

    if (!result) {
      // The attempt may still succeed later; close it then so it does not linger.
      attempt.then(disconnect, () => undefined)
      return { ok: false, timedOut: true }
    }
    await disconnect()
    return result.status === 'connected' ? { ok: true } : { ok: false, error: result.message || '' }
  } catch (error) {
    await disconnect()
    return { ok: false, error: cleanError(error) }
  } finally {
    clearTimeout(timer)
  }
}
