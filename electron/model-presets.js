// 模型预设目录。
//
// 目标：让新用户不查文档、不手填 Base URL，就能选一个能跑起来的提供商。
// 这里是纯数据 + 纯映射，不做任何网络请求，方便单测覆盖。

export const MODEL_PRESET_CATALOG_VERSION = 1

// 与 electron/main.js 的 MODEL_PROTOCOLS 保持一致。
export const PRESET_PROTOCOLS = ['openai-completions', 'openai-responses', 'anthropic-messages', 'google-generative-ai']

// 每个预设：点一下就能填出一份 provider 配置。
export const MODEL_PRESETS = [
  {
    id: 'deepseek',
    label: 'DeepSeek',
    vendor: 'DeepSeek',
    api: 'openai-completions',
    baseURL: 'https://api.deepseek.com/v1',
    keyHint: '在 platform.deepseek.com 控制台创建 API Key',
    docsURL: 'https://platform.deepseek.com/api-docs/',
    local: false,
    models: [
      { id: 'deepseek-chat', name: 'DeepSeek Chat' },
      { id: 'deepseek-reasoner', name: 'DeepSeek Reasoner' },
    ],
    defaultModel: 'deepseek-chat',
    note: '国内直连，无需代理',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    vendor: 'OpenAI',
    api: 'openai-completions',
    baseURL: 'https://api.openai.com/v1',
    keyHint: '在 platform.openai.com 的 API keys 页面创建',
    docsURL: 'https://platform.openai.com/docs/api-reference/models',
    local: false,
    models: [
      { id: 'gpt-4o-mini', name: 'GPT-4o mini' },
      { id: 'gpt-4o', name: 'GPT-4o' },
    ],
    defaultModel: 'gpt-4o-mini',
    note: '国内直连通常需要代理',
  },
  {
    id: 'anthropic',
    label: 'Anthropic',
    vendor: 'Anthropic',
    api: 'anthropic-messages',
    baseURL: 'https://api.anthropic.com',
    keyHint: '在 console.anthropic.com 的 API keys 页面创建',
    docsURL: 'https://docs.anthropic.com/en/docs/about-claude/models',
    local: false,
    models: [
      { id: 'claude-sonnet-4-5', name: 'Claude Sonnet 4.5' },
      { id: 'claude-haiku-4-5', name: 'Claude Haiku 4.5' },
    ],
    defaultModel: 'claude-sonnet-4-5',
    note: '国内直连通常需要代理',
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    vendor: 'Google',
    api: 'google-generative-ai',
    baseURL: 'https://generativelanguage.googleapis.com',
    keyHint: '在 aistudio.google.com 的 API keys 页面创建',
    docsURL: 'https://ai.google.dev/gemini-api/docs/models',
    local: false,
    models: [
      { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash' },
      { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro' },
    ],
    defaultModel: 'gemini-2.5-flash',
    note: 'Google Generative AI 协议必须填写 API Key',
  },
  {
    id: 'ollama',
    label: 'Ollama（本地）',
    vendor: '本地',
    api: 'openai-completions',
    baseURL: 'http://127.0.0.1:11434/v1',
    keyHint: '本地模型不需要 API Key，留空即可',
    docsURL: 'https://ollama.com/library',
    local: true,
    models: [
      { id: 'qwen2.5:7b', name: 'Qwen2.5 7B' },
      { id: 'llama3.1:8b', name: 'Llama 3.1 8B' },
    ],
    defaultModel: 'qwen2.5:7b',
    note: '数据不出本机；先跑 ollama pull 拉取模型',
    discover: 'ollama',
  },
  {
    id: 'lmstudio',
    label: 'LM Studio（本地）',
    vendor: '本地',
    api: 'openai-completions',
    baseURL: 'http://127.0.0.1:1234/v1',
    keyHint: '本地模型不需要 API Key，留空即可',
    docsURL: 'https://lmstudio.ai/docs/app/api/endpoints/openai',
    local: true,
    models: [],
    defaultModel: '',
    note: '在 LM Studio 里加载模型后自动列出',
    discover: 'lmstudio',
  },
]

const PRESET_IDS = new Set(MODEL_PRESETS.map(preset => preset.id))

export function isModelPresetId(value) {
  return PRESET_IDS.has(String(value ?? '').trim())
}

export function findModelPreset(id) {
  const key = String(id ?? '').trim()
  return MODEL_PRESETS.find(preset => preset.id === key)
}

// 预设 → provider 配置骨架。models 为空时（本地模型）不预设，由探测结果填。
export function presetToProvider(presetId, { models, route } = {}) {
  const preset = findModelPreset(presetId)
  if (!preset) throw new Error(`未知的模型预设：${String(presetId ?? '')}`)
  const list = Array.isArray(models) && models.length > 0
    ? models.map(model => (typeof model === 'string'
      ? { id: model, name: model }
      : { id: String(model?.id ?? '').trim(), name: String(model?.name ?? '').trim() || String(model?.id ?? '').trim() }))
      .filter(model => model.id)
    : preset.models.map(model => ({ ...model }))
  return {
    route: String(route ?? preset.id).trim(),
    displayName: preset.label,
    api: preset.api,
    baseURL: preset.baseURL,
    models: list,
    local: preset.local === true,
    needsKey: preset.local !== true,
  }
}

// 预设列表给界面用：不下发 keyHint 以外的东西，也不带任何凭据。
export function listModelPresets() {
  return MODEL_PRESETS.map(preset => ({
    id: preset.id,
    label: preset.label,
    vendor: preset.vendor,
    api: preset.api,
    baseURL: preset.baseURL,
    keyHint: preset.keyHint,
    docsURL: preset.docsURL,
    local: preset.local === true,
    models: preset.models.map(model => ({ ...model })),
    defaultModel: preset.defaultModel,
    note: preset.note,
    discover: preset.discover ?? '',
  }))
}

// 预设里的模型是否还在（本地模型可能已经被删）。
export function presetModelExists(presetId, modelId) {
  const preset = findModelPreset(presetId)
  if (!preset) return false
  const key = String(modelId ?? '').trim()
  return preset.models.some(model => model.id === key)
}
