// 本地模型探测。
//
// 只探测本机回环地址上的 Ollama 和 LM Studio，不发任何外网请求。
// 探测失败不算错误——用户仍然可以手动填写 Base URL。

export const LOCAL_MODEL_TARGETS = [
  {
    id: 'ollama',
    label: 'Ollama',
    provider: 'http://127.0.0.1:11434',
    openaiURL: 'http://127.0.0.1:11434/v1/models',
    tagsURL: 'http://127.0.0.1:11434/api/tags',
    hint: '安装 Ollama 并 ollama pull 一个模型后即可使用',
  },
  {
    id: 'lmstudio',
    label: 'LM Studio',
    provider: 'http://127.0.0.1:1234',
    openaiURL: 'http://127.0.0.1:1234/v1/models',
    tagsURL: '',
    hint: '在 LM Studio 的 Local Server 里加载模型后即可使用',
  },
]

export const LOCAL_DISCOVERY_TIMEOUT_MS = 2500

function text(value) {
  return String(value ?? '').trim()
}

// 把各家返回的模型列表统一成 { id, name }。
export function normalizeLocalModels(payload) {
  const list = Array.isArray(payload?.data) ? payload.data : []
  if (list.length > 0) {
    return list
      .map(item => {
        const id = text(item?.id)
        if (!id) return null
        return { id, name: text(item?.name) || id }
      })
      .filter(Boolean)
  }
  const models = Array.isArray(payload?.models) ? payload.models : []
  return models
    .map(item => {
      const id = text(item?.name) || text(item?.model)
      if (!id) return null
      return { id, name: text(item?.name) || id }
    })
    .filter(Boolean)
}

// 只接受回环地址，避免把探测请求发到外网。
export function isLoopbackURL(value) {
  const raw = text(value)
  if (!raw) return false
  try {
    const url = new URL(raw)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false
    const host = url.hostname.toLowerCase()
    return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]'
  } catch {
    return false
  }
}

async function fetchJSON(url, { fetchImpl, timeoutMs }) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetchImpl(url, { signal: controller.signal })
    if (!response?.ok) return { ok: false, error: `HTTP ${response?.status ?? '未知'}` }
    const payload = await response.json()
    return { ok: true, payload }
  } catch (error) {
    const message = String(error?.message || error)
    if (error?.name === 'AbortError') return { ok: false, error: '连接超时' }
    return { ok: false, error: message.includes('fetch failed') ? '未检测到本地服务' : message }
  } finally {
    clearTimeout(timer)
  }
}

// 逐个探测目标，任何一个失败都只影响它自己。
export async function discoverLocalModels({
  fetchImpl = globalThis.fetch,
  timeoutMs = LOCAL_DISCOVERY_TIMEOUT_MS,
  targets = LOCAL_MODEL_TARGETS,
} = {}) {
  if (typeof fetchImpl !== 'function') {
    return { targets: [], anyAvailable: false }
  }
  const results = []
  for (const target of targets) {
    const urls = [target.openaiURL, target.tagsURL].filter(url => url && isLoopbackURL(url))
    let models = []
    let ok = false
    let error = ''
    for (const url of urls) {
      const result = await fetchJSON(url, { fetchImpl, timeoutMs })
      if (result.ok) {
        const list = normalizeLocalModels(result.payload)
        if (list.length > 0) {
          models = list
          ok = true
          break
        }
        // 通了但没有模型：算探测成功，只是暂时没装模型。
        ok = true
        continue
      }
      error = result.error
    }
    results.push({
      id: target.id,
      label: target.label,
      provider: target.provider,
      hint: target.hint,
      available: ok,
      models,
      ...(ok ? {} : { error: error || '未检测到本地服务' }),
    })
  }
  return {
    targets: results,
    anyAvailable: results.some(item => item.available),
  }
}

// 把探测结果并进预设目录：本地预设的模型列表用实际探测到的替换。
export function mergeDiscoveredModels(presets, discovery) {
  const list = Array.isArray(presets) ? presets : []
  const targets = new Map((discovery?.targets ?? []).map(item => [item.id, item]))
  return list.map(preset => {
    if (!preset.discover) return preset
    const found = targets.get(preset.discover)
    if (!found?.available) {
      return { ...preset, available: false, models: preset.models ?? [] }
    }
    return {
      ...preset,
      available: true,
      providerURL: found.provider,
      models: found.models.length > 0 ? found.models : (preset.models ?? []),
    }
  })
}
