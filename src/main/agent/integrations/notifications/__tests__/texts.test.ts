import { describe, expect, it } from 'vitest'

import { NOTIFICATION_LOCALES, getNotificationTexts, resolveNotificationLocale } from '../texts'

describe('notification texts', () => {
  it('has every text in every language, with the task name in the scheduled task titles', () => {
    const keys = Object.keys(getNotificationTexts('en-US')).sort()

    expect(NOTIFICATION_LOCALES).toHaveLength(11)
    for (const locale of NOTIFICATION_LOCALES) {
      const texts = getNotificationTexts(locale)
      expect(Object.keys(texts).sort()).toEqual(keys)
      expect(Object.values(texts).every((text) => text.trim().length > 0)).toBe(true)
      for (const title of [texts.scheduledTaskSucceeded, texts.scheduledTaskFailed, texts.scheduledTaskTimedOut]) {
        expect(title).toContain('{{name}}')
      }
    }
    expect(getNotificationTexts('zh-TW').scheduledTaskSucceeded).toBe('排程任務執行成功：{{name}}')
    expect(getNotificationTexts('de-DE').taskCompleted).toBe('Aufgabe abgeschlossen')
  })

  it('uses the language of the settings, and the language of the system for "system" or no setting', () => {
    expect(resolveNotificationLocale('ko-KR', 'en-US')).toBe('ko-KR')
    expect(resolveNotificationLocale('system', 'de')).toBe('de-DE')
    expect(resolveNotificationLocale(undefined, 'pt-BR')).toBe('pt-PT')
    expect(resolveNotificationLocale('', 'ru-RU')).toBe('ru-RU')
  })

  it('tells Traditional from Simplified Chinese and falls back to English', () => {
    expect(resolveNotificationLocale('system', 'zh-HK')).toBe('zh-TW')
    expect(resolveNotificationLocale('system', 'zh-Hant')).toBe('zh-TW')
    expect(resolveNotificationLocale('system', 'zh')).toBe('zh-CN')
    expect(resolveNotificationLocale('system', 'zh-SG')).toBe('zh-CN')
    expect(resolveNotificationLocale('system', 'es-ES')).toBe('en-US')
    expect(resolveNotificationLocale('tr', 'zh-CN')).toBe('en-US')
  })
})
