import { redactSensitive } from './log-redact.js'

const MAX_EVENTS = 100
const SENSITIVE_PATTERNS = [
  /Bearer\s+[A-Za-z0-9._~+/=-]+/gi,
  /(?:cookie|set-cookie|authorization)\s*[:=]\s*[^\n;]+/gi,
  /(?:api[_-]?key|access[_-]?token|refresh[_-]?token|secret|password|passwd|token)\s*[:=]\s*["']?[^\s"',;]+/gi,
]

function redactText(value, max = 500) {
  let text = redactSensitive(String(value ?? ''))
  for (const pattern of SENSITIVE_PATTERNS) text = text.replace(pattern, '[已脱敏]')
  return text.slice(0, max)
}

function normalizeConsole(entry) {
  return {
    at: redactText(entry?.at, 40),
    level: redactText(entry?.level, 20) || 'log',
    text: redactText(entry?.text, 500),
  }
}

function compactUrl(value) {
  const text = redactText(value, 500)
  if (/^data:/i.test(text)) return `${text.slice(0, 32)}…`
  return text.slice(0, 300)
}

function normalizeNetwork(entry) {
  return {
    at: redactText(entry?.at, 40),
    method: redactText(entry?.method, 10),
    status: Number(entry?.status) || 0,
    url: compactUrl(entry?.url),
    ...(Number(entry?.durationMs) >= 0 ? { durationMs: Number(entry.durationMs) } : {}),
  }
}

export function buildDiagnosticsReport({
  appVersion = '',
  page = {},
  consoleEvents = [],
  networkEvents = [],
  worker = {},
  indexes = [],
  memory = {},
  at = new Date().toISOString(),
} = {}) {
  return {
    version: String(appVersion ?? ''),
    at,
    page: {
      title: redactText(page.title, 200),
      url: redactText(page.url, 500),
      viewId: redactText(page.viewId, 120),
      kind: redactText(page.kind, 20),
    },
    console: (Array.isArray(consoleEvents) ? consoleEvents : []).slice(-MAX_EVENTS).map(normalizeConsole),
    network: (Array.isArray(networkEvents) ? networkEvents : []).slice(-MAX_EVENTS).map(normalizeNetwork),
    worker: {
      running: worker?.running === true,
      error: redactText(worker?.error, 300),
      requests: Number(worker?.requests) || 0,
      failures: Number(worker?.failures) || 0,
      fallbacks: Number(worker?.fallbacks) || 0,
      lastMs: Number(worker?.lastMs) || 0,
    },
    indexes: (Array.isArray(indexes) ? indexes : []).map(item => ({
      name: redactText(item?.name, 80),
      bytes: Number(item?.bytes) || 0,
      exists: item?.exists === true,
    })),
    memory: {
      rss: Number(memory?.rss) || 0,
      heapUsed: Number(memory?.heapUsed) || 0,
      heapTotal: Number(memory?.heapTotal) || 0,
    },
  }
}

// 导出前最后一道闸：报告里仍命中 Bearer/Cookie/密钥样式就拒绝导出。
export function findSensitiveLeaks(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value ?? {})
  const hits = []
  const probes = [
    ['Bearer', /Bearer\s+[A-Za-z0-9._~+/=-]+/i],
    ['Cookie', /(?:cookie|set-cookie)\s*[:=]/i],
    ['Authorization', /authorization\s*[:=]/i],
    ['密钥', /(?:api[_-]?key|access[_-]?token|refresh[_-]?token|secret|password)\s*[:=]/i],
  ]
  for (const [name, pattern] of probes) {
    if (pattern.test(text)) hits.push(name)
  }
  return hits
}

export function diagnosticsText(report) {
  return `${JSON.stringify(report, null, 2)}\n`
}