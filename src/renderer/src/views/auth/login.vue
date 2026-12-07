<template>
  <div class="term_login">
    <div class="connetus">
      <a-dropdown overlay-class-name="app-region-no-drag">
        <button
          class="ant-dropdown-link"
          type="button"
          :aria-label="$t('user.language')"
        >
          <GlobalOutlined />
          <span>{{ currentLangName }}</span>
        </button>
        <template #overlay>
          <a-menu @click="configLang">
            <a-menu-item
              v-for="item in config.LANG"
              :key="item.value"
              >{{ item.name }}
            </a-menu-item>
          </a-menu>
        </template>
      </a-dropdown>
      <TitleBar variant="login" />
    </div>
    <div class="term_login_content">
      <img
        :src="brandingConfig.logoUrl"
        class="logo"
        alt=""
      />
      <h1 class="term_login_welcome">
        <span>{{ $t('login.welcome') }}</span>
        <span class="brand-name">{{ brandingConfig.displayName }}</span>
      </h1>
      <div class="term_login_input">
        <template v-if="isDev">
          <!-- Login method switch -->
          <div
            class="login-tabs"
            role="tablist"
          >
            <span
              class="tab-indicator"
              :style="tabIndicatorStyle"
            ></span>
            <button
              v-for="tab in loginTabs"
              :key="tab.key"
              type="button"
              role="tab"
              class="tab-item"
              :class="{ active: activeTab === tab.key }"
              :aria-selected="activeTab === tab.key"
              @click="activeTab = tab.key"
            >
              {{ $t(tab.label) }}
            </button>
          </div>

          <!-- Login form -->
          <form
            ref="loginFormRef"
            class="login-form"
            @submit.prevent="handleLoginSubmit"
          >
            <!-- Account password login -->
            <div
              v-if="activeTab === 'account'"
              class="input-group"
            >
              <div class="input-field">
                <span class="input-icon">
                  <UserOutlined />
                </span>
                <input
                  v-model="accountForm.username"
                  type="text"
                  autocomplete="username"
                  :placeholder="$t('login.pleaseInputUsername')"
                  class="form-input"
                />
              </div>
              <div class="input-field">
                <span class="input-icon">
                  <LockOutlined />
                </span>
                <input
                  v-model="accountForm.password"
                  :type="showPassword ? 'text' : 'password'"
                  autocomplete="current-password"
                  :placeholder="$t('login.pleaseInputPassword')"
                  class="form-input"
                />
                <button
                  class="password-toggle"
                  type="button"
                  :aria-label="showPassword ? $t('login.hidePassword') : $t('login.showPassword')"
                  @click="showPassword = !showPassword"
                >
                  <EyeOutlined v-if="showPassword" />
                  <EyeInvisibleOutlined v-else />
                </button>
              </div>
            </div>

            <!-- Email verification code login -->
            <div
              v-if="activeTab === 'email'"
              class="input-group"
            >
              <div class="input-field">
                <span class="input-icon">
                  <MailOutlined />
                </span>
                <input
                  v-model="emailForm.email"
                  type="email"
                  autocomplete="email"
                  :placeholder="$t('login.pleaseInputEmail')"
                  class="form-input"
                />
              </div>
              <div class="input-field">
                <span class="input-icon">
                  <SafetyOutlined />
                </span>
                <input
                  v-model="emailForm.code"
                  type="text"
                  inputmode="numeric"
                  autocomplete="one-time-code"
                  :placeholder="$t('login.pleaseInputCode')"
                  class="form-input"
                />
                <button
                  class="code-btn"
                  type="button"
                  :disabled="codeSending || countdown > 0"
                  @click="sendCode"
                >
                  {{ countdown > 0 ? formatCountdown(countdown) : $t('login.getCode') }}
                </button>
              </div>
            </div>

            <!-- Mobile verification code login -->
            <div
              v-if="isChineseEdition() && activeTab === 'mobile'"
              class="input-group"
            >
              <div class="input-field">
                <span class="input-icon">
                  <MobileOutlined />
                </span>
                <span class="mobile-prefix">+86</span>
                <input
                  v-model="mobileForm.mobile"
                  type="tel"
                  autocomplete="tel-national"
                  :placeholder="$t('login.pleaseInputMobile')"
                  class="form-input"
                />
              </div>
              <div class="input-field">
                <span class="input-icon">
                  <SafetyOutlined />
                </span>
                <input
                  v-model="mobileForm.code"
                  type="text"
                  inputmode="numeric"
                  autocomplete="one-time-code"
                  :placeholder="$t('login.pleaseInputCode')"
                  class="form-input"
                />
                <button
                  class="code-btn"
                  type="button"
                  :disabled="mobileCodeSending || mobileCountdown > 0"
                  @click="sendMobileCode"
                >
                  {{ mobileCountdown > 0 ? formatCountdown(mobileCountdown) : $t('login.getCode') }}
                </button>
              </div>
            </div>

            <button
              class="login-btn"
              type="submit"
              :disabled="loading"
            >
              <span
                v-if="loading"
                class="loading-spinner"
              ></span>
              {{ loading ? $t('login.loggingIn') : $t('login.login') }}
            </button>
          </form>
        </template>
        <template v-else>
          <!-- The browser has the login page open; wait for its callback -->
          <div
            v-if="externalLoginPending"
            class="external-pending"
          >
            <span class="loading-spinner"></span>
            <div class="pending-title">{{ $t('login.waitingForBrowser') }}</div>
            <div class="pending-hint">{{ $t('login.waitingForBrowserHint') }}</div>
            <div class="pending-actions">
              <button
                class="text-btn reopen-btn"
                type="button"
                :disabled="externalLoginLoading"
                @click="handleExternalLogin"
              >
                {{ $t('login.reopenBrowser') }}
              </button>
              <button
                class="text-btn cancel-btn"
                type="button"
                @click="externalLoginPending = false"
              >
                {{ $t('login.cancelLogin') }}
              </button>
            </div>
          </div>
          <button
            v-else
            class="login-btn external-login-btn"
            type="button"
            :disabled="externalLoginLoading"
            @click="handleExternalLogin"
          >
            <span
              v-if="externalLoginLoading"
              class="loading-spinner"
            ></span>
            {{ $t('login.login') }}
          </button>
        </template>
        <div class="skip-login">
          {{ $t('login.skip') }}
          <button
            class="skip-link"
            type="button"
            @click="skipLogin"
          >
            {{ $t('login.skipLogin') }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { removeToken } from '@/utils/permission'
import { useRouter } from 'vue-router'
import { ref, computed, watch, onMounted, nextTick, onBeforeUnmount, reactive } from 'vue'
import {
  GlobalOutlined,
  MailOutlined,
  SafetyOutlined,
  UserOutlined,
  LockOutlined,
  MobileOutlined,
  EyeOutlined,
  EyeInvisibleOutlined
} from '@ant-design/icons-vue'
import type { MenuProps } from 'ant-design-vue'
import { setUserInfo } from '@/utils/permission'
import { message } from 'ant-design-vue'
import { captureButtonClick, LoginFunnelEvents, LoginMethods, LoginFailureReasons } from '@/utils/telemetry'
import { getSkipLoginUserId } from '@/utils/devUser'
import { shortcutService } from '@/services/shortcutService'
import config from '@renderer/config'
import { sendEmailCode, emailLogin, userLogin, sendMobileCode as sendMobileCodeApi, mobileLogin } from '@/api/user/user'
import { useI18n } from 'vue-i18n'
import { useDeviceStore } from '@/store/useDeviceStore'
import { isChineseEdition } from '@/utils/edition'
import { getDefaultBrandingConfig, loadBrandingConfig } from '@/utils/branding'
import TitleBar from '@views/components/Header/titleBar.vue'

const logger = createRendererLogger('auth.login')
const { t, locale } = useI18n()
const platform = ref<string>('')
const brandingConfig = ref(getDefaultBrandingConfig())
const isDev = ref(false)
const loading = ref(false)
const externalLoginLoading = ref(false)
// True from the moment the browser is opened until its callback arrives or the user cancels.
const externalLoginPending = ref(false)
const showPassword = ref(false)
const loginFormRef = ref<HTMLFormElement | null>(null)
const codeSending = ref(false)
const countdown = ref(0)
const activeTab = ref('account') // default
const deviceStore = useDeviceStore()
const emailForm = reactive({
  email: '',
  code: ''
})
const mobileForm = reactive({
  mobile: '',
  code: ''
})
const accountForm = reactive({
  username: '',
  password: ''
})
const mobileCodeSending = ref(false)
const mobileCountdown = ref(0)
const EXTERNAL_LOGIN_TIMESTAMP_TTL_MS = 5 * 60 * 1000
const CODE_RESEND_SECONDS = 300
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const currentLangName = computed(() => config.LANG.find((item) => item.value === locale.value)?.name)

// The default tab comes first.
const loginTabs = computed(() => [
  { key: 'account', label: 'login.accountLogin' },
  { key: 'email', label: 'login.emailLogin' },
  ...(isChineseEdition() ? [{ key: 'mobile', label: 'login.mobileLogin' }] : [])
])

const tabIndicatorStyle = computed(() => {
  const tabs = loginTabs.value
  const index = Math.max(
    0,
    tabs.findIndex((tab) => tab.key === activeTab.value)
  )
  return {
    width: `calc((100% - 6px) / ${tabs.length})`,
    transform: `translateX(${index * 100}%)`
  }
})

const focusFormInput = async (selector: string) => {
  await nextTick()
  loginFormRef.value?.querySelector<HTMLInputElement>(selector)?.focus()
}

// Put the caret in the first field whenever a form appears.
watch([isDev, activeTab], () => focusFormInput('input'))

const countdownTimers = new Set<ReturnType<typeof setInterval>>()

const startCountdown = (remaining: { value: number }) => {
  remaining.value = CODE_RESEND_SECONDS
  const timer = setInterval(() => {
    remaining.value--
    if (remaining.value <= 0) {
      clearInterval(timer)
      countdownTimers.delete(timer)
    }
  }, 1000)
  countdownTimers.add(timer)
}

const formatCountdown = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

const normalizeExternalLoginTimestamp = (value: unknown): number | null => {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return null
  }

  const rawValue = String(value).trim()
  if (!rawValue) {
    return null
  }

  const parsedValue = Number(rawValue)
  if (!Number.isFinite(parsedValue) || parsedValue <= 0) {
    return null
  }

  return parsedValue > 1_000_000_000_000 ? parsedValue : parsedValue * 1000
}

const validateExternalLoginTimestamp = (value: unknown): boolean => {
  if (value === undefined || value === null || value === '') {
    return true
  }

  const normalizedTimestamp = normalizeExternalLoginTimestamp(value)
  if (!normalizedTimestamp) {
    return false
  }

  return Math.abs(Date.now() - normalizedTimestamp) <= EXTERNAL_LOGIN_TIMESTAMP_TTL_MS
}

const handleLoginSubmit = async () => {
  if (activeTab.value === 'email') {
    await onEmailLogin()
    return
  }

  if (activeTab.value === 'mobile' && isChineseEdition()) {
    await onMobileLogin()
    return
  }

  await onAccountLogin()
}

const checkUrlForAuthCallback = async () => {
  const url = window.location.href
  const urlObj = new URL(url)
  if (urlObj.pathname.includes('auth/callback')) {
    logger.debug('Auth callback detected', { url })
    const userInfo = urlObj.searchParams.get('userInfo')
    const method = urlObj.searchParams.get('method')
    const state = urlObj.searchParams.get('state') || ''
    const timestamp = urlObj.searchParams.get('timestamp') || ''
    const sign = urlObj.searchParams.get('sign') || ''

    if (userInfo) {
      const api = window.api as any
      // Get protocol prefix dynamically based on edition
      const protocolPrefix = await api.getProtocolPrefix()
      const chatermUrl =
        `${protocolPrefix}auth/callback?userInfo=${userInfo}` +
        `&method=${method || ''}` +
        `&state=${state}` +
        `&timestamp=${timestamp}` +
        `&sign=${sign}`
      if (platform.value === 'linux') {
        logger.debug('Linux platform handling auth')
        api.handleProtocolUrl(chatermUrl).catch((error: any) => {
          logger.error('Handle protocol URL failed', { error: error })
        })
      }
    }
  }
}

const configLang: MenuProps['onClick'] = ({ key }) => {
  const lang = String(key)
  locale.value = lang
  localStorage.setItem('lang', lang)
}
const router = useRouter()
const sendCode = async () => {
  if (!emailForm.email) {
    message.error(t('login.pleaseInputEmail'))
    return
  }
  if (!EMAIL_PATTERN.test(emailForm.email)) {
    message.error(t('login.invalidEmail'))
    return
  }
  try {
    codeSending.value = true
    await sendEmailCode({ email: emailForm.email })
    message.success(t('login.codeSent'))
    startCountdown(countdown)
    focusFormInput('input[autocomplete="one-time-code"]')
  } catch (err) {
    message.error(t('login.codeSendFailed'))
  } finally {
    codeSending.value = false
  }
}

const onAccountLogin = async () => {
  if (!accountForm.username || !accountForm.password) {
    message.error(t('login.pleaseInputUsernameAndPassword'))
    return
  }
  try {
    loading.value = true
    const api = window.api as any
    const localPlugins = await api.getPluginsVersion()
    const res = await userLogin({
      username: accountForm.username,
      password: accountForm.password,
      macAddress: deviceStore.getMacAddress,
      localPlugins: localPlugins
    })
    if (res && (res as any).code === 200 && (res as any).data) {
      // Check if device verification is required first
      if ((res as any).data.needDeviceVerification === true) {
        message.error(t('login.deviceVerificationRequired'))
        return
      }
      // Then check if token exists
      if ((res as any).data.token) {
        localStorage.setItem('ctm-token', (res as any).data.token)
        localStorage.setItem('jms-token', (res as any).data.jmsToken)
        setUserInfo((res as any).data)
        const api = window.api as any
        const dbResult = await api.initUserDatabase({ uid: (res as any).data.uid })
        if (!dbResult.success) {
          message.error(t('login.databaseInitFailed'))
          return
        }

        shortcutService.init()
        await nextTick()
        await router.replace({ path: '/', replace: true })
      } else {
        message.error(res && (res as any).Message ? (res as any).Message : t('login.loginFailed'))
      }
    } else {
      message.error(res && (res as any).Message ? (res as any).Message : t('login.loginFailed'))
    }
  } catch (err: any) {
    message.error(err?.response?.data?.message || err?.message || t('login.loginFailed'))
  } finally {
    loading.value = false
  }
}

const onEmailLogin = async () => {
  if (!emailForm.email || !emailForm.code) {
    message.error(t('login.pleaseInputEmailAndCode'))
    return
  }
  try {
    loading.value = true
    const api = window.api as any
    const localPlugins = await api.getPluginsVersion()
    const res = await emailLogin({
      email: emailForm.email,
      code: emailForm.code,
      macAddress: deviceStore.getMacAddress,
      localPlugins: localPlugins
    })
    if (res && (res as any).code === 200 && (res as any).data && (res as any).data.token) {
      localStorage.setItem('ctm-token', (res as any).data.token)
      localStorage.setItem('jms-token', (res as any).data.jmsToken)
      setUserInfo((res as any).data)
      const api = window.api as any
      const dbResult = await api.initUserDatabase({ uid: (res as any).data.uid })
      if (!dbResult.success) {
        message.error(t('login.databaseInitFailed'))
        return
      }

      shortcutService.init()
      await nextTick()
      await router.replace({ path: '/', replace: true })
    } else {
      message.error(res && (res as any).Message ? (res as any).Message : t('login.loginFailed'))
    }
  } catch (err: any) {
    message.error(err?.response?.data?.message || err?.message || t('login.loginFailed'))
  } finally {
    loading.value = false
  }
}

const sendMobileCode = async () => {
  if (!mobileForm.mobile) {
    message.error(t('login.pleaseInputMobile'))
    return
  }
  // 验证手机号格式（中国手机号：1[3-9]xxxxxxxxx）
  const mobileRegex = /^1[3-9]\d{9}$/
  if (!mobileRegex.test(mobileForm.mobile)) {
    message.error(t('login.invalidMobile'))
    return
  }
  try {
    mobileCodeSending.value = true
    await sendMobileCodeApi({ mobile: mobileForm.mobile })
    message.success(t('login.codeSent'))
    startCountdown(mobileCountdown)
    focusFormInput('input[autocomplete="one-time-code"]')
  } catch (err: any) {
    message.error(err?.response?.data?.message || err?.message || t('login.loginFailed'))
  } finally {
    mobileCodeSending.value = false
  }
}

const onMobileLogin = async () => {
  if (!mobileForm.mobile || !mobileForm.code) {
    message.error(t('login.pleaseInputMobileAndCode'))
    return
  }
  try {
    loading.value = true
    const api = window.api as any
    const localPlugins = await api.getPluginsVersion()
    const res = await mobileLogin({
      mobile: mobileForm.mobile,
      code: mobileForm.code,
      macAddress: deviceStore.getMacAddress,
      localPlugins: localPlugins
    })
    if (res && (res as any).code === 200 && (res as any).data) {
      // Check if device verification is required first
      if ((res as any).data.needDeviceVerification === true) {
        message.error(t('login.deviceVerificationRequired'))
        return
      }
      // Then check if token exists
      if ((res as any).data.token) {
        localStorage.setItem('ctm-token', (res as any).data.token)
        localStorage.setItem('jms-token', (res as any).data.jmsToken)
        setUserInfo((res as any).data)
        const api = window.api as any
        const dbResult = await api.initUserDatabase({ uid: (res as any).data.uid })
        if (!dbResult.success) {
          message.error(t('login.databaseInitFailed'))
          return
        }

        shortcutService.init()
        await nextTick()
        await router.replace({ path: '/', replace: true })
      } else {
        message.error(res && (res as any).Message ? (res as any).Message : t('login.loginFailed'))
      }
    } else {
      message.error(res && (res as any).Message ? (res as any).Message : t('login.loginFailed'))
    }
  } catch (err: any) {
    message.error(err?.response?.data?.message || err?.message || t('login.loginFailed'))
  } finally {
    loading.value = false
  }
}

const skipLogin = async () => {
  try {
    await captureButtonClick(LoginFunnelEvents.SKIP_LOGIN, {
      method: LoginMethods.GUEST
    })
    localStorage.removeItem('ctm-token')
    localStorage.removeItem('jms-token')
    localStorage.removeItem('userInfo')
    localStorage.removeItem('login-skipped')
    removeToken()
    localStorage.setItem('login-skipped', 'true')
    localStorage.setItem('ctm-token', 'guest_token')
    const guestUserInfo = {
      uid: getSkipLoginUserId(),
      username: 'guest',
      name: 'Guest',
      email: 'guest@chaterm.ai',
      token: 'guest_token'
    }
    setUserInfo(guestUserInfo)
    const api = window.api as any
    const dbResult = await api.initUserDatabase({ uid: guestUserInfo.uid })
    if (!dbResult.success) {
      logger.error('Guest database init failed', { error: dbResult.error })
      message.error(t('login.initializationFailed'))
      localStorage.removeItem('login-skipped')
      localStorage.removeItem('ctm-token')
      localStorage.removeItem('jms-token')
      localStorage.removeItem('userInfo')
      return
    }
    shortcutService.init()
    await nextTick()
    try {
      await router.replace({ path: '/', replace: true })
    } catch (error) {
      logger.error('Route jump failed', { error: error })
      message.error(t('login.routeNavigationFailed'))
    }
  } catch (error) {
    logger.error('Skip login handle failed', { error: error })
    message.error(t('login.operationFailed'))
    localStorage.removeItem('login-skipped')
    localStorage.removeItem('ctm-token')
    localStorage.removeItem('jms-token')
    localStorage.removeItem('userInfo')
  }
}

const handleExternalLogin = async () => {
  try {
    externalLoginLoading.value = true
    const api = window.api as any
    const result = await api.openExternalLogin()
    if (result?.success === false) {
      throw new Error(result.error || 'Failed to open external login page')
    }
    externalLoginPending.value = true
  } catch (err) {
    logger.error('Start external login failed', { error: err })
    message.error(t('login.externalLoginFailed'))
  } finally {
    externalLoginLoading.value = false
  }
}

onMounted(async () => {
  const api = window.api as any
  brandingConfig.value = await loadBrandingConfig()
  api.mainWindowShow()
  platform.value = await api.getPlatform()
  isDev.value =
    import.meta.env.MODE === 'development.cn' || import.meta.env.MODE === 'development.global' || ((window as any).api?.isE2E?.() ?? false)
  await captureButtonClick(LoginFunnelEvents.ENTER_LOGIN_PAGE)
  if (!isDev.value) {
    const ipcRenderer = (window as any).electron?.ipcRenderer
    ipcRenderer?.on('external-login-success', async (_event, data) => {
      const { userInfo, method, timestamp, sign } = data
      logger.info('Received external-login-success event', {
        method: method,
        uid: userInfo?.uid,
        email: userInfo?.email,
        hasTimestamp: Boolean(timestamp),
        hasSign: Boolean(sign)
      })
      try {
        if (userInfo) {
          if (!validateExternalLoginTimestamp(timestamp)) {
            throw new Error('External login callback expired')
          }

          if ((timestamp && !sign) || (!timestamp && sign)) {
            throw new Error('External login callback signature payload is incomplete')
          }

          localStorage.setItem('ctm-token', userInfo?.token)
          localStorage.setItem('jms-token', userInfo?.jmsToken)
          setUserInfo(userInfo)
          logger.info('Stored external login tokens and user info', {
            method: method,
            uid: userInfo?.uid
          })

          const api = window.api as any
          const dbResult = await api.initUserDatabase({ uid: userInfo.uid })
          if (!dbResult.success) {
            logger.error('Database initialization failed', { error: dbResult.error })
            externalLoginPending.value = false
            message.error(t('login.databaseInitFailed'))
            await captureButtonClick(LoginFunnelEvents.LOGIN_FAILED, {
              method: method,
              failure_reason: LoginFailureReasons.DATABASE_ERROR,
              error_message: dbResult.error
            })
            return false
          }

          shortcutService.init()
          logger.info('External login completed successfully in renderer', {
            method: method,
            uid: userInfo?.uid
          })
          await captureButtonClick(LoginFunnelEvents.LOGIN_SUCCESS, { method: method })
          router.push('/')
          return true
        }
        logger.warn('Received external-login-success event without userInfo', {
          method: method
        })
        return false
      } catch (error) {
        logger.error('Login handle failed', {
          error: error,
          method: method,
          uid: userInfo?.uid,
          hasTimestamp: Boolean(timestamp),
          hasSign: Boolean(sign)
        })
        externalLoginPending.value = false
        message.error(t('login.loginProcessFailed'))
        await captureButtonClick(LoginFunnelEvents.LOGIN_FAILED, {
          method: method,
          failure_reason: LoginFailureReasons.UNKNOWN_ERROR,
          error_message: (error as any)?.message || 'Unknown error'
        })
        return false
      }
    })

    if (platform.value === 'linux') {
      checkUrlForAuthCallback()
      window.addEventListener('popstate', checkUrlForAuthCallback)
      window.addEventListener('focus', checkUrlForAuthCallback)
    }
  }
})

onBeforeUnmount(() => {
  countdownTimers.forEach((timer) => clearInterval(timer))
  if (!isDev.value) {
    const ipcRenderer = (window as any).electron?.ipcRenderer
    ipcRenderer?.removeAllListeners('external-login-success')
    if (platform.value === 'linux') {
      window.removeEventListener('popstate', checkUrlForAuthCallback)
      window.removeEventListener('focus', checkUrlForAuthCallback)
    }
  }
})
</script>

<style lang="less" scoped>
.term_login {
  // The login page always sits on the dark background image, whatever theme is
  // active, so its text and surface colors are fixed here instead of following
  // the theme. Only the accent comes from the theme.
  --login-text: rgba(255, 255, 255, 0.92);
  --login-text-secondary: rgba(255, 255, 255, 0.64);
  --login-text-tertiary: rgba(255, 255, 255, 0.4);
  --login-border: rgba(255, 255, 255, 0.1);
  --login-field-bg: rgba(255, 255, 255, 0.06);
  --login-field-hover-bg: rgba(255, 255, 255, 0.1);
  --login-accent-ring: color-mix(in srgb, var(--primary-color) 28%, transparent);

  position: relative;
  width: 100%;
  height: 100%;
  // Average color of the image, shown until the image has decoded.
  background: #040822 url(@/assets/img/loginBg.webp) no-repeat center / cover;
  display: flex;
  align-items: center;
  justify-content: center;
  -webkit-app-region: drag;

  .term_login_content {
    width: 400px;
    padding: 40px 40px 28px;
    display: flex;
    flex-direction: column;
    align-items: center;
    background: rgba(12, 16, 32, 0.55);
    border: 1px solid var(--login-border);
    border-radius: var(--radius-xl);
    box-shadow: 0 24px 64px rgba(0, 0, 0, 0.45);
    backdrop-filter: blur(24px) saturate(140%);
    animation: login-enter 0.4s var(--motion-ease) both;
    -webkit-app-region: no-drag;
  }

  // The card's children follow the card in, one after another.
  .logo,
  .term_login_welcome,
  .term_login_input {
    animation: login-enter 0.4s var(--motion-ease) both;
  }

  .logo {
    width: 72px;
    height: 72px;
    animation-delay: 0.08s;
  }

  .term_login_welcome {
    margin: 20px 0 0;
    font-size: 24px;
    font-weight: 600;
    line-height: 32px;
    white-space: nowrap;
    color: var(--login-text-secondary);
    animation-delay: 0.14s;

    .brand-name {
      margin-left: 8px;
      color: var(--login-text);
    }
  }

  .term_login_input {
    margin-top: 28px;
    width: 100%;
    animation-delay: 0.2s;
  }

  .connetus {
    position: absolute;
    display: flex;
    top: 5px;
    right: 0px;
    height: 20px;
    -webkit-app-region: no-drag;

    .ant-dropdown-link {
      display: flex;
      align-items: center;
      gap: 6px;
      height: 100%;
      padding: 0 10px;
      background: transparent;
      border: none;
      border-radius: var(--radius-sm);
      color: var(--login-text-secondary);
      font-size: var(--font-size-sm);
      cursor: pointer;
      transition: color var(--motion-duration-fast) var(--motion-ease);

      &:hover {
        color: var(--login-text);
      }

      .anticon {
        font-size: var(--font-size-lg);
      }
    }
  }

  // Segmented control; the indicator slides under the active tab.
  .login-tabs {
    position: relative;
    display: flex;
    margin-bottom: 16px;
    padding: 3px;
    background: var(--login-field-bg);
    border-radius: var(--radius-lg);
  }

  .tab-indicator {
    position: absolute;
    top: 3px;
    bottom: 3px;
    left: 3px;
    background: rgba(255, 255, 255, 0.14);
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-sm);
    transition: transform var(--motion-duration-base) var(--motion-ease);
  }

  .tab-item {
    position: relative;
    flex: 1;
    min-width: 0;
    height: 30px;
    padding: 0 8px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    background: transparent;
    border: none;
    border-radius: var(--radius-md);
    color: var(--login-text-secondary);
    font-size: var(--font-size-sm);
    cursor: pointer;
    transition: color var(--motion-duration-fast) var(--motion-ease);

    &:hover,
    &.active {
      color: var(--login-text);
    }

    &.active {
      font-weight: 500;
    }
  }

  .input-group {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .input-field {
    display: flex;
    align-items: center;
    height: 40px;
    padding: 0 4px 0 12px;
    background: var(--login-field-bg);
    border: 1px solid var(--login-border);
    border-radius: var(--radius-md);
    transition:
      background-color var(--motion-duration-fast) var(--motion-ease),
      border-color var(--motion-duration-fast) var(--motion-ease),
      box-shadow var(--motion-duration-fast) var(--motion-ease);

    &:hover {
      background: var(--login-field-hover-bg);
    }

    &:focus-within {
      border-color: var(--primary-color);
      box-shadow: 0 0 0 3px var(--login-accent-ring);
    }
  }

  .input-icon {
    display: flex;
    align-items: center;
    flex-shrink: 0;
    margin-right: 10px;
    color: var(--login-text-tertiary);
    font-size: var(--font-size-lg);
    transition: color var(--motion-duration-fast) var(--motion-ease);
  }

  .input-field:focus-within .input-icon {
    color: var(--login-text);
  }

  .mobile-prefix {
    flex-shrink: 0;
    margin-right: 10px;
    color: var(--login-text-secondary);
    font-size: var(--font-size-md);
    user-select: none;
  }

  .form-input {
    flex: 1;
    min-width: 0;
    height: 100%;
    padding: 0;
    background: transparent;
    border: none;
    outline: none;
    color: var(--login-text);
    font-size: var(--font-size-md);

    &::placeholder {
      color: var(--login-text-tertiary);
    }
  }

  .code-btn,
  .password-toggle,
  .text-btn {
    flex-shrink: 0;
    height: 30px;
    padding: 0 10px;
    background: transparent;
    border: none;
    border-radius: var(--radius-sm);
    color: var(--login-text-secondary);
    font-size: var(--font-size-sm);
    white-space: nowrap;
    cursor: pointer;
    transition:
      color var(--motion-duration-fast) var(--motion-ease),
      background-color var(--motion-duration-fast) var(--motion-ease);

    &:hover:not(:disabled) {
      color: var(--login-text);
      background: var(--login-field-hover-bg);
    }

    &:disabled {
      color: var(--login-text-tertiary);
      cursor: not-allowed;
    }
  }

  .code-btn {
    color: var(--login-text);
    // Keeps the button from changing width as the countdown ticks.
    font-variant-numeric: tabular-nums;
  }

  .password-toggle {
    display: flex;
    align-items: center;
    font-size: var(--font-size-lg);
  }

  .login-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 40px;
    background: var(--primary-color);
    border: none;
    border-radius: var(--radius-md);
    color: #ffffff;
    font-size: var(--font-size-md);
    font-weight: 500;
    cursor: pointer;
    transition:
      background-color var(--motion-duration-fast) var(--motion-ease),
      transform var(--motion-duration-fast) var(--motion-ease);

    &:hover:not(:disabled) {
      background: var(--primary-color-hover);
    }

    &:active:not(:disabled) {
      background: var(--primary-color-active);
      transform: scale(0.98);
    }

    &:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }
  }

  .login-form .login-btn {
    margin-top: 20px;
  }

  .loading-spinner {
    display: inline-block;
    width: 16px;
    height: 16px;
    margin-right: 8px;
    border: 2px solid rgba(255, 255, 255, 0.3);
    border-top-color: #ffffff;
    border-radius: 50%;
    animation: login-spin 0.8s linear infinite;
  }

  .external-pending {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    animation: login-enter var(--motion-duration-slow) var(--motion-ease) both;

    .loading-spinner {
      width: 24px;
      height: 24px;
      margin-right: 0;
    }
  }

  .pending-title {
    margin-top: 16px;
    color: var(--login-text);
    font-size: var(--font-size-md);
    font-weight: 500;
  }

  .pending-hint {
    margin-top: 4px;
    color: var(--login-text-secondary);
    font-size: var(--font-size-sm);
    line-height: 20px;
  }

  .pending-actions {
    display: flex;
    gap: 8px;
    margin-top: 12px;
  }

  .skip-login {
    margin-top: 20px;
    text-align: center;
    color: var(--login-text-tertiary);
    font-size: var(--font-size-sm);
  }

  .skip-link {
    padding: 2px 4px;
    background: transparent;
    border: none;
    border-radius: var(--radius-sm);
    color: var(--login-text-secondary);
    font-size: inherit;
    cursor: pointer;
    transition: color var(--motion-duration-fast) var(--motion-ease);

    &:hover {
      color: var(--login-text);
      text-decoration: underline;
    }
  }
}

@keyframes login-enter {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
}

@keyframes login-spin {
  to {
    transform: rotate(360deg);
  }
}

// The global reduced-motion rule shortens animations but keeps their delays.
@media (prefers-reduced-motion: reduce) {
  .term_login * {
    animation-delay: 0s !important;
  }
}
</style>
