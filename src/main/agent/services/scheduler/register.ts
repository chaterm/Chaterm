//  Copyright (c) 2025-present, chaterm.ai  All rights reserved.
//  This source code is licensed under the GPL-3.0

import { ipcMain } from 'electron'
import type { ScheduledTaskInput } from '@shared/scheduled-task'
import type { Controller } from '@core/controller'
import { showSystemNotification } from '@integrations/notifications'
import { getNotificationMessages, notifyChannels } from '@integrations/notifications/webhook'
import { formatMessage } from '@core/task/messages'
import { ChatermDatabaseService } from '../../../storage/database'
import { ScheduledTaskRunner, type ScheduledTaskStore } from './index'

const store: ScheduledTaskStore = {
  list: async () => (await ChatermDatabaseService.getInstance()).listScheduledTasks(),
  get: async (id) => (await ChatermDatabaseService.getInstance()).getScheduledTask(id),
  save: async (input, id) => (await ChatermDatabaseService.getInstance()).saveScheduledTask(input, id),
  delete: async (id) => (await ChatermDatabaseService.getInstance()).deleteScheduledTask(id),
  startRun: async (scheduledTaskId, chatTaskId) => (await ChatermDatabaseService.getInstance()).startScheduledTaskRun(scheduledTaskId, chatTaskId),
  finishRun: async (runId, outcome) => (await ChatermDatabaseService.getInstance()).finishScheduledTaskRun(runId, outcome),
  listRuns: async (scheduledTaskId, limit) => (await ChatermDatabaseService.getInstance()).listScheduledTaskRuns(scheduledTaskId, limit),
  failInterruptedRuns: async () => (await ChatermDatabaseService.getInstance()).failInterruptedScheduledTaskRuns()
}

const requireId = (id: unknown): string => {
  if (typeof id !== 'string' || !id) throw new Error('Invalid scheduled task id')
  return id
}

/** Create the scheduler, expose it to the renderer over IPC and start checking the schedules. */
export function registerScheduledTasks(getController: () => Controller | undefined): ScheduledTaskRunner {
  const runner = new ScheduledTaskRunner({
    store,
    startChatTask: async ({ chatTaskId, prompt, hosts, modelName, handler }) => {
      const controller = getController()
      if (!controller) throw new Error('Agent controller is not ready')
      await controller.initTask(hosts, prompt, chatTaskId, undefined, modelName, 'server', undefined, handler)
    },
    stopChatTask: async (chatTaskId) => {
      await getController()?.clearTask(chatTaskId)
    },
    onRunFinished: async (task, status, detail) => {
      const messages = await getNotificationMessages()
      const template =
        status === 'success' ? messages.scheduledTaskSucceeded : status === 'timeout' ? messages.scheduledTaskTimedOut : messages.scheduledTaskFailed
      const title = formatMessage(template, { name: task.name })
      void notifyChannels('scheduledTask', { title, message: detail }, task.modelName)
      if (status !== 'success') {
        void showSystemNotification({ subtitle: title, message: detail || messages.scheduledTaskDetails })
      }
    }
  })

  ipcMain.handle('scheduled-tasks:list', () => runner.list())
  ipcMain.handle('scheduled-tasks:save', (_event, input: ScheduledTaskInput, id?: unknown) =>
    runner.save(input, id === undefined || id === null ? undefined : requireId(id))
  )
  ipcMain.handle('scheduled-tasks:delete', (_event, id: unknown) => runner.delete(requireId(id)))
  ipcMain.handle('scheduled-tasks:run-now', (_event, id: unknown) => runner.runNow(requireId(id)))
  ipcMain.handle('scheduled-tasks:list-runs', (_event, id: unknown) => runner.listRuns(requireId(id)))

  runner.start()
  return runner
}
