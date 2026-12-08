import { defineStore } from 'pinia'
import { getDefaultLanguage } from '@utils/edition'

export const userConfigStore = defineStore('userConfig', {
  state: () => {
    return {
      userConfig: {
        // The saved config reaches this store only after the layout has loaded it,
        // and the main process asks for the language before that (asset tree group
        // titles). Start from the language vue-i18n starts from, not a fixed one.
        language: localStorage.getItem('lang') || getDefaultLanguage(),
        aliasStatus: 1,
        uid: 0,
        autoCompleteStatus: 1,
        commonVimStatus: 2,
        quickVimStatus: 1,
        cursorStyle: 'bar',
        localEchoEnabled: false,
        fontSize: 12,
        highlightStatus: 1,
        scrollBack: 1000,
        watermark: 'open',
        secretRedaction: 'disabled',
        dataSync: 'disabled',
        feature: 0.0,
        terminalType: 'xterm',
        theme: 'dark',
        background: {
          image: '',
          opacity: 0.15,
          brightness: 0.45,
          blur: 0,
          mode: 'none'
        }
      }
    }
  },
  getters: {
    getUserConfig: (
      state
    ): {
      language: string
      aliasStatus: number
      uid: number
      autoCompleteStatus: number
      commonVimStatus: number
      quickVimStatus: number
      cursorStyle: string
      localEchoEnabled: boolean
      fontSize: number
      highlightStatus: number
      scrollBack: number
      watermark: string
      secretRedaction: string
      dataSync: string
      feature: number
      terminalType: string
      theme: string
      background: {
        image: string
        opacity: number
        brightness: number
        blur: number
        mode: string
      }
    } => {
      return (
        state?.userConfig || {
          language: 'zh-CN',
          aliasStatus: 2,
          uid: 0,
          autoCompleteStatus: 2,
          commonVimStatus: 2,
          quickVimStatus: 2,
          cursorStyle: 'bar',
          localEchoEnabled: false,
          fontSize: 12,
          highlightStatus: 2,
          scrollBack: 1000,
          watermark: 'open',
          secretRedaction: 'disabled',
          dataSync: 'disabled',
          feature: 0.0,
          terminalType: 'xterm',
          theme: 'dark',
          background: {
            image: '',
            opacity: 0.15,
            brightness: 0.45,
            blur: 0,
            mode: 'none'
          }
        }
      )
    }
  },
  actions: {
    setUserConfig(data) {
      this.userConfig = data
    },
    updateLanguage(language: string) {
      this.userConfig.language = language
    },
    updateSecretRedaction(secretRedaction: string) {
      this.userConfig.secretRedaction = secretRedaction
    },
    updateDataSync(dataSync: string) {
      this.userConfig.dataSync = dataSync
    },
    updateBackgroundImage(path: string) {
      this.userConfig.background.image = path
    },
    updateBackgroundOpacity(opacity: number) {
      this.userConfig.background.opacity = opacity
    },
    updateBackgroundBrightness(brightness: number) {
      this.userConfig.background.brightness = brightness
    },
    updateBackgroundBlur(blur: number) {
      this.userConfig.background.blur = blur
    },
    updateBackgroundMode(mode: string) {
      this.userConfig.background.mode = mode
    },
    updateTheme(theme: string) {
      this.userConfig.theme = theme
    }
  }
})
