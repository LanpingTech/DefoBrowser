// 模型连通性测试。
//
// 目的：让用户填完 Base URL 和 Key 之后能立刻知道"能不能用、为什么不能用"。
// 规则：只发一个尽量轻量的请求，不发对话内容，不消耗对话额度。

export const CONNECTION_TEST_TIMEOUT_MS = 12000

// 不同协议的探测端点和鉴权方式。
export function connectionProbe(protocol, baseURL) {
  const base = String(baseURL ?? '').trim().replace(/\/+$/, '')
  switch (String(protocol ?? '')) {
    case 'anthropic-messages':
      return { url: `${base}/v1/models`, method: 'GET', auth: 'x-api-key', version: true }
    case 'google-generative-ai':
      return { url: `${base}/v1beta/models`, method: 'GET', auth: 'query', version: false }
    case 'openai-responses':
    case 'openai-completions':
    default:
      return { url: `${base}/models`, method: 'GET', auth: 'bearer', version: false }
  }
}

// 把报错翻译成用户看得懂的话。
export function explainConnectionError(error, { status, body } = {}) {
  const raw = String(error?.message || error || '').trim()
  const text = typeof body === 'string' ? body : JSON.stringify(body ?? '')
  if (status === 401 || status === 403) {
    return { code: 'unauthorized', message: 'API Key 无效或没有该模型的权限，请检查密钥是否填对、是否已开通该模型' }
  }
  if (status === 404) {
    return { code: 'not-found', message: '地址不存在，请检查 Base URL 是否填全（多数服务需要带 /v1 后缀）' }
  }
  if (status === 429) {
    return { code: 'rate-limited', message: '请求过于频繁或额度用尽，请稍后再试' }
  }
  if (status === 400) {
    return { code: 'bad-request', message: `请求被拒绝：${text.slice(0, 160) || '参数不被该服务接受'}` }
  }
  if (status === 500 || status === 502 || status === 503) {
    return { code: 'server-error', message: '服务端暂时不可用，稍后重试或换一家服务商' }
  }
  if (error?.name === 'AbortError' || /abort|timeout|timed out/i.test(raw)) {
    return { code: 'timeout', message: '连接超时，请检查网络、代理和 Base URL' }
  }
  if (/fetch failed|ENOTFOUND|EHOSTUNREACH|ECONNREFUSED|ETIMEDOUT/i.test(raw)) {
    return { code: 'unreachable', message: '连不上这个地址，请检查 Base URL、网络和代理设置' }
  }
  if (/certificate|SSL|TLS/i.test(raw)) {
    return { code: 'tls', message: 'HTTPS 证书校验失败，可能是代理拦截了该连接' }
  }
  return { code: 'unknown', message: raw.slice(0, 200) || '连接失败，未知原因' }
}

function buildUrl(probe, apiKey) {
  if (probe.auth === 'query') {
    const url = new URL(probe.url)
    if (apiKey) url.searchParams.set('key', apiKey)
    return url.toString()
  }
  return probe.url
}

export async function testModelConnection({
  protocol,
  baseURL,
  apiKey = '',
  fetchImpl = globalThis.fetch,
  timeoutMs = CONNECTION_TEST_TIMEOUT_MS,
} = {}) {
  const base = String(baseURL ?? '').trim()
  if (!base) return { ok: false, code: 'missing-base-url', message: '请先填写 Base URL' }
  let parsed
  try {
    parsed = new URL(base)
  } catch {
    return { ok: false, code: 'bad-base-url', message: 'Base URL 不是有效的网址' }
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, code: 'bad-base-url', message: 'Base URL 必须以 http:// 或 https:// 开头' }
  }
  if (typeof fetchImpl !== 'function') {
    return { ok: false, code: 'no-fetch', message: '当前环境无法发起网络请求' }
  }
  const probe = connectionProbe(protocol, base)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const headers = { accept: 'application/json' }
    if (probe.auth === 'bearer' && apiKey) headers.authorization = `Bearer ${apiKey}`
    if (probe.auth === 'x-api-key' && apiKey) headers['x-api-key'] = apiKey
    if (probe.version) headers['anthropic-version'] = '2023-06-01'
    const response = await fetchImpl(buildUrl(probe, apiKey), { method: probe.method, headers, signal: controller.signal })
    let body = ''
    try {
      body = await response.text()
    } catch {}
    if (!response.ok) {
      const explained = explainConnectionError(null, { status: response.status, body })
      return { ok: false, ...explained, status: response.status }
    }
    let models = []
    try {
      const parsedBody = JSON.parse(body)
      const list = Array.isArray(parsedBody?.data) ? parsedBody.data : (Array.isArray(parsedBody?.models) ? parsedBody.models : [])
      models = list
        .map(item => String(item?.id ?? item?.name ?? '').trim())
        .filter(Boolean)
        .slice(0, 20)
    } catch {}
    return { ok: true, code: 'ok', message: '连接正常', status: response.status, models }
  } catch (error) {
    const explained = explainConnectionError(error)
    return { ok: false, ...explained }
  } finally {
    clearTimeout(timer)
  }
}
