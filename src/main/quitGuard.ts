import { dialog } from 'electron'

export interface QuitGuardOptions {
  getActiveSessionCount: () => number
  locale: string
}

const isChineseLocale = (locale: string): boolean => locale.toLowerCase().startsWith('zh')

/**
 * Windows quits immediately. Other platforms ask before disconnecting active sessions.
 * Returns true when the quit may proceed.
 */
export function confirmQuitWithActiveSessions(options: QuitGuardOptions): boolean {
  if (process.platform === 'win32') {
    return true
  }

  const sessionCount = options.getActiveSessionCount()
  if (sessionCount === 0) {
    return true
  }

  const isChinese = isChineseLocale(options.locale)
  const choice = dialog.showMessageBoxSync({
    type: 'question',
    buttons: isChinese ? ['退出', '取消'] : ['Quit', 'Cancel'],
    defaultId: 1,
    cancelId: 1,
    message: isChinese ? '确定要退出 Chaterm 吗？' : 'Quit Chaterm?',
    detail: isChinese ? `有 ${sessionCount} 个已连接的会话，退出后会全部断开。` : `${sessionCount} connected session(s) will be closed.`
  })
  return choice === 0
}
