//  Copyright (c) 2025-present, chaterm.ai  All rights reserved.
//  This source code is licensed under the GPL-3.0

// Texts of the notifications the main process writes, in every language the client offers.

export const NOTIFICATION_LOCALES = ['zh-CN', 'zh-TW', 'en-US', 'de-DE', 'fr-FR', 'it-IT', 'pt-PT', 'ru-RU', 'ja-JP', 'ko-KR', 'ar-AR'] as const
export type NotificationLocale = (typeof NOTIFICATION_LOCALES)[number]

export interface NotificationTexts {
  // Titles of a finished scheduled task run; {{name}} is the name of the task.
  scheduledTaskSucceeded: string
  scheduledTaskFailed: string
  scheduledTaskTimedOut: string
  // Body of a desktop notification about a run that left no error text.
  scheduledTaskDetails: string
  // Titles of the notifications about interactive AI tasks.
  taskCompleted: string
  approvalRequired: string
  error: string
  commandRunning: string
  question: string
  condense: string
  githubIssue: string
  // Bodies of the error and the long-running command notifications.
  errorDetails: string
  commandRunningDetails: string
  testTitle: string
  testMessage: string
  // Appended to a message the model shortened to fit the size limit of a robot.
  condensedNote: string
}

const TEXTS: Record<NotificationLocale, NotificationTexts> = {
  'zh-CN': {
    scheduledTaskSucceeded: '定时任务执行成功：{{name}}',
    scheduledTaskFailed: '定时任务执行失败：{{name}}',
    scheduledTaskTimedOut: '定时任务执行超时：{{name}}',
    scheduledTaskDetails: '详情请查看定时任务页面。',
    taskCompleted: '任务完成',
    approvalRequired: '需要审批',
    error: '错误',
    commandRunning: '命令仍在运行',
    question: 'Chaterm 有一个问题',
    condense: 'Chaterm 想要压缩对话',
    githubIssue: 'Chaterm 想要创建 GitHub Issue',
    errorDetails: 'Chaterm 遇到了问题。是否继续执行任务？',
    commandRunningDetails: '一条自动批准的命令已运行 30 秒，可能需要你关注。',
    testTitle: '测试通知',
    testMessage: '此通知渠道已可以接收通知。',
    condensedNote: '（内容超出消息长度限制，已由 AI 精简。完整结果请在 Chaterm 中查看。）'
  },
  'zh-TW': {
    scheduledTaskSucceeded: '排程任務執行成功：{{name}}',
    scheduledTaskFailed: '排程任務執行失敗：{{name}}',
    scheduledTaskTimedOut: '排程任務執行逾時：{{name}}',
    scheduledTaskDetails: '詳情請查看排程任務頁面。',
    taskCompleted: '任務完成',
    approvalRequired: '需要審批',
    error: '錯誤',
    commandRunning: '指令仍在執行',
    question: 'Chaterm 有一個問題',
    condense: 'Chaterm 想要壓縮對話',
    githubIssue: 'Chaterm 想要建立 GitHub Issue',
    errorDetails: 'Chaterm 遇到了問題。是否繼續執行任務？',
    commandRunningDetails: '一條自動核准的指令已執行 30 秒，可能需要你留意。',
    testTitle: '測試通知',
    testMessage: '此通知管道已可以接收通知。',
    condensedNote: '（內容超出訊息長度限制，已由 AI 精簡。完整結果請在 Chaterm 中查看。）'
  },
  'en-US': {
    scheduledTaskSucceeded: 'Scheduled task succeeded: {{name}}',
    scheduledTaskFailed: 'Scheduled task failed: {{name}}',
    scheduledTaskTimedOut: 'Scheduled task timed out: {{name}}',
    scheduledTaskDetails: 'See the scheduled task page for details.',
    taskCompleted: 'Task Completed',
    approvalRequired: 'Approval Required',
    error: 'Error',
    commandRunning: 'Command is still running',
    question: 'Chaterm has a question...',
    condense: 'Chaterm wants to condense the conversation...',
    githubIssue: 'Chaterm wants to create a github issue...',
    errorDetails: 'Chaterm is having trouble. Would you like to continue the task?',
    commandRunningDetails: 'An auto-approved command has been running for 30s, and may need your attention.',
    testTitle: 'Test notification',
    testMessage: 'This channel is ready to receive notifications.',
    condensedNote: '(Shortened by AI to fit the message limit. The full result is in Chaterm.)'
  },
  'de-DE': {
    scheduledTaskSucceeded: 'Geplante Aufgabe erfolgreich: {{name}}',
    scheduledTaskFailed: 'Geplante Aufgabe fehlgeschlagen: {{name}}',
    scheduledTaskTimedOut: 'Zeitüberschreitung bei geplanter Aufgabe: {{name}}',
    scheduledTaskDetails: 'Details finden Sie auf der Seite der geplanten Aufgaben.',
    taskCompleted: 'Aufgabe abgeschlossen',
    approvalRequired: 'Genehmigung erforderlich',
    error: 'Fehler',
    commandRunning: 'Befehl läuft noch',
    question: 'Chaterm hat eine Frage',
    condense: 'Chaterm möchte die Unterhaltung zusammenfassen',
    githubIssue: 'Chaterm möchte ein GitHub-Issue erstellen',
    errorDetails: 'Chaterm hat Schwierigkeiten. Möchten Sie die Aufgabe fortsetzen?',
    commandRunningDetails: 'Ein automatisch genehmigter Befehl läuft seit 30 Sekunden und erfordert möglicherweise Ihre Aufmerksamkeit.',
    testTitle: 'Testbenachrichtigung',
    testMessage: 'Dieser Kanal kann Benachrichtigungen empfangen.',
    condensedNote: '(Von der KI gekürzt, um die Längenbegrenzung einzuhalten. Das vollständige Ergebnis finden Sie in Chaterm.)'
  },
  'fr-FR': {
    scheduledTaskSucceeded: 'Tâche planifiée réussie : {{name}}',
    scheduledTaskFailed: 'Échec de la tâche planifiée : {{name}}',
    scheduledTaskTimedOut: 'Délai dépassé pour la tâche planifiée : {{name}}',
    scheduledTaskDetails: 'Consultez la page des tâches planifiées pour plus de détails.',
    taskCompleted: 'Tâche terminée',
    approvalRequired: 'Approbation requise',
    error: 'Erreur',
    commandRunning: 'La commande est toujours en cours',
    question: 'Chaterm a une question',
    condense: 'Chaterm souhaite condenser la conversation',
    githubIssue: 'Chaterm souhaite créer une issue GitHub',
    errorDetails: 'Chaterm rencontre des difficultés. Voulez-vous poursuivre la tâche ?',
    commandRunningDetails: 'Une commande approuvée automatiquement s’exécute depuis 30 secondes et peut nécessiter votre attention.',
    testTitle: 'Notification de test',
    testMessage: 'Ce canal est prêt à recevoir des notifications.',
    condensedNote: '(Raccourci par l’IA pour respecter la limite de longueur. Le résultat complet se trouve dans Chaterm.)'
  },
  'it-IT': {
    scheduledTaskSucceeded: 'Attività pianificata riuscita: {{name}}',
    scheduledTaskFailed: 'Attività pianificata non riuscita: {{name}}',
    scheduledTaskTimedOut: 'Attività pianificata scaduta: {{name}}',
    scheduledTaskDetails: 'Consulta la pagina delle attività pianificate per i dettagli.',
    taskCompleted: 'Attività completata',
    approvalRequired: 'Approvazione richiesta',
    error: 'Errore',
    commandRunning: 'Il comando è ancora in esecuzione',
    question: 'Chaterm ha una domanda',
    condense: 'Chaterm vuole condensare la conversazione',
    githubIssue: 'Chaterm vuole creare una issue su GitHub',
    errorDetails: 'Chaterm ha delle difficoltà. Vuoi continuare l’attività?',
    commandRunningDetails: 'Un comando approvato automaticamente è in esecuzione da 30 secondi e potrebbe richiedere la tua attenzione.',
    testTitle: 'Notifica di test',
    testMessage: 'Questo canale è pronto a ricevere notifiche.',
    condensedNote: '(Abbreviato dall’IA per rispettare il limite di lunghezza. Il risultato completo è in Chaterm.)'
  },
  'pt-PT': {
    scheduledTaskSucceeded: 'Tarefa agendada concluída com êxito: {{name}}',
    scheduledTaskFailed: 'Tarefa agendada falhou: {{name}}',
    scheduledTaskTimedOut: 'Tarefa agendada excedeu o tempo limite: {{name}}',
    scheduledTaskDetails: 'Consulte a página das tarefas agendadas para mais detalhes.',
    taskCompleted: 'Tarefa concluída',
    approvalRequired: 'Aprovação necessária',
    error: 'Erro',
    commandRunning: 'O comando ainda está em execução',
    question: 'O Chaterm tem uma pergunta',
    condense: 'O Chaterm quer condensar a conversa',
    githubIssue: 'O Chaterm quer criar uma issue no GitHub',
    errorDetails: 'O Chaterm está com dificuldades. Pretende continuar a tarefa?',
    commandRunningDetails: 'Um comando aprovado automaticamente está em execução há 30 segundos e pode precisar da sua atenção.',
    testTitle: 'Notificação de teste',
    testMessage: 'Este canal está pronto para receber notificações.',
    condensedNote: '(Resumido pela IA para respeitar o limite de tamanho. O resultado completo está no Chaterm.)'
  },
  'ru-RU': {
    scheduledTaskSucceeded: 'Запланированная задача выполнена: {{name}}',
    scheduledTaskFailed: 'Запланированная задача завершилась с ошибкой: {{name}}',
    scheduledTaskTimedOut: 'Превышено время выполнения запланированной задачи: {{name}}',
    scheduledTaskDetails: 'Подробности смотрите на странице запланированных задач.',
    taskCompleted: 'Задача завершена',
    approvalRequired: 'Требуется подтверждение',
    error: 'Ошибка',
    commandRunning: 'Команда всё ещё выполняется',
    question: 'У Chaterm есть вопрос',
    condense: 'Chaterm хочет сжать диалог',
    githubIssue: 'Chaterm хочет создать issue на GitHub',
    errorDetails: 'У Chaterm возникли трудности. Продолжить выполнение задачи?',
    commandRunningDetails: 'Автоматически одобренная команда выполняется уже 30 секунд и может требовать вашего внимания.',
    testTitle: 'Тестовое уведомление',
    testMessage: 'Этот канал готов принимать уведомления.',
    condensedNote: '(Сокращено ИИ из-за ограничения длины сообщения. Полный результат доступен в Chaterm.)'
  },
  'ja-JP': {
    scheduledTaskSucceeded: 'スケジュールタスクが成功しました：{{name}}',
    scheduledTaskFailed: 'スケジュールタスクが失敗しました：{{name}}',
    scheduledTaskTimedOut: 'スケジュールタスクがタイムアウトしました：{{name}}',
    scheduledTaskDetails: '詳細はスケジュールタスクのページをご確認ください。',
    taskCompleted: 'タスク完了',
    approvalRequired: '承認が必要です',
    error: 'エラー',
    commandRunning: 'コマンドはまだ実行中です',
    question: 'Chaterm から質問があります',
    condense: 'Chaterm が会話を要約しようとしています',
    githubIssue: 'Chaterm が GitHub Issue を作成しようとしています',
    errorDetails: 'Chaterm で問題が発生しています。タスクを続行しますか？',
    commandRunningDetails: '自動承認されたコマンドが 30 秒間実行されています。確認が必要かもしれません。',
    testTitle: 'テスト通知',
    testMessage: 'このチャンネルは通知を受信できます。',
    condensedNote: '（メッセージの長さ制限を超えたため、AI が要約しました。完全な結果は Chaterm でご確認ください。）'
  },
  'ko-KR': {
    scheduledTaskSucceeded: '예약 작업 성공: {{name}}',
    scheduledTaskFailed: '예약 작업 실패: {{name}}',
    scheduledTaskTimedOut: '예약 작업 시간 초과: {{name}}',
    scheduledTaskDetails: '자세한 내용은 예약 작업 페이지에서 확인하세요.',
    taskCompleted: '작업 완료',
    approvalRequired: '승인 필요',
    error: '오류',
    commandRunning: '명령이 아직 실행 중입니다',
    question: 'Chaterm에 질문이 있습니다',
    condense: 'Chaterm이 대화를 요약하려고 합니다',
    githubIssue: 'Chaterm이 GitHub 이슈를 만들려고 합니다',
    errorDetails: 'Chaterm에 문제가 발생했습니다. 작업을 계속하시겠습니까?',
    commandRunningDetails: '자동 승인된 명령이 30초째 실행 중이며 확인이 필요할 수 있습니다.',
    testTitle: '테스트 알림',
    testMessage: '이 채널은 알림을 받을 준비가 되었습니다.',
    condensedNote: '(메시지 길이 제한을 넘어 AI가 요약했습니다. 전체 결과는 Chaterm에서 확인하세요.)'
  },
  'ar-AR': {
    scheduledTaskSucceeded: 'نجحت المهمة المجدولة: {{name}}',
    scheduledTaskFailed: 'فشلت المهمة المجدولة: {{name}}',
    scheduledTaskTimedOut: 'انتهت مهلة المهمة المجدولة: {{name}}',
    scheduledTaskDetails: 'راجع صفحة المهام المجدولة لمعرفة التفاصيل.',
    taskCompleted: 'اكتملت المهمة',
    approvalRequired: 'الموافقة مطلوبة',
    error: 'خطأ',
    commandRunning: 'الأمر ما زال قيد التنفيذ',
    question: 'لدى Chaterm سؤال',
    condense: 'يريد Chaterm تلخيص المحادثة',
    githubIssue: 'يريد Chaterm إنشاء مشكلة على GitHub',
    errorDetails: 'يواجه Chaterm مشكلة. هل تريد متابعة المهمة؟',
    commandRunningDetails: 'أمر تمت الموافقة عليه تلقائيًا يعمل منذ 30 ثانية وقد يحتاج إلى انتباهك.',
    testTitle: 'إشعار تجريبي',
    testMessage: 'هذه القناة جاهزة لاستقبال الإشعارات.',
    condensedNote: '(اختصره الذكاء الاصطناعي ليلائم حد طول الرسالة. النتيجة الكاملة متاحة في Chaterm.)'
  }
}

/**
 * The locale to write notifications in. `stored` is the language of the user's settings, where "system" or nothing
 * means the language of the operating system, given as `systemLocale`. Unknown languages give English.
 */
export function resolveNotificationLocale(stored: string | undefined, systemLocale: string): NotificationLocale {
  const tag = (!stored || stored === 'system' ? systemLocale : stored).toLowerCase()
  const exact = NOTIFICATION_LOCALES.find((locale) => locale.toLowerCase() === tag)
  if (exact) return exact
  if (tag.startsWith('zh')) return /-(tw|hk|mo)|hant/.test(tag) ? 'zh-TW' : 'zh-CN'
  return NOTIFICATION_LOCALES.find((locale) => locale.split('-')[0] === tag.split('-')[0]) ?? 'en-US'
}

export const getNotificationTexts = (locale: NotificationLocale): NotificationTexts => TEXTS[locale]
