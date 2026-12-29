// Internationalization message utilities
export interface Messages {
  // SSH connection related
  sshConnectionFailed: string
  sshConnectionFailedDetails: string
  sshConnectionStarting: string
  sshConnectionProgress: string
  sshConnectionSuccess: string

  // Error messages
  consecutiveMistakesError: string
  consecutiveMistakesErrorClaude: string
  consecutiveMistakesErrorOther: string

  // Environment information
  currentTime: string
  currentHosts: string
  hostSystemInfo: string
  contextWindowUsage: string

  // Tool execution related
  commandExecuted: string
  commandRunning: string
  commandOutput: string

  // System information labels
  osVersion: string
  defaultShell: string
  powershellNote: string
  powershellDesktopNote: string
  powershellCoreNote: string
  homeDirectory: string
  currentWorkingDirectory: string
  hostname: string
  user: string

  // Notification messages
  errorNotification: string
  commandRunningNotification: string
  taskCompletedNotification: string
  condenseNotification: string
  githubIssueNotification: string
  followupQuestionNotification: string
  approvalRequiredNotification: string

  // Tool related messages
  toolExecutionFailed: string
  missingParameter: string

  // Security related messages
  commandBlocked: string
  dangerousCommandDetected: string
  securityReason: string
  securityDegree: string
  securityConfirmationRequired: string
  securitySettingsLink: string
  userRejectedCommand: string
  userRejectedNormalCommand: string

  // Security error descriptions
  securityErrorCommandTooLong: string
  securityErrorNotInWhitelist: string
  securityErrorDangerousOperation: string
  securityErrorBlacklistPattern: string

  // Task related
  taskInterrupted: string

  // Time format
  timeAgo: {
    days: (count: number) => string
    hours: (count: number) => string
    minutes: (count: number) => string
    justNow: string
  }

  // System information titles
  systemInformationTitle: string
  noHostsConfigured: string
  unableToRetrieve: string
  unknown: string

  // Language settings description
  languageSettingsTitle: string
  defaultLanguage: string
  languageRules: string

  // Command execution output
  commandExecutedOutput: string
  commandStillRunning: string
  commandHereIsOutput: string
  commandUpdateFuture: string
  commandMovedToBackground: string
  backgroundCommandNeedsInput: string
  backgroundCommandsTitle: string
  backgroundCommandRunning: string
  backgroundCommandFinished: string
  backgroundCommandStopped: string
  backgroundCommandOmitted: string
  backgroundCommandNoNewOutput: string

  // Output truncation
  outputTruncatedChars: string
  outputTruncatedLines: string

  // Shown above a 401/403 response from the model provider
  authErrorGuidance: string

  // MCP related
  mcpToolApprovalPrompt?: string
  mcpToolCallFailed?: string
  mcpResourceAccessRequest?: string
  mcpResourceAccessFailed?: string
  mcpServerNotFound?: string
  mcpServerDisabled?: string
  mcpToolNotFound?: string
  mcpToolDisabled?: string
  mcpInvalidArguments?: string

  // Confirmation the user sees before the agent creates a scheduled task
  scheduledTaskConfirmTitle: string
  scheduledTaskConfirmQuestion: string
  scheduledTaskOnce: string
  scheduledTaskCron: string
  scheduledTaskReadOnly: string
  scheduledTaskWritesAllowed: string
  scheduledTaskCreate: string
  scheduledTaskCancel: string

  // Response interruption
  responseInterruptedUserFeedback: string
  responseInterruptedToolUse: string
  responseInterruptedApiError: string
  responseInterruptedUser: string

  // spawn_agents
  subagentsUnavailable: string
  subagentsApprovalQuestion: string
  subagentsApprove: string
  subagentsReject: string
  subagentsRejected: string

  // Sent to the model after the user undid one of its file writes
  fileChangeRevertedNotice: string

  // API errors
  unexpectedApiResponse: string
  contentFilteredError: string
  repeatedToolCallError: string
  failureNoResponse: string

  // Environment details
  currentTimeTitle: string
  currentHostsTitle: string
  hostWorkingDirectory: string
  contextWindowUsageTitle: string
  tokensUsed: string
  moreFilesNotShown: string

  // User feedback
  userProvidedFeedback: string
  userInjectedMessage: string

  // User custom instructions
  userCustomInstructionsTitle: string
  userCustomInstructionsDescription: string
}

export const messagesEN: Messages = {
  // SSH connection related
  sshConnectionFailed: 'Unable to connect to the remote server ({{host}})',
  sshConnectionFailedDetails: 'Please check your network settings and server configuration',
  sshConnectionStarting: 'Connecting to remote server ({{host}})...',
  sshConnectionProgress: 'Establishing secure connection to {{host}}...',
  sshConnectionSuccess: 'Successfully connected to server ({{host}}), please wait...',

  // Error messages
  consecutiveMistakesError: 'Chaterm is having trouble. Would you like to continue the task?',
  consecutiveMistakesErrorClaude:
    'This may indicate a failure in his thought process or inability to use a tool properly, which can be mitigated with some user guidance (e.g. "Try breaking down the task into smaller steps").',
  consecutiveMistakesErrorOther:
    "Chaterm uses complex prompts and iterative task execution that may be challenging for less capable models. For best results, it's recommended to use Claude 3.7 Sonnet for its advanced agentic coding capabilities.",

  // Environment information
  currentTime: 'Current Time',
  currentHosts: 'Current Hosts',
  hostSystemInfo: 'Host {{host}} - Current Working Directory ({{cwd}}) Files',
  contextWindowUsage: 'Context Window Usage',

  // Tool execution related
  commandExecuted: 'Command executed.{{output}}',
  commandRunning:
    "Command is still running in the user's terminal.{{output}}\n\nYou will be updated on the terminal status and new output in the future.",
  commandOutput: 'Output',

  // System information labels
  osVersion: 'Operating System',
  defaultShell: 'Default Shell',
  powershellNote:
    'Shell notes: this host runs PowerShell. The escape character is the backtick (`), not the backslash. Wrap literal paths and strings in single quotes. Prefer native cmdlets over `cmd /c`. Ask the user to confirm before any recursive delete (for example `Remove-Item -Recurse`).',
  powershellDesktopNote:
    'This is Windows PowerShell 5.1 (powershell.exe): `&&`, `||` and the ternary operator are not available. Chain commands with `;` or `if ($?) { ... }`.',
  powershellCoreNote: 'This is PowerShell 7 or later (pwsh): `&&`, `||` and the ternary operator are available.',
  homeDirectory: 'Home Directory',
  currentWorkingDirectory: 'Current Working Directory',
  hostname: 'Hostname',
  user: 'User',

  // Notification messages
  errorNotification: 'Error',
  commandRunningNotification: 'Command is still running',
  taskCompletedNotification: 'Task Completed',
  condenseNotification: 'Chaterm wants to condense the conversation...',
  githubIssueNotification: 'Chaterm wants to create a github issue...',
  followupQuestionNotification: 'Chaterm has a question...',
  approvalRequiredNotification: 'Approval Required',

  // Tool related messages
  toolExecutionFailed: 'Error {{action}}',
  missingParameter: "Chaterm tried to use {{toolName}}{{path}} without value for required parameter '{{paramName}}'. Retrying...",

  // Security related messages
  commandBlocked: '🚫 The command is blocked by the security mechanism: {{command}}\nReason: {{reason}}',
  dangerousCommandDetected: '⚠️ Dangerous command detected',
  securityReason: 'Reason: {{reason}}',
  securityDegree: 'Degree: {{severity}}',
  securityConfirmationRequired: 'Please confirm whether to execute the command',
  securitySettingsLink: 'To modify security settings, go to: Settings -> AI Preferences -> Security Configuration',
  userRejectedCommand: '🚫 The user rejected the dangerous command: {{command}}',
  userRejectedNormalCommand:
    "❌ The user rejected the command: {{command}}\n\nI understand you don't want to execute this command. Let me suggest some alternatives:\n\n1. **Modify the command**: I can adjust the command parameters or approach\n2. **Use a different method**: I can try a different approach to achieve the same goal\n3. **Break it down**: I can break this into smaller, safer steps\n4. **Explain the command**: I can explain what this command does before proceeding\n\nPlease let me know how you'd like to proceed, or if you have a specific approach in mind.",

  // Security error descriptions
  securityErrorCommandTooLong: 'The command length exceeds the limit ({{limit}} characters)',
  securityErrorNotInWhitelist: 'The command is not in the whitelist (strict mode)',
  securityErrorDangerousOperation: 'The command contains dangerous operations: {{command}}',
  securityErrorBlacklistPattern: 'Command matching blacklist pattern: {{pattern}}',

  // Task related
  taskInterrupted: 'The task was interrupted {{ago}}. {{details}}',

  // Time format
  timeAgo: {
    days: (count: number) => `${count} day${count > 1 ? 's' : ''} ago`,
    hours: (count: number) => `${count} hour${count > 1 ? 's' : ''} ago`,
    minutes: (count: number) => `${count} minute${count > 1 ? 's' : ''} ago`,
    justNow: 'just now'
  },

  // System information titles
  systemInformationTitle: 'SYSTEM INFORMATION',
  noHostsConfigured:
    'No host has been added to the current conversation context. You can still answer questions. To run commands you need a host: the user can use @host to add one, or in agent mode you can find a managed host with list_hosts when the task really requires it.',
  unableToRetrieve: 'Unable to retrieve',
  unknown: 'Unknown',

  // Language settings description
  languageSettingsTitle: 'Language Settings',
  defaultLanguage: 'Default language : {{language}}.',
  languageRules:
    "rules:1.You should response based on the user's question language 2.This applies to ALL parts of your response, including thinking sections, explanations, and any other text content.",

  // Command execution output
  commandExecutedOutput: 'Command executed.',
  commandStillRunning: "Command is still running in the user's terminal.",
  commandHereIsOutput: "\nHere's the output so far:\n",
  commandUpdateFuture: '\n\nYou will be updated on the terminal status and new output in the future.',
  commandMovedToBackground:
    'The user moved this command to the background. It is still running: do not wait for it and do not run it again. Its status and new output will be listed under "Background Commands" in later messages.',
  backgroundCommandNeedsInput: 'A background command requested input and was stopped. Check its progress before running it again in the foreground.',
  backgroundCommandsTitle: 'Background Commands',
  backgroundCommandRunning: 'still running',
  backgroundCommandFinished: 'finished',
  backgroundCommandStopped: 'stopped by the user',
  backgroundCommandOmitted: '[... {{count}} earlier characters omitted ...]',
  backgroundCommandNoNewOutput: '(no new output)',

  // Output truncation
  outputTruncatedChars: '[... Output truncated, omitted {{count}} characters ...]',
  outputTruncatedLines: '[... Output truncated, omitted {{count}} lines ...]',

  // Response interruption
  responseInterruptedUserFeedback: '\n\n[Response interrupted by user feedback]',
  responseInterruptedToolUse:
    '\n\n[Response interrupted by a tool use result. Only one tool may be used at a time and should be placed at the end of the message.]',
  responseInterruptedApiError: 'Response interrupted by API Error',
  responseInterruptedUser: 'Response interrupted by user',
  subagentsUnavailable: 'spawn_agents is only available in agent mode, and not inside a subagent or a scheduled task.',
  subagentsApprovalQuestion: 'Start {{count}} read-only subagents on these hosts?\n{{tasks}}',
  subagentsApprove: 'Start',
  subagentsReject: 'Do not start',
  subagentsRejected: 'The user did not allow the subagents to start.',
  fileChangeRevertedNotice:
    '[The user undid your write to {{path}} on {{host}}. The file is back to the content it had before that write. Read it again before relying on its content.]',

  // API errors
  unexpectedApiResponse:
    "Unexpected API Response: The language model did not provide any assistant messages. This may indicate an issue with the API or the model's output.",
  failureNoResponse: 'Failure: I did not provide a response.',
  contentFilteredError:
    "The model provider's content filter blocked this response, so there is nothing to show. Please rephrase your request and send it again.",
  repeatedToolCallError:
    'The model made the same tool call 5 times in a row and seems to be stuck in a loop, so it was stopped. Tell it how to proceed, for example by pointing out what to do differently.',

  // Environment details
  currentTimeTitle: 'Current Time',
  currentHostsTitle: 'Current Hosts',
  hostWorkingDirectory: 'Host {{host}} - Current Working Directory ({{cwd}}) Files',
  contextWindowUsageTitle: 'Context Window Usage',
  tokensUsed: '{{used}} / {{total}}K tokens used ({{percentage}}%)',
  moreFilesNotShown: '\n... ({{count}} more files not shown)',

  // User feedback
  userProvidedFeedback: 'The user provided the following feedback:\n<feedback>\n{{feedback}}\n</feedback>',
  userInjectedMessage:
    'The user sent a new message while you were working. Take it into account and continue:\n<user_message>\n{{message}}\n</user_message>',

  // User custom instructions
  userCustomInstructionsTitle: "USER'S CUSTOM INSTRUCTIONS",
  userCustomInstructionsDescription:
    'The following additional instructions are provided by the user, and should be followed to the best of your ability without interfering with the TOOL USE guidelines.',

  // MCP related
  authErrorGuidance:
    'Authentication failed: the provider rejected the API key, or the key has no access to this model. Check the API key and base URL in Settings > Models, then retry.',
  mcpToolApprovalPrompt: 'Allow MCP tool call?',
  mcpToolCallFailed: 'MCP tool call failed',
  mcpResourceAccessRequest: 'MCP Resource Access Request',
  mcpResourceAccessFailed: 'MCP resource access failed',
  mcpServerNotFound: 'MCP server "{{server}}" not found',
  mcpServerDisabled: 'MCP server "{{server}}" is disabled',
  mcpToolNotFound: 'MCP tool "{{tool}}" not found',
  mcpToolDisabled: 'MCP tool "{{tool}}" is disabled',
  mcpInvalidArguments: 'Invalid MCP tool arguments format',

  scheduledTaskConfirmTitle: 'Create scheduled task',
  scheduledTaskConfirmQuestion:
    'Create this scheduled task?\n\n- Name: {{name}}\n- Schedule: {{schedule}}\n- Hosts: {{hosts}}\n- Mode: {{mode}}\n- Prompt: {{prompt}}',
  scheduledTaskOnce: 'once, at {{at}}',
  scheduledTaskCron: 'recurring, cron {{expression}}',
  scheduledTaskReadOnly: 'read-only',
  scheduledTaskWritesAllowed: 'writes allowed. Commands that change the hosts will run with nobody there to approve them',
  scheduledTaskCreate: 'Create',
  scheduledTaskCancel: 'Cancel'
}

export const messagesCN: Messages = {
  // SSH连接相关
  sshConnectionFailed: '无法连接到远程服务器({{host}})',
  sshConnectionFailedDetails: '请检查网络设置和服务器配置',
  sshConnectionStarting: '正在连接到远程服务器({{host}})...',
  sshConnectionProgress: '正在与{{host}}建立安全连接...',
  sshConnectionSuccess: '已成功连接到服务器({{host}})，请稍等...',

  // 错误消息
  consecutiveMistakesError: 'Chaterm遇到了问题。您是否希望继续这个任务？',
  consecutiveMistakesErrorClaude: '这可能表明思维过程失败或无法正确使用工具，可以通过一些用户指导来缓解（例如"尝试将任务分解为更小的步骤"）。',
  consecutiveMistakesErrorOther:
    'Chaterm使用复杂的提示和迭代任务执行，这对于能力较弱的模型来说可能具有挑战性。为了获得最佳结果，建议使用Claude 3.7 Sonnet，因为它具有先进的代理编程能力。',

  // 环境信息
  currentTime: '当前时间',
  currentHosts: '当前主机',
  hostSystemInfo: '主机 {{host}} - 当前工作目录 ({{cwd}}) 文件',
  contextWindowUsage: '上下文窗口使用情况',

  // 工具执行相关
  commandExecuted: '命令已执行。{{output}}',
  commandRunning: '命令仍在用户终端中运行。{{output}}\n\n您将获得有关终端状态和新输出的更新。',
  commandOutput: '输出',

  // 系统信息标签
  osVersion: '操作系统',
  defaultShell: '默认Shell',
  powershellNote:
    'Shell 说明：该主机使用 PowerShell。转义字符是反引号（`），不是反斜杠。字面路径和字符串请用单引号包裹。优先使用原生 cmdlet，而不是 `cmd /c`。执行任何递归删除（例如 `Remove-Item -Recurse`）前，先请用户确认。',
  powershellDesktopNote: '这是 Windows PowerShell 5.1（powershell.exe）：不支持 `&&`、`||` 和三元运算符，请用 `;` 或 `if ($?) { ... }` 串联命令。',
  powershellCoreNote: '这是 PowerShell 7 或更高版本（pwsh）：支持 `&&`、`||` 和三元运算符。',
  homeDirectory: '主目录',
  currentWorkingDirectory: '当前工作目录',
  hostname: '主机名',
  user: '用户',

  // 通知消息
  errorNotification: '错误',
  commandRunningNotification: '命令仍在运行',
  taskCompletedNotification: '任务完成',
  condenseNotification: 'Chaterm想要压缩对话...',
  githubIssueNotification: 'Chaterm想要创建github问题...',
  followupQuestionNotification: 'Chaterm有一个问题...',
  approvalRequiredNotification: '需要审批',

  // 工具相关消息
  toolExecutionFailed: '执行{{action}}时出错',
  missingParameter: "Chaterm尝试使用{{toolName}}{{path}}，但缺少必需参数'{{paramName}}'的值。正在重试...",

  // 安全相关消息
  commandBlocked: '🚫 命令被安全机制阻止: {{command}}\n原因: {{reason}}',
  dangerousCommandDetected: '⚠️ 检测到危险命令',
  securityReason: '原因: {{reason}}',
  securityDegree: '危险程度: {{severity}}',
  securityConfirmationRequired: '请确认是否执行该命令',
  securitySettingsLink: '要修改安全设置，请前往: 设置 -> AI偏好 -> 安全配置',
  userRejectedCommand: '🚫 用户拒绝了危险命令: {{command}}',
  userRejectedNormalCommand:
    '❌ 用户拒绝了命令: {{command}}\n\n我理解您不想执行这个命令。让我为您提供一些替代方案：\n\n1. **修改命令**：我可以调整命令参数或方法\n2. **使用不同方法**：我可以尝试不同的方法来实现相同目标\n3. **分解步骤**：我可以将其分解为更小、更安全的步骤\n4. **解释命令**：我可以先解释这个命令的作用再继续\n\n请告诉我您希望如何继续，或者如果您有特定的方法。',

  // 安全错误描述
  securityErrorCommandTooLong: '命令长度超过限制 ({{limit}} 字符)',
  securityErrorNotInWhitelist: '该命令不在白名单中（严格模式）',
  securityErrorDangerousOperation: '该命令包含危险操作: {{command}}',
  securityErrorBlacklistPattern: '命令匹配黑名单模式: {{pattern}}',

  // 任务相关
  taskInterrupted: '任务在{{ago}}被中断。{{details}}',

  // 时间格式
  timeAgo: {
    days: (count: number) => `${count}天前`,
    hours: (count: number) => `${count}小时前`,
    minutes: (count: number) => `${count}分钟前`,
    justNow: '刚刚'
  },

  // 系统信息标题
  systemInformationTitle: '系统信息',
  noHostsConfigured:
    '当前对话上下文中未添加任何主机。你仍然可以回答问题。执行命令需要主机：用户可通过 @host 将主机添加到对话中；在 agent 模式下，任务确实需要时也可以用 list_hosts 查找受管主机。',
  unableToRetrieve: '无法获取',
  unknown: '未知',

  // 语言设置说明
  languageSettingsTitle: '语言设置',
  defaultLanguage: '默认语言：{{language}}。',
  languageRules: '规则：1.您应该根据用户的问题语言进行回应 2.这适用于回应的所有部分，包括思考部分、解释和任何其他文本内容。',

  // 命令执行输出
  commandExecutedOutput: '命令已执行。',
  commandStillRunning: '命令仍在用户终端中运行。',
  commandHereIsOutput: '\n到目前为止的输出：\n',
  commandUpdateFuture: '\n\n您将获得有关终端状态和新输出的更新。',
  commandMovedToBackground: '用户已将该命令转入后台。命令仍在运行：不要等待它，也不要重复执行。它的状态和新输出会列在后续消息的“后台命令”中。',
  backgroundCommandNeedsInput: '后台命令需要输入，已停止。请先检查执行进度，再决定是否在前台重新运行。',
  backgroundCommandsTitle: '后台命令',
  backgroundCommandRunning: '仍在运行',
  backgroundCommandFinished: '已结束',
  backgroundCommandStopped: '已被用户停止',
  backgroundCommandOmitted: '[... 省略了更早的{{count}}个字符 ...]',
  backgroundCommandNoNewOutput: '（没有新输出）',

  // 输出截断
  outputTruncatedChars: '[... 输出已截断，省略了{{count}}个字符 ...]',
  outputTruncatedLines: '[... 输出已截断，省略了{{count}}行 ...]',

  // 响应中断
  responseInterruptedUserFeedback: '\n\n[回应被用户反馈中断]',
  responseInterruptedToolUse: '\n\n[回应被工具使用结果中断。一次只能使用一个工具，且应放在消息末尾。]',
  responseInterruptedApiError: '回应被API错误中断',
  responseInterruptedUser: '回应被用户中断',
  subagentsUnavailable: 'spawn_agents 仅在 agent 模式下可用，且不能在子代理或定时任务中使用。',
  subagentsApprovalQuestion: '是否在以下主机上启动 {{count}} 个只读子代理？\n{{tasks}}',
  subagentsApprove: '启动',
  subagentsReject: '不启动',
  subagentsRejected: '用户没有允许启动子代理。',
  fileChangeRevertedNotice: '[用户撤销了你对 {{host}} 上 {{path}} 的写入，该文件已恢复为写入前的内容。再次使用其内容前请重新读取。]',

  // API 错误
  unexpectedApiResponse: '意外的API响应：语言模型没有提供任何助手消息。这可能表明API或模型输出存在问题。',
  failureNoResponse: '失败：我没有提供回应。',
  contentFilteredError: '模型服务商的内容过滤拦截了这次回复，因此没有可显示的内容。请换个说法后重新发送。',
  repeatedToolCallError: '模型连续 5 次发起完全相同的工具调用，可能陷入了循环，已暂停执行。请告诉它接下来该怎么做，例如指出需要换一种做法。',

  // 环境详情
  currentTimeTitle: '当前时间',
  currentHostsTitle: '当前主机',
  hostWorkingDirectory: '主机 {{host}} - 当前工作目录 ({{cwd}}) 文件',
  contextWindowUsageTitle: '上下文窗口使用情况',
  tokensUsed: '{{used}} / {{total}}K 令牌已使用 ({{percentage}}%)',
  moreFilesNotShown: '\n... (还有{{count}}个文件未显示)',

  // 用户反馈
  userProvidedFeedback: '用户提供了以下反馈：\n<feedback>\n{{feedback}}\n</feedback>',
  userInjectedMessage: '你工作期间用户发来了一条新消息，请结合它继续处理：\n<user_message>\n{{message}}\n</user_message>',

  // 用户自定义指令
  userCustomInstructionsTitle: '用户自定义指令',
  userCustomInstructionsDescription: '以下是用户提供的附加指令，应尽力遵循，但不得干扰工具使用指南。',

  // MCP related
  authErrorGuidance: '认证失败：服务商拒绝了该 API Key，或该 Key 无权访问此模型。请在“设置 > 模型”中检查 API Key 和 Base URL 后重试。',
  mcpToolApprovalPrompt: '是否允许调用 MCP 工具？',
  mcpToolCallFailed: 'MCP 工具调用失败',
  mcpResourceAccessRequest: 'MCP 资源访问请求',
  mcpResourceAccessFailed: 'MCP 资源访问失败',
  mcpServerNotFound: 'MCP 服务器 "{{server}}" 未找到',
  mcpServerDisabled: 'MCP 服务器 "{{server}}" 已禁用',
  mcpToolNotFound: 'MCP 工具 "{{tool}}" 未找到',
  mcpToolDisabled: 'MCP 工具 "{{tool}}" 已禁用',
  mcpInvalidArguments: 'MCP 工具参数格式无效',

  scheduledTaskConfirmTitle: '创建定时任务',
  scheduledTaskConfirmQuestion:
    '是否创建这个定时任务？\n\n- 名称：{{name}}\n- 调度：{{schedule}}\n- 主机：{{hosts}}\n- 模式：{{mode}}\n- 提示词：{{prompt}}',
  scheduledTaskOnce: '仅一次，{{at}}',
  scheduledTaskCron: '周期执行，cron {{expression}}',
  scheduledTaskReadOnly: '只读',
  scheduledTaskWritesAllowed: '允许写操作。会修改主机的命令将在无人审批的情况下执行',
  scheduledTaskCreate: '创建',
  scheduledTaskCancel: '取消'
}

export function formatMessage(template: string, params: Record<string, any>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (match, key) => {
    return params[key] !== undefined ? params[key] : match
  })
}

export function getMessages(language: string): Messages {
  return language === 'zh-CN' ? messagesCN : messagesEN
}
