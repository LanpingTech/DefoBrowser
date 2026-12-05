// 数据去向记录。
//
// 目的：让用户看得清"这次提问到底把什么发给了谁"。
// 原则：
//   1. 只写本机文件，不上传、不统计使用指标。
//   2. 不记录提示词原文，只记模型、来源清单和 token 估算——
//      提示词里可能含网页正文，原文落盘等于把页面内容复制一份。
//   3. 保留最近有限条数，可随时清空。

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export const MAX_DATA_FLOW_RECORDS = 200
export const MAX_SOURCE_ITEMS = 20
const STORE_VERSION = 1

// 粗略的 token 估算：中日韩字符按 1 个 token，其余按 4 字符 1 个 token。
export function estimateTokens(value) {
  const text = String(value ?? '')
  if (!text) return 0
  let cjk = 0
  let other = 0
  for (const char of text) {
    const code = char.codePointAt(0)
    if (code >= 0x2e80 && code <= 0x9fff) cjk += 1
    else if (code >= 0xf900 && code <= 0xfaff) cjk += 1
    else other += 1
  }
  return Math.max(1, Math.ceil(cjk + other / 4))
}

function clean(value, limit = 200) {
  return String(value ?? '').trim().slice(0, limit)
}

// 只留来源的标题和地址，不留正文片段。
export function normalizeSources(value) {
  const list = Array.isArray(value) ? value : []
  const seen = new Set()
  const out = []
  for (const item of list.slice(0, MAX_SOURCE_ITEMS)) {
    const title = clean(item?.title ?? item?.name ?? '', 120)
    const url = clean(item?.url ?? '', 300)
    const kind = clean(item?.kind ?? item?.type ?? '', 20)
    const key = `${kind}|${url}|${title}`
    if (!key.replace(/\|/g, '')) continue
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ title, url, kind })
  }
  return out
}

export function isLocalProvider(value) {
  const text = clean(value, 200).toLowerCase()
  if (!text) return false
  if (text.includes('localhost') || text.includes('127.0.0.1') || text.includes('::1') || text.includes('0.0.0.0')) return true
  if (text.includes('ollama') || text.includes('lmstudio') || text.includes('lm-studio')) return true
  return false
}

export class DataFlowLog {
  constructor(file = '') {
    this.file = String(file ?? '')
    this.records = []
    this.load()
  }

  load() {
    this.records = []
    if (!this.file || !existsSync(this.file)) return 0
    try {
      const value = JSON.parse(readFileSync(this.file, 'utf8'))
      const list = Array.isArray(value?.records) ? value.records : []
      for (const raw of list.slice(-MAX_DATA_FLOW_RECORDS)) {
        const record = reviveRecord(raw)
        if (record) this.records.push(record)
      }
    } catch {
      this.records = []
    }
    return this.records.length
  }

  persist() {
    if (!this.file) return false
    const payload = `${JSON.stringify({ version: STORE_VERSION, records: this.records }, null, 2)}\n`
    try {
      mkdirSync(dirname(this.file), { recursive: true })
      const temp = `${this.file}.tmp`
      writeFileSync(temp, payload, 'utf8')
      renameSync(temp, this.file)
      return true
    } catch {
      try {
        writeFileSync(this.file, payload, 'utf8')
        return true
      } catch {
        return false
      }
    }
  }

  record({
    model,
    provider,
    baseURL,
    local,
    sources,
    promptTokens,
    answerTokens,
    sessionId,
    note,
  } = {}) {
    const modelName = clean(model, 120)
    const providerName = clean(provider, 120)
    const url = clean(baseURL, 300)
    const entry = {
      at: new Date().toISOString(),
      model: modelName,
      provider: providerName,
      baseURL: url,
      local: typeof local === 'boolean' ? local : isLocalProvider(url) || isLocalProvider(providerName),
      sources: normalizeSources(sources),
      promptTokens: Number.isFinite(Number(promptTokens)) ? Math.max(0, Math.round(Number(promptTokens))) : 0,
      answerTokens: Number.isFinite(Number(answerTokens)) ? Math.max(0, Math.round(Number(answerTokens))) : 0,
      sessionId: clean(sessionId, 80),
      note: clean(note, 200),
    }
    this.records.push(entry)
    if (this.records.length > MAX_DATA_FLOW_RECORDS) {
      this.records.splice(0, this.records.length - MAX_DATA_FLOW_RECORDS)
    }
    this.persist()
    return entry
  }

  list({ limit = 50 } = {}) {
    const count = Math.max(1, Math.min(MAX_DATA_FLOW_RECORDS, Number(limit) || 50))
    return this.records.slice(-count).reverse().map(entry => ({ ...entry, sources: entry.sources.map(item => ({ ...item })) }))
  }

  latest() {
    const entry = this.records[this.records.length - 1]
    return entry ? { ...entry, sources: entry.sources.map(item => ({ ...item })) } : undefined
  }

  clear() {
    const removed = this.records.length
    this.records = []
    if (removed > 0) this.persist()
    return removed
  }

  // 汇总：总提问数、本地/远端各多少、token 合计。
  summary() {
    const local = this.records.filter(entry => entry.local).length
    const promptTokens = this.records.reduce((sum, entry) => sum + entry.promptTokens, 0)
    const answerTokens = this.records.reduce((sum, entry) => sum + entry.answerTokens, 0)
    const providers = [...new Set(this.records.map(entry => entry.provider || entry.model).filter(Boolean))]
    return {
      total: this.records.length,
      local,
      remote: this.records.length - local,
      promptTokens,
      answerTokens,
      providers,
    }
  }

  // 导出成 JSON 或 CSV。CSV 一行一条来源，方便用表格软件核对。
  toText(format = 'json') {
    const kind = String(format ?? 'json').toLowerCase()
    if (kind === 'csv') return this.toCSV()
    return `${JSON.stringify({
      version: STORE_VERSION,
      exportedAt: new Date().toISOString(),
      summary: this.summary(),
      records: this.list({ limit: MAX_DATA_FLOW_RECORDS }),
    }, null, 2)}\n`
  }

  toCSV() {
    const escape = value => {
      const text = String(value ?? '')
      return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
    }
    const rows = [['at', 'model', 'provider', 'local', 'promptTokens', 'answerTokens', 'sourceTitle', 'sourceURL', 'sourceKind']]
    for (const entry of this.records) {
      const sources = entry.sources.length > 0 ? entry.sources : [{}]
      for (const source of sources) {
        rows.push([
          entry.at,
          entry.model,
          entry.provider,
          entry.local ? 'local' : 'remote',
          entry.promptTokens,
          entry.answerTokens,
          source.title ?? '',
          source.url ?? '',
          source.kind ?? '',
        ])
      }
    }
    return `${rows.map(row => row.map(escape).join(',')).join('\n')}\n`
  }
}

function reviveRecord(raw) {
  if (!raw || typeof raw !== 'object') return null
  const at = clean(raw.at, 40)
  const model = clean(raw.model, 120)
  if (!at || !model) return null
  return {
    at,
    model,
    provider: clean(raw.provider, 120),
    baseURL: clean(raw.baseURL, 300),
    local: raw.local === true,
    sources: normalizeSources(raw.sources),
    promptTokens: Number(raw.promptTokens) || 0,
    answerTokens: Number(raw.answerTokens) || 0,
    sessionId: clean(raw.sessionId, 80),
    note: clean(raw.note, 200),
  }
}
