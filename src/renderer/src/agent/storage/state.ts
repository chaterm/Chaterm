import {
  DEFAULT_CHAT_SETTINGS,
  DEFAULT_AUTO_APPROVAL_SETTINGS,
  parseModelEndpointConfigs,
  type ApiConfiguration,
  type ApiProvider,
  type BedrockModelId,
  type ModelInfo,
  type OpenAiModelConfig,
  type AutoApprovalSettings,
  type ChatSettings,
  type TelemetrySetting,
  type UserInfo,
  type Rule
} from './shared'
import { GlobalStateKey, SecretKey } from './state-keys'
import { storageContext } from './storage-context'
import { sanitizeSecret } from './sanitize-secret'
import { getUserInfo } from '@/utils/permission'
import { userConfigStore } from '@/store/userConfigStore'
import { resolveAppliedLanguage } from '@/utils/languageUtils'
import { markSyncMetaDirty } from '@/services/configSyncManager'
import { isEnterpriseDeployEnabled } from '@/utils/edition'

// global

const AI_PREFERENCE_SYNC_KEYS = new Set<GlobalStateKey>([
  'thinkingBudgetTokens',
  'reasoningEffort',
  'autoApprovalSettings',
  'chatSettings',
  'needProxy',
  'proxyConfig',
  'shellIntegrationTimeout',
  'experienceExtractionEnabled'
])

function scheduleAiPreferencesSync(): void {
  void import('@/services/aiPreferencesSyncService')
    .then(async ({ aiPreferencesSyncService }) => {
      await markSyncMetaDirty('aiPreferencesSyncMeta', 1)
      aiPreferencesSyncService.scheduleUpload()
    })
    .catch(() => {
      // Sync service may not be initialized yet, ignore.
    })
}

function scheduleUserRulesSync(): void {
  void import('@/services/userRulesSyncService')
    .then(async ({ userRulesSyncService }) => {
      await markSyncMetaDirty('userRulesSyncMeta', 1)
      userRulesSyncService.scheduleUpload()
    })
    .catch(() => {
      // Sync service may not be initialized yet, ignore.
    })
}

export async function updateGlobalState(key: GlobalStateKey, value: any) {
  await storageContext.globalState.update(key, value)
  if (AI_PREFERENCE_SYNC_KEYS.has(key)) {
    scheduleAiPreferencesSync()
  }
  if (key === 'userRules') {
    scheduleUserRulesSync()
  }
}

export async function getGlobalState(key: GlobalStateKey) {
  return await storageContext.globalState.get(key)
}

// secrets

export async function storeSecret(key: SecretKey, rawValue?: string) {
  const value = rawValue && sanitizeSecret(rawValue)
  if (value) {
    await storageContext.secrets.store(key, value)
  } else {
    await storageContext.secrets.delete(key)
  }
}

export async function getSecret(key: SecretKey) {
  return await storageContext.secrets.get(key)
}

// workspace

export async function updateWorkspaceState(key: string, value: any) {
  await storageContext.workspaceState.update(key, value)
}

export async function getWorkspaceState(key: string) {
  return await storageContext.workspaceState.get(key)
}

function getEnterpriseModelEndpoints(configs: unknown, provider: ApiProvider): Record<string, OpenAiModelConfig> {
  if (!Array.isArray(configs)) return {}

  return Object.fromEntries(
    configs
      .filter((config) => config?.provider === provider && typeof config.modelName === 'string' && config.modelName)
      .map((config) => [
        config.modelName,
        {
          baseUrl: typeof config.baseUrl === 'string' ? config.baseUrl : '',
          apiKey: typeof config.apiKey === 'string' ? config.apiKey : '',
          ...(provider === 'openai' ? { apiFormat: config.apiFormat === 'responses' ? 'responses' : 'chat-completions' } : {})
        }
      ])
  )
}

export async function getAllExtensionState() {
  const [
    storedApiProvider,
    apiModelId,
    apiKey,
    //openRouterApiKey,
    awsAccessKey,
    awsSecretKey,
    awsSessionToken,
    awsRegion,
    awsUseCrossRegionInference,
    awsBedrockUsePromptCache,
    awsBedrockEndpoint,
    awsProfile,
    awsUseProfile,
    awsBedrockCustomSelected,
    awsBedrockCustomModelBaseId,
    //vertexProjectId,
    //vertexRegion,
    openAiBaseUrl,
    openAiApiKey,
    openAiModelId,
    openAiModelInfo,
    openAiModelConfigsRaw,
    //openAiHeaders,
    ollamaModelId,
    ollamaBaseUrl,
    ollamaApiOptionsCtxNum,
    //lmStudioModelId,
    //lmStudioBaseUrl,
    //geminiApiKey,
    //geminiBaseUrl,
    //openAiNativeApiKey,
    deepSeekApiKey,
    anthropicApiKey,
    anthropicBaseUrl,
    anthropicModelId,
    anthropicModelConfigsRaw,
    //requestyApiKey,
    //requestyModelId,
    //requestyModelInfo,
    //togetherApiKey,
    //togetherModelId,
    //qwenApiKey,
    //doubaoApiKey,
    //mistralApiKey,
    //azureApiVersion,
    //openRouterModelId,
    //openRouterModelInfo,
    //openRouterProviderSorting,
    //lastShownAnnouncementId,
    customInstructions,
    userRules,
    autoApprovalSettings,
    //browserSettings,
    chatSettings,
    //vsCodeLmModelSelector,
    liteLlmBaseUrl,
    liteLlmModelId,
    //liteLlmModelInfo,
    //fireworksApiKey,
    //fireworksModelId,
    //fireworksModelMaxCompletionTokens,
    //fireworksModelMaxTokens,
    userInfo,
    previousModeApiProvider,
    previousModeModelId,
    previousModeModelInfo,
    //previousModeVsCodeLmModelSelector,
    previousModeThinkingBudgetTokens,
    previousModeReasoningEffort,
    previousModeAwsBedrockCustomSelected,
    previousModeAwsBedrockCustomModelBaseId,
    //qwenApiLine,
    liteLlmApiKey,
    liteLlmModelConfigsRaw,
    telemetrySetting,
    //asksageApiKey,
    //asksageApiUrl,
    //xaiApiKey,
    thinkingBudgetTokens,
    reasoningEffort,
    chatReasoningEffort,
    chatFastMode,
    //sambanovaApiKey,
    //planActSeparateModelsSettingRaw,
    favoritedModelIds,
    requestTimeoutMs,
    shellIntegrationTimeout,
    needProxy,
    proxyConfig,
    defaultBaseUrl,
    defaultModelId,
    defaultApiKey,
    defaultModelInfoMap,
    kbRerankConfig
  ] = await Promise.all([
    getGlobalState('apiProvider') as Promise<ApiProvider | undefined>,
    getGlobalState('apiModelId') as Promise<string | undefined>,
    getSecret('apiKey') as Promise<string | undefined>,
    //getSecret('openRouterApiKey') as Promise<string | undefined>,
    getSecret('awsAccessKey') as Promise<string | undefined>,
    getSecret('awsSecretKey') as Promise<string | undefined>,
    getSecret('awsSessionToken') as Promise<string | undefined>,
    getGlobalState('awsRegion') as Promise<string | undefined>,
    getGlobalState('awsUseCrossRegionInference') as Promise<boolean | undefined>,
    getGlobalState('awsBedrockUsePromptCache') as Promise<boolean | undefined>,
    getGlobalState('awsBedrockEndpoint') as Promise<string | undefined>,
    getGlobalState('awsProfile') as Promise<string | undefined>,
    getGlobalState('awsUseProfile') as Promise<boolean | undefined>,
    getGlobalState('awsBedrockCustomSelected') as Promise<boolean | undefined>,
    getGlobalState('awsBedrockCustomModelBaseId') as Promise<BedrockModelId | undefined>,
    //getGlobalState('vertexProjectId') as Promise<string | undefined>,
    //getGlobalState('vertexRegion') as Promise<string | undefined>,
    getGlobalState('openAiBaseUrl') as Promise<string | undefined>,
    getSecret('openAiApiKey') as Promise<string | undefined>,
    getGlobalState('openAiModelId') as Promise<string | undefined>,
    getGlobalState('openAiModelInfo') as Promise<Record<string, unknown> | undefined>,
    getSecret('openAiModelConfigs') as Promise<string | undefined>,
    //getGlobalState('openAiHeaders') as Promise<Record<string, string> | undefined>,
    getGlobalState('ollamaModelId') as Promise<string | undefined>,
    getGlobalState('ollamaBaseUrl') as Promise<string | undefined>,
    getGlobalState('ollamaApiOptionsCtxNum') as Promise<string | undefined>,
    //getGlobalState('lmStudioModelId') as Promise<string | undefined>,
    //getGlobalState('lmStudioBaseUrl') as Promise<string | undefined>,
    //getSecret('geminiApiKey') as Promise<string | undefined>,
    //getGlobalState('geminiBaseUrl') as Promise<string | undefined>,
    //getSecret('openAiNativeApiKey') as Promise<string | undefined>,
    getSecret('deepSeekApiKey') as Promise<string | undefined>,
    getSecret('anthropicApiKey') as Promise<string | undefined>,
    getGlobalState('anthropicBaseUrl') as Promise<string | undefined>,
    getGlobalState('anthropicModelId') as Promise<string | undefined>,
    getSecret('anthropicModelConfigs') as Promise<string | undefined>,
    //getSecret('requestyApiKey') as Promise<string | undefined>,
    //getGlobalState('requestyModelId') as Promise<string | undefined>,
    //getGlobalState('requestyModelInfo') as Promise<ModelInfo | undefined>,
    //getSecret('togetherApiKey') as Promise<string | undefined>,
    //getGlobalState('togetherModelId') as Promise<string | undefined>,
    //getSecret('qwenApiKey') as Promise<string | undefined>,
    //getSecret('doubaoApiKey') as Promise<string | undefined>,
    //getSecret('mistralApiKey') as Promise<string | undefined>,
    //getGlobalState('azureApiVersion') as Promise<string | undefined>,
    //getGlobalState('openRouterModelId') as Promise<string | undefined>,
    //getGlobalState('openRouterModelInfo') as Promise<ModelInfo | undefined>,
    //getGlobalState('openRouterProviderSorting') as Promise<string | undefined>,
    //getGlobalState('lastShownAnnouncementId') as Promise<string | undefined>,
    getGlobalState('customInstructions') as Promise<string | undefined>,
    getGlobalState('userRules') as Promise<Array<Rule> | undefined>,
    getGlobalState('autoApprovalSettings') as Promise<AutoApprovalSettings | undefined>,
    //getGlobalState('browserSettings') as Promise<BrowserSettings | undefined>,
    getGlobalState('chatSettings') as Promise<ChatSettings | undefined>,
    //getGlobalState('vsCodeLmModelSelector') as Promise<any | undefined>,
    getGlobalState('liteLlmBaseUrl') as Promise<string | undefined>,
    getGlobalState('liteLlmModelId') as Promise<string | undefined>,
    //getGlobalState('liteLlmModelInfo') as Promise<ModelInfo | undefined>,
    //getSecret('fireworksApiKey') as Promise<string | undefined>,
    //getGlobalState('fireworksModelId') as Promise<string | undefined>,
    //getGlobalState('fireworksModelMaxCompletionTokens') as Promise<number | undefined>,
    //getGlobalState('fireworksModelMaxTokens') as Promise<number | undefined>,
    getGlobalState('userInfo') as Promise<UserInfo | undefined>,
    getGlobalState('previousModeApiProvider') as Promise<ApiProvider | undefined>,
    getGlobalState('previousModeModelId') as Promise<string | undefined>,
    getGlobalState('previousModeModelInfo') as Promise<ModelInfo | undefined>,
    //getGlobalState('previousModeVsCodeLmModelSelector') as Promise<any | undefined>,
    getGlobalState('previousModeThinkingBudgetTokens') as Promise<number | undefined>,
    getGlobalState('previousModeReasoningEffort') as Promise<string | undefined>,
    getGlobalState('previousModeAwsBedrockCustomSelected') as Promise<boolean | undefined>,
    getGlobalState('previousModeAwsBedrockCustomModelBaseId') as Promise<BedrockModelId | undefined>,
    //getGlobalState('qwenApiLine') as Promise<string | undefined>,
    getSecret('liteLlmApiKey') as Promise<string | undefined>,
    getSecret('liteLlmModelConfigs') as Promise<string | undefined>,
    getGlobalState('telemetrySetting') as Promise<TelemetrySetting | undefined>,
    //getSecret('asksageApiKey') as Promise<string | undefined>,
    //getGlobalState('asksageApiUrl') as Promise<string | undefined>,
    //getSecret('xaiApiKey') as Promise<string | undefined>,
    getGlobalState('thinkingBudgetTokens') as Promise<number | undefined>,
    getGlobalState('reasoningEffort') as Promise<string | undefined>,
    getGlobalState('chatReasoningEffort') as Promise<string | undefined>,
    getGlobalState('chatFastMode') as Promise<boolean | undefined>,
    //getSecret('sambanovaApiKey') as Promise<string | undefined>,
    //getGlobalState('planActSeparateModelsSetting') as Promise<boolean | undefined>,
    getGlobalState('favoritedModelIds') as Promise<string[] | undefined>,
    getGlobalState('requestTimeoutMs') as Promise<number | undefined>,
    getGlobalState('shellIntegrationTimeout') as Promise<number | undefined>,
    getGlobalState('needProxy') as Promise<boolean | undefined>,
    getGlobalState('proxyConfig') as Promise<ApiConfiguration['proxyConfig'] | undefined>,
    getGlobalState('defaultBaseUrl') as Promise<string | undefined>,
    getGlobalState('defaultModelId') as Promise<string | undefined>,
    getSecret('defaultApiKey') as Promise<string | undefined>,
    getGlobalState('defaultModelInfoMap') as Promise<Record<string, { contextWindow?: number; maxTokens?: number }> | undefined>,
    getGlobalState('kbRerankConfig')
  ])

  let apiProvider: ApiProvider

  if (storedApiProvider) {
    apiProvider = storedApiProvider
  } else {
    // Either new user or legacy user that doesn't have the apiProvider stored in state
    // (If they're using OpenRouter or Bedrock, then apiProvider state will exist)
    apiProvider = 'bedrock'
    // if (apiKey) {
    //   apiProvider = 'anthropic'
    // } else {
    //   // New users should default to openrouter, since they've opted to use an API key instead of signing in
    //   apiProvider = 'openrouter'
    // }
  }

  const o3MiniReasoningEffort = 'medium'

  const mcpMarketplaceEnabled = true

  // Plan/Act separate models setting is a boolean indicating whether the user wants to use different models for plan and act. Existing users expect this to be enabled, while we want new users to opt in to this being disabled by default.
  // On win11 state sometimes initializes as empty string instead of undefined
  // let planActSeparateModelsSetting: boolean | undefined = undefined
  // if (planActSeparateModelsSettingRaw === true || planActSeparateModelsSettingRaw === false) {
  //   planActSeparateModelsSetting = planActSeparateModelsSettingRaw
  // } else {
  //   // default to true for existing users
  //   if (storedApiProvider) {
  //     planActSeparateModelsSetting = true
  //   } else {
  //     // default to false for new users
  //     planActSeparateModelsSetting = false
  //   }
  //   // this is a special case where it's a new state, but we want it to default to different values for existing and new users.
  //   // persist so next time state is retrieved it's set to the correct value.
  //   await updateGlobalState('planActSeparateModelsSetting', planActSeparateModelsSetting)
  // }

  const savedAutoApprovalSettings = autoApprovalSettings as Partial<AutoApprovalSettings> | undefined
  const resolvedAutoApprovalSettings: AutoApprovalSettings = {
    ...DEFAULT_AUTO_APPROVAL_SETTINGS,
    ...savedAutoApprovalSettings,
    actions: {
      ...DEFAULT_AUTO_APPROVAL_SETTINGS.actions,
      ...(savedAutoApprovalSettings?.actions || {})
    }
  }

  // Version 1 did not expose the desktop notification setting and defaulted it
  // to false. Upgrade those settings once so manual approval notifications are
  // enabled by default; later user changes are preserved.
  if (!savedAutoApprovalSettings || (savedAutoApprovalSettings.version || 1) < 3) {
    resolvedAutoApprovalSettings.version = 3
    resolvedAutoApprovalSettings.enableNotifications = true
    await updateGlobalState('autoApprovalSettings', resolvedAutoApprovalSettings)
  }

  const enterpriseModelConfigs =
    isEnterpriseDeployEnabled() && (await getGlobalState('enterpriseModelPluginActive')) ? await getGlobalState('enterpriseModelConfigs') : undefined

  return {
    apiConfiguration: {
      apiProvider,
      apiModelId,
      apiKey,
      //openRouterApiKey,
      awsAccessKey,
      awsSecretKey,
      awsSessionToken,
      awsRegion,
      awsUseCrossRegionInference,
      awsBedrockUsePromptCache,
      awsBedrockEndpoint,
      awsProfile,
      awsUseProfile,
      awsBedrockCustomSelected,
      awsBedrockCustomModelBaseId,
      //vertexProjectId,
      //vertexRegion,
      openAiBaseUrl,
      openAiApiKey,
      openAiModelId,
      openAiModelInfo,
      openAiModelConfigs: { ...parseModelEndpointConfigs(openAiModelConfigsRaw), ...getEnterpriseModelEndpoints(enterpriseModelConfigs, 'openai') },
      //openAiHeaders: openAiHeaders || {},
      ollamaModelId,
      ollamaBaseUrl,
      ollamaApiOptionsCtxNum,
      //lmStudioModelId,
      //lmStudioBaseUrl,
      //anthropicBaseUrl,
      //geminiApiKey,
      //geminiBaseUrl,
      //openAiNativeApiKey,
      deepSeekApiKey,
      anthropicApiKey,
      anthropicBaseUrl,
      anthropicModelId,
      anthropicModelConfigs: {
        ...parseModelEndpointConfigs(anthropicModelConfigsRaw),
        ...getEnterpriseModelEndpoints(enterpriseModelConfigs, 'anthropic')
      },
      //requestyApiKey,
      //requestyModelId,
      //requestyModelInfo,
      //togetherApiKey,
      //togetherModelId,
      //qwenApiKey,
      //qwenApiLine,
      //doubaoApiKey,
      //mistralApiKey,
      //azureApiVersion,
      //openRouterModelId,
      //openRouterModelInfo,
      //openRouterProviderSorting,
      //vsCodeLmModelSelector,
      o3MiniReasoningEffort,
      thinkingBudgetTokens,
      reasoningEffort,
      chatReasoningEffort,
      chatFastMode,
      liteLlmBaseUrl,
      liteLlmModelId,
      //liteLlmModelInfo,
      liteLlmApiKey,
      liteLlmModelConfigs: {
        ...parseModelEndpointConfigs(liteLlmModelConfigsRaw),
        ...getEnterpriseModelEndpoints(enterpriseModelConfigs, 'litellm')
      },
      //fireworksApiKey,
      //fireworksModelId,
      //fireworksModelMaxCompletionTokens,
      //fireworksModelMaxTokens,
      //asksageApiKey,
      //asksageApiUrl,
      //xaiApiKey,
      //sambanovaApiKey,
      favoritedModelIds,
      requestTimeoutMs,
      needProxy,
      proxyConfig,
      defaultBaseUrl,
      defaultModelId,
      defaultApiKey,
      defaultModelInfoMap
    },
    //lastShownAnnouncementId,
    customInstructions,
    userRules,
    autoApprovalSettings: resolvedAutoApprovalSettings,
    //browserSettings: { ...DEFAULT_BROWSER_SETTINGS, ...browserSettings }, // this will ensure that older versions of browserSettings (e.g. before remoteBrowserEnabled was added) are merged with the default values (false for remoteBrowserEnabled)
    chatSettings: chatSettings || DEFAULT_CHAT_SETTINGS,
    userInfo,
    previousModeApiProvider,
    previousModeModelId,
    previousModeModelInfo,
    //previousModeVsCodeLmModelSelector,
    previousModeThinkingBudgetTokens,
    previousModeReasoningEffort,
    previousModeAwsBedrockCustomSelected,
    previousModeAwsBedrockCustomModelBaseId,
    mcpMarketplaceEnabled,
    telemetrySetting: telemetrySetting || 'unset',
    //planActSeparateModelsSetting,
    shellIntegrationTimeout: shellIntegrationTimeout || 4000,
    kbRerankConfig
  }
}

export async function updateApiConfiguration(apiConfiguration: ApiConfiguration) {
  const {
    apiProvider,
    apiModelId,
    // apiKey,
    awsAccessKey,
    awsSecretKey,
    awsSessionToken,
    awsRegion,
    awsUseCrossRegionInference,
    awsBedrockUsePromptCache,
    awsBedrockEndpoint,
    awsProfile,
    awsUseProfile,
    //awsBedrockCustomSelected,
    //awsBedrockCustomModelBaseId,
    thinkingBudgetTokens,
    reasoningEffort,
    liteLlmBaseUrl,
    liteLlmModelId,
    liteLlmApiKey,
    favoritedModelIds,
    deepSeekApiKey,
    anthropicApiKey,
    anthropicBaseUrl,
    anthropicModelId,
    openAiBaseUrl,
    openAiApiKey,
    openAiModelId,
    openAiModelInfo,
    ollamaModelId,
    ollamaBaseUrl,
    ollamaApiOptionsCtxNum,
    defaultBaseUrl,
    defaultModelId,
    defaultApiKey
  } = apiConfiguration
  await updateGlobalState('apiProvider', apiProvider)
  await updateGlobalState('apiModelId', apiModelId)
  //await storeSecret('apiKey', apiKey)
  //await storeSecret('openRouterApiKey', openRouterApiKey)
  await storeSecret('awsAccessKey', awsAccessKey)
  await storeSecret('awsSecretKey', awsSecretKey)
  await storeSecret('awsSessionToken', awsSessionToken)
  await updateGlobalState('awsRegion', awsRegion)
  await updateGlobalState('awsUseCrossRegionInference', awsUseCrossRegionInference)
  await updateGlobalState('awsBedrockUsePromptCache', awsBedrockUsePromptCache)
  await updateGlobalState('awsBedrockEndpoint', awsBedrockEndpoint)
  await updateGlobalState('awsProfile', awsProfile)
  await updateGlobalState('awsUseProfile', awsUseProfile)
  //await updateGlobalState('awsBedrockCustomSelected', awsBedrockCustomSelected)
  //await updateGlobalState('awsBedrockCustomModelBaseId', awsBedrockCustomModelBaseId)
  //await updateGlobalState('vertexProjectId', vertexProjectId)
  //await updateGlobalState('vertexRegion', vertexRegion)
  await updateGlobalState('openAiBaseUrl', openAiBaseUrl)
  await storeSecret('openAiApiKey', openAiApiKey)
  await updateGlobalState('openAiModelId', openAiModelId)
  await updateGlobalState('openAiModelInfo', openAiModelInfo)
  //await updateGlobalState('openAiHeaders', openAiHeaders || {})
  await updateGlobalState('ollamaModelId', ollamaModelId)
  await updateGlobalState('ollamaBaseUrl', ollamaBaseUrl)
  await updateGlobalState('ollamaApiOptionsCtxNum', ollamaApiOptionsCtxNum)
  //await updateGlobalState('lmStudioModelId', lmStudioModelId)
  //await updateGlobalState('lmStudioBaseUrl', lmStudioBaseUrl)
  //await updateGlobalState('anthropicBaseUrl', anthropicBaseUrl)
  //await storeSecret('geminiApiKey', geminiApiKey)
  //await updateGlobalState('geminiBaseUrl', geminiBaseUrl)
  //await storeSecret('openAiNativeApiKey', openAiNativeApiKey)
  await storeSecret('deepSeekApiKey', deepSeekApiKey)
  await storeSecret('anthropicApiKey', anthropicApiKey)
  await updateGlobalState('anthropicBaseUrl', anthropicBaseUrl)
  await updateGlobalState('anthropicModelId', anthropicModelId)
  //await storeSecret('requestyApiKey', requestyApiKey)
  //await storeSecret('togetherApiKey', togetherApiKey)
  //await storeSecret('qwenApiKey', qwenApiKey)
  //await storeSecret('doubaoApiKey', doubaoApiKey)
  //await storeSecret('mistralApiKey', mistralApiKey)
  await storeSecret('liteLlmApiKey', liteLlmApiKey)
  //await storeSecret('xaiApiKey', xaiApiKey)
  //await updateGlobalState('azureApiVersion', azureApiVersion)
  //await updateGlobalState('openRouterModelId', openRouterModelId)
  //await updateGlobalState('openRouterModelInfo', openRouterModelInfo)
  //await updateGlobalState('openRouterProviderSorting', openRouterProviderSorting)
  //await updateGlobalState('vsCodeLmModelSelector', vsCodeLmModelSelector)
  await updateGlobalState('liteLlmBaseUrl', liteLlmBaseUrl)
  await updateGlobalState('liteLlmModelId', liteLlmModelId)
  //await updateGlobalState('liteLlmModelInfo', liteLlmModelInfo)
  //await updateGlobalState('qwenApiLine', qwenApiLine)
  //await updateGlobalState('requestyModelId', requestyModelId)
  //await updateGlobalState('requestyModelInfo', requestyModelInfo)
  //await updateGlobalState('togetherModelId', togetherModelId)
  //await storeSecret('asksageApiKey', asksageApiKey)
  //await updateGlobalState('asksageApiUrl', asksageApiUrl)
  await updateGlobalState('thinkingBudgetTokens', thinkingBudgetTokens)
  await updateGlobalState('reasoningEffort', reasoningEffort)
  //await storeSecret('sambanovaApiKey', sambanovaApiKey)
  await updateGlobalState('favoritedModelIds', favoritedModelIds)
  await updateGlobalState('requestTimeoutMs', apiConfiguration.requestTimeoutMs)
  await updateGlobalState('needProxy', apiConfiguration.needProxy)
  await updateGlobalState('proxyConfig', apiConfiguration.proxyConfig)
  await updateGlobalState('defaultBaseUrl', defaultBaseUrl)
  await updateGlobalState('defaultModelId', defaultModelId)
  await storeSecret('defaultApiKey', defaultApiKey)
}

export async function resetExtensionState() {
  if (storageContext.globalState.keys) {
    const globalKeys = await storageContext.globalState.keys()
    for (const key of globalKeys) {
      await storageContext.globalState.update(key, undefined)
    }
  }
  const secretKeys: SecretKey[] = [
    'apiKey',
    'openRouterApiKey',
    'awsAccessKey',
    'awsSecretKey',
    'awsSessionToken',
    'openAiApiKey',
    'openAiModelConfigs',
    'geminiApiKey',
    'openAiNativeApiKey',
    'deepSeekApiKey',
    'anthropicApiKey',
    'anthropicModelConfigs',
    'requestyApiKey',
    'togetherApiKey',
    'qwenApiKey',
    'doubaoApiKey',
    'mistralApiKey',
    'liteLlmApiKey',
    'liteLlmModelConfigs',
    'fireworksApiKey',
    'asksageApiKey',
    'xaiApiKey',
    'sambanovaApiKey',
    'defaultApiKey'
  ]
  for (const key of secretKeys) {
    await storageContext.secrets.delete(key)
  }

  if (storageContext.workspaceState.keys) {
    const workspaceKeys = await storageContext.workspaceState.keys()
    for (const key of workspaceKeys) {
      await storageContext.workspaceState.update(key, undefined)
    }
  }
}

export async function getUserId(): Promise<any> {
  const userInfo = getUserInfo()
  if (userInfo && userInfo.uid) {
    return userInfo.uid
  } else {
    return null
  }
}

export async function getUserConfig(): Promise<any> {
  const store = userConfigStore()
  // Return the actual config object from the getter
  // Clone the object to avoid serialization issues when passing to main process
  const config = JSON.parse(JSON.stringify(store.getUserConfig))
  // The main process looks translations up by locale, so hand it the locale in
  // use instead of the "follow system" sentinel.
  config.language = resolveAppliedLanguage(config.language)
  return config
}
