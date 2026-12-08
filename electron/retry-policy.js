const RETRY_SAFE_TOOLS = new Set([
  'browser_open',
  'browser_back',
  'browser_forward',
  'browser_reload',
  'browser_stop',
  'browser_wait_for',
  'browser_assert',
  'browser_snapshot',
  'browser_content',
  'browser_list_tabs',
  'browser_list_tasks',
  'browser_console',
  'browser_network',
])

const RETRYABLE_CODES = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ECONNABORTED',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EPIPE',
  'ERR_NETWORK',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
  'UND_ERR_SOCKET',
])

const RETRYABLE_MESSAGE = /(?:net::ERR_|ERR_(?:NETWORK|CONNECTION|TIMED_OUT)|timed?\s*out|timeout|socket hang up|fetch failed|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|network\s*(?:error|unavailable))/i

export function isRetrySafeTool(tool) {
  return RETRY_SAFE_TOOLS.has(String(tool ?? ''))
}

export function isRetryableError(error) {
  if (!error) return false
  const code = String(error.code ?? error.cause?.code ?? '').toUpperCase()
  if (RETRYABLE_CODES.has(code)) return true
  const name = String(error.name ?? '')
  if (name === 'TimeoutError' || name === 'AbortError') return true
  return RETRYABLE_MESSAGE.test(String(error.message ?? error))
}

export function retryDelay(attempt, { baseMs = 400, maxMs = 5000 } = {}) {
  const value = Math.max(0, Number(attempt) || 0)
  return Math.min(Math.max(0, Number(maxMs) || 0), Math.max(0, Number(baseMs) || 0) * (2 ** value))
}

// 只重试幂等/只读类工具；下载、提交、上传、点击等一律不自动重试，
// 避免在“请求已发出、响应超时”的情况下重复产生副作用。
export async function withRetry(task, {
  tool,
  maxRetries = 2,
  baseMs = 400,
  maxMs = 5000,
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)),
  onRetry,
} = {}) {
  if (!isRetrySafeTool(tool)) {
    return { value: await task(0), attempts: 1, retried: false }
  }
  const limit = Math.max(0, Math.min(5, Number(maxRetries) || 0))
  let attempt = 0
  for (;;) {
    try {
      return { value: await task(attempt), attempts: attempt + 1, retried: attempt > 0 }
    } catch (error) {
      if (attempt >= limit || !isRetryableError(error)) throw error
      try { onRetry?.({ attempt: attempt + 1, error, tool: String(tool ?? '') }) } catch {}
      await sleep(retryDelay(attempt, { baseMs, maxMs }))
      attempt += 1
    }
  }
}