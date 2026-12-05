import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { randomUUID } from 'node:crypto'

export const MAX_SITE_LEARNINGS = 100
export const MAX_TOOLKIT_STEPS = 40

// 单位：UTF-8 字节。
const MAX_STEP_BYTES = 20 * 1024
const MAX_STEPS_BYTES = 200 * 1024
const MAX_NAME = 40
const MAX_NOTES = 1000
const MAX_SOURCE_WORKFLOW = 500
const MAX_ID = 120
const STORE_VERSION = 1

// 只允许浏览器工具命名；这里仅校验命名，不执行、不联网。
const TOOL_NAME = /^browser_[a-z0-9_]+$/
const DOMAIN_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/

function clean(value) {
  return String(value ?? '').trim()
}

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function isHostname(host) {
  if (host === 'localhost') return true
  if (/^\[[0-9a-f:.]+\]$/.test(host)) return true
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) {
    return host.split('.').every(part => Number(part) <= 255)
  }
  if (host.length > 253) return false
  const labels = host.split('.')
  // 单段主机名只放行 localhost，避免把任意词当站点。
  if (labels.length < 2) return false
  if (!labels.every(label => DOMAIN_LABEL.test(label))) return false
  return !/^\d+$/.test(labels[labels.length - 1])
}

// 接受纯域名或完整 URL，统一成小写、去协议/路径/端口/www 的主机名。
function normalizeSite(value) {
  let text = clean(value).toLowerCase()
  if (!text) throw new Error('站点域名不能为空')
  if (/^[a-z][a-z0-9+.-]*:\/\//.test(text)) {
    try {
      text = new URL(text).hostname
    } catch {
      throw new Error('站点必须是合法域名')
    }
  } else {
    text = text.split(/[/?#]/)[0]
    if (!text.startsWith('[')) text = text.replace(/:\d+$/, '')
  }
  text = text.replace(/\.$/, '').replace(/^www\./, '')
  if (!isHostname(text)) throw new Error(`站点必须是合法域名：${clean(value) || '(空)'}`)
  return text
}

function normalizeName(value) {
  const text = clean(value)
  if (!text) throw new Error('名称不能为空')
  if ([...text].length > MAX_NAME) throw new Error(`名称最多 ${MAX_NAME} 字`)
  return text
}

function normalizeNotes(value) {
  const text = clean(value)
  if ([...text].length > MAX_NOTES) throw new Error(`备注最多 ${MAX_NOTES} 字`)
  return text
}

function normalizeSourceWorkflow(value) {
  return clean(value).slice(0, MAX_SOURCE_WORKFLOW)
}

function normalizeVersion(value) {
  const number = Number(value)
  return Number.isInteger(number) && number >= 0 ? number : 1
}

function normalizeTime(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return new Date(value).toISOString()
  return typeof value === 'string' && value.length > 0 && value.length <= 40 ? value : ''
}

function normalizeSteps(value) {
  if (!Array.isArray(value)) throw new Error('steps 必须是数组')
  if (value.length === 0) throw new Error('steps 不能为空')
  if (value.length > MAX_TOOLKIT_STEPS) throw new Error(`steps 最多 ${MAX_TOOLKIT_STEPS} 步`)
  const steps = []
  let total = 0
  for (const raw of value) {
    if (!isPlainObject(raw)) throw new Error('每个 step 必须是普通对象')
    const tool = String(raw.tool ?? '')
    if (!TOOL_NAME.test(tool)) throw new Error(`非法工具名：${tool || '(空)'}`)
    const args = raw.args
    if (!isPlainObject(args)) throw new Error('step.args 必须是普通对象')
    let json
    try {
      json = JSON.stringify(args)
    } catch {
      throw new Error('step.args 必须可 JSON 序列化')
    }
    if (typeof json !== 'string') throw new Error('step.args 必须可 JSON 序列化')
    const bytes = Buffer.byteLength(json, 'utf8')
    if (bytes > MAX_STEP_BYTES) throw new Error('单个 step 的 args 超过 20KB')
    total += bytes
    if (total > MAX_STEPS_BYTES) throw new Error('steps 总大小超过 200KB')
    // 重新解析一次，彻底断开与调用方对象的引用。
    steps.push({ tool, args: JSON.parse(json) })
  }
  return steps
}

// 返回副本：steps 深拷贝，其余字段为原始标量。
function cloneItem(item) {
  return {
    id: item.id,
    site: item.site,
    name: item.name,
    version: item.version,
    enabled: item.enabled,
    steps: item.steps.map(step => ({ tool: step.tool, args: JSON.parse(JSON.stringify(step.args)) })),
    notes: item.notes,
    sourceWorkflow: item.sourceWorkflow,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  }
}

// 单条记录清洗失败就丢弃，损坏文件整体按空处理。
function reviveItem(raw) {
  if (!isPlainObject(raw)) return null
  const id = clean(raw.id)
  if (!id || id.length > MAX_ID) return null
  try {
    return {
      id,
      site: normalizeSite(raw.site),
      name: normalizeName(raw.name),
      version: normalizeVersion(raw.version),
      enabled: raw.enabled !== false,
      steps: normalizeSteps(raw.steps),
      notes: normalizeNotes(raw.notes),
      sourceWorkflow: normalizeSourceWorkflow(raw.sourceWorkflow),
      createdAt: normalizeTime(raw.createdAt),
      updatedAt: normalizeTime(raw.updatedAt),
    }
  } catch {
    return null
  }
}

export class SiteLearningStore {
  constructor(file = '') {
    this.file = String(file ?? '')
    this.items = []
    this.load()
  }

  load() {
    this.items = []
    if (!this.file) return 0
    try {
      if (!existsSync(this.file)) return 0
      const value = JSON.parse(readFileSync(this.file, 'utf8'))
      const list = isPlainObject(value) && Array.isArray(value.items) ? value.items : []
      const seen = new Set()
      for (const raw of list) {
        if (this.items.length >= MAX_SITE_LEARNINGS) break
        const item = reviveItem(raw)
        if (!item || seen.has(item.id)) continue
        seen.add(item.id)
        this.items.push(item)
      }
    } catch {
      this.items = []
    }
    return this.items.length
  }

  // 原子写：先写临时文件再 rename，失败回退为直接覆盖。
  persist() {
    if (!this.file) return false
    const payload = `${JSON.stringify({ version: STORE_VERSION, items: this.items }, null, 2)}\n`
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

  list({ site, enabled } = {}) {
    const wantedSite = clean(site) ? normalizeSite(site) : undefined
    const wantedEnabled = typeof enabled === 'boolean' ? enabled : undefined
    return this.items
      .filter(item => (wantedSite === undefined || item.site === wantedSite)
        && (wantedEnabled === undefined || item.enabled === wantedEnabled))
      .map(cloneItem)
      .sort((a, b) => a.site.localeCompare(b.site, 'zh-CN') || a.name.localeCompare(b.name, 'zh-CN'))
  }

  get(id) {
    const key = clean(id)
    const item = this.items.find(entry => entry.id === key)
    return item ? cloneItem(item) : undefined
  }

  save({ id, site, name, steps, notes, sourceWorkflow, enabled } = {}) {
    const targetSite = normalizeSite(site)
    const targetName = normalizeName(name)
    const targetSteps = normalizeSteps(steps)
    const targetNotes = normalizeNotes(notes)
    const targetWorkflow = normalizeSourceWorkflow(sourceWorkflow)
    const targetEnabled = typeof enabled === 'boolean' ? enabled : undefined
    const targetId = clean(id)
    const now = new Date().toISOString()

    if (targetId) {
      const existing = this.items.find(item => item.id === targetId)
      if (!existing) throw new Error('站点工具包不存在')
      existing.site = targetSite
      existing.name = targetName
      existing.steps = targetSteps
      existing.notes = targetNotes
      existing.sourceWorkflow = targetWorkflow
      if (targetEnabled !== undefined) existing.enabled = targetEnabled
      existing.version += 1
      existing.updatedAt = now
      this.persist()
      return cloneItem(existing)
    }

    if (this.items.length >= MAX_SITE_LEARNINGS) throw new Error('站点工具包数量已达上限')
    const item = {
      id: `toolkit-${randomUUID()}`,
      site: targetSite,
      name: targetName,
      version: 1,
      enabled: targetEnabled === undefined ? true : targetEnabled,
      steps: targetSteps,
      notes: targetNotes,
      sourceWorkflow: targetWorkflow,
      createdAt: now,
      updatedAt: now,
    }
    this.items.push(item)
    this.persist()
    return cloneItem(item)
  }

  setEnabled(id, enabled) {
    if (typeof enabled !== 'boolean') throw new Error('enabled 必须是布尔值')
    const item = this.items.find(entry => entry.id === clean(id))
    if (!item) throw new Error('站点工具包不存在')
    if (item.enabled !== enabled) {
      item.enabled = enabled
      item.updatedAt = new Date().toISOString()
      this.persist()
    }
    return cloneItem(item)
  }

  remove(id) {
    const index = this.items.findIndex(entry => entry.id === clean(id))
    if (index < 0) return false
    this.items.splice(index, 1)
    this.persist()
    return true
  }

  clearSite(site) {
    const target = normalizeSite(site)
    const before = this.items.length
    this.items = this.items.filter(item => item.site !== target)
    const removed = before - this.items.length
    if (removed > 0) this.persist()
    return removed
  }
}
