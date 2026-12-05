import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const STORE_VERSION = 1
const MAX_SESSIONS = 200
const MAX_ID_CHARS = 200

export const EMPTY_MODEL_CATALOG_MESSAGE = '暂无可用模型，请先在设置中配置提供商'

function text(value, limit = MAX_ID_CHARS) {
  return String(value ?? '').trim().slice(0, limit)
}

export function normalizeModelSelection(value) {
  const provider = text(value?.provider)
  const model = text(value?.model)
  if (!provider || !model) return undefined
  return { provider, model }
}

// 本机模型：地址指向回环，或提供商名字里带 Ollama / LM Studio。
export function isLocalModelURL(value) {
  const raw = text(value).toLowerCase()
  if (!raw) return false
  if (raw.includes('localhost') || raw.includes('127.0.0.1') || raw.includes('::1')) return true
  if (raw.includes('ollama') || raw.includes('lmstudio') || raw.includes('lm-studio')) return true
  return false
}

export function normalizeModelCatalog(raw) {
  const groups = []
  const seenProviders = new Set()
  for (const group of Array.isArray(raw?.groups) ? raw.groups : []) {
    const id = text(group?.id)
    if (!id || seenProviders.has(id)) continue
    const models = []
    const seenModels = new Set()
    for (const model of Array.isArray(group?.models) ? group.models : []) {
      const modelId = text(model?.id)
      if (!modelId || seenModels.has(modelId)) continue
      seenModels.add(modelId)
      models.push({ id: modelId, name: text(model?.name) || modelId })
    }
    if (models.length === 0) continue
    seenProviders.add(id)
    groups.push({
      id,
      name: text(group?.name) || id,
      // baseURL 用来判断这次请求是发到本机还是外网。
      baseURL: text(group?.baseURL),
      local: isLocalModelURL(text(group?.baseURL) || text(group?.name) || id),
      models,
    })
  }
  const failures = (Array.isArray(raw?.failures) ? raw.failures : [])
    .map(failure => ({
      id: text(failure?.id),
      name: text(failure?.name) || text(failure?.id),
      message: text(failure?.message, 500),
    }))
    .filter(failure => failure.id)
  return {
    groups,
    failures,
    defaultSelection: normalizeModelSelection(raw?.default),
    empty: groups.length === 0,
  }
}

export function hasModel(catalog, selection) {
  const normalized = normalizeModelSelection(selection)
  if (!normalized) return false
  const group = (catalog?.groups ?? []).find(item => item.id === normalized.provider)
  return Boolean(group?.models?.some(model => model.id === normalized.model))
}

export function resolveModelSelection(catalog, saved) {
  const savedSelection = normalizeModelSelection(saved)
  if (savedSelection && hasModel(catalog, savedSelection)) {
    return { selection: savedSelection, source: 'saved' }
  }
  const defaultSelection = normalizeModelSelection(catalog?.defaultSelection)
  if (defaultSelection && hasModel(catalog, defaultSelection)) {
    return { selection: defaultSelection, source: 'default' }
  }
  const group = (catalog?.groups ?? []).find(item => item.models?.length > 0)
  if (group) {
    return { selection: { provider: group.id, model: group.models[0].id }, source: 'first' }
  }
  return { selection: undefined, source: 'none' }
}

export function modelSelectionValue(selection) {
  const normalized = normalizeModelSelection(selection)
  return normalized ? JSON.stringify([normalized.provider, normalized.model]) : ''
}

export function parseModelSelectionValue(value) {
  try {
    const parts = JSON.parse(String(value ?? ''))
    if (!Array.isArray(parts) || parts.length !== 2) return undefined
    return normalizeModelSelection({ provider: parts[0], model: parts[1] })
  } catch {
    return undefined
  }
}

export function describeModelCatalog(catalog) {
  if (!catalog || catalog.empty) return EMPTY_MODEL_CATALOG_MESSAGE
  if (catalog.failures?.length > 0) {
    return `${catalog.failures.length} 个提供商不可用：${catalog.failures.map(item => item.name).slice(0, 3).join('、')}`
  }
  return ''
}

export class SessionModelStore {
  constructor(file) {
    this.file = String(file ?? '')
    this.sessions = {}
    this.load()
  }

  load() {
    if (!this.file || !existsSync(this.file)) return
    try {
      const value = JSON.parse(readFileSync(this.file, 'utf8'))
      if (!value || value.version !== STORE_VERSION || typeof value.sessions !== 'object') return
      for (const [sessionId, selection] of Object.entries(value.sessions ?? {})) {
        const id = text(sessionId)
        const normalized = normalizeModelSelection(selection)
        if (!id || !normalized) continue
        this.sessions[id] = {
          ...normalized,
          updatedAt: Number(selection?.updatedAt) || 0,
        }
      }
    } catch {}
  }

  save() {
    if (!this.file) return
    try {
      mkdirSync(dirname(this.file), { recursive: true })
      const temp = `${this.file}.tmp`
      writeFileSync(temp, `${JSON.stringify({ version: STORE_VERSION, sessions: this.sessions }, null, 2)}\n`, 'utf8')
      renameSync(temp, this.file)
    } catch {}
  }

  prune() {
    const entries = Object.entries(this.sessions)
    if (entries.length <= MAX_SESSIONS) return
    entries.sort((a, b) => (b[1].updatedAt ?? 0) - (a[1].updatedAt ?? 0))
    this.sessions = Object.fromEntries(entries.slice(0, MAX_SESSIONS))
    this.save()
  }

  get(sessionId) {
    const id = text(sessionId)
    if (!id) return undefined
    const value = this.sessions[id]
    return value ? { provider: value.provider, model: value.model } : undefined
  }

  set(sessionId, selection) {
    const id = text(sessionId)
    const normalized = normalizeModelSelection(selection)
    if (!id || !normalized) return undefined
    this.sessions[id] = { ...normalized, updatedAt: Date.now() }
    this.prune()
    this.save()
    return this.get(id)
  }

  remove(sessionId) {
    const id = text(sessionId)
    if (!id || !(id in this.sessions)) return false
    delete this.sessions[id]
    this.save()
    return true
  }
}