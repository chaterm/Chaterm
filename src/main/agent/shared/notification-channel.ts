//  Copyright (c) 2025-present, chaterm.ai  All rights reserved.
//  This source code is licensed under the GPL-3.0

// Group chat robots that accept a message over an incoming webhook.
export const NOTIFICATION_CHANNEL_TYPES = ['wecom', 'dingtalk', 'feishu'] as const
export type NotificationChannelType = (typeof NOTIFICATION_CHANNEL_TYPES)[number]

// What a channel can be told about:
// - scheduledTask: a scheduled task run finished (success, failure or timeout)
// - aiTaskCompleted: an interactive AI task reported its result
// - aiApprovalRequired: an interactive AI task is waiting for the user's approval
export const NOTIFICATION_EVENTS = ['scheduledTask', 'aiTaskCompleted', 'aiApprovalRequired'] as const
export type NotificationEvent = (typeof NOTIFICATION_EVENTS)[number]

export interface NotificationChannelInput {
  type: NotificationChannelType
  name: string
  webhookUrl: string
  // Signing secret of the robot. Used by DingTalk and Feishu only; empty when signing is off.
  secret?: string
  enabled: boolean
  events: NotificationEvent[]
}

export interface NotificationChannel extends NotificationChannelInput {
  id: string
  createdAt: number
  updatedAt: number
}
