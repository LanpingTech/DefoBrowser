import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { randomUUID } from 'node:crypto'

export const DEFAULT_WORKSPACE_ID = 'default'

function defaultWorkspace() {
  return { id: DEFAULT_WORKSPACE_ID, name: '默认' }
}

function cleanName(value) {
  return String(value ?? '').trim().slice(0, 30)
}

export function selectEmptyWorkspaceIds(items, counts) {
  const map = counts instanceof Map ? counts : new Map(Object.entries(counts ?? {}))
  return (Array.isArray(items) ? items : [])
    .filter(item => item?.id && item.id !== DEFAULT_WORKSPACE_ID && (Number(map.get(item.id)) || 0) === 0)
    .map(item => item.id)
}

export class WorkspaceStore {
  constructor(file) {
    this.file = String(file ?? '')
    this.activeId = DEFAULT_WORKSPACE_ID
    this.items = [defaultWorkspace()]
    this.load()
  }

  load() {
    if (!this.file || !existsSync(this.file)) return
    try {
      const value = JSON.parse(readFileSync(this.file, 'utf8'))
      const items = Array.isArray(value?.items) ? value.items : []
      const seen = new Set([DEFAULT_WORKSPACE_ID])
      const next = [defaultWorkspace()]
      for (const item of items) {
        const id = String(item?.id ?? '').trim()
        const name = cleanName(item?.name)
        if (!id || !name || seen.has(id)) continue
        seen.add(id)
        next.push({ id, name })
      }
      this.items = next
      const active = String(value?.activeId ?? '')
      this.activeId = next.some(item => item.id === active) ? active : DEFAULT_WORKSPACE_ID
    } catch {
      this.activeId = DEFAULT_WORKSPACE_ID
      this.items = [defaultWorkspace()]
    }
  }

  save() {
    if (!this.file) return
    try {
      mkdirSync(dirname(this.file), { recursive: true })
      writeFileSync(this.file, `${JSON.stringify({ version: 1, activeId: this.activeId, items: this.items }, null, 2)}\n`, 'utf8')
    } catch {}
  }

  get() {
    return { activeId: this.activeId, items: this.items.map(item => ({ ...item })) }
  }

  getActive() {
    return this.items.find(item => item.id === this.activeId) ?? this.items[0]
  }

  setActive(id) {
    if (!this.items.some(item => item.id === id)) return false
    if (this.activeId !== id) {
      this.activeId = id
      this.save()
    }
    return true
  }

  create(name) {
    const value = cleanName(name)
    if (!value) throw new Error('工作区名称不能为空')
    const existing = this.items.find(item => item.name === value)
    if (existing) return existing
    const item = { id: `ws-${randomUUID()}`, name: value }
    this.items.push(item)
    this.save()
    return item
  }

  restore(item) {
    const id = String(item?.id ?? '').trim().slice(0, 80)
    const name = cleanName(item?.name)
    if (!id || id === DEFAULT_WORKSPACE_ID || !name) throw new Error('工作区数据无效')
    const existing = this.items.find(entry => entry.id === id)
    if (existing) return existing
    const next = { id, name }
    this.items.push(next)
    this.save()
    return { ...next }
  }

  rename(id, name) {
    const value = cleanName(name)
    if (!value) throw new Error('工作区名称不能为空')
    const item = this.items.find(entry => entry.id === id)
    if (!item) throw new Error('工作区不存在')
    if (item.id === DEFAULT_WORKSPACE_ID) throw new Error('默认工作区不能重命名')
    item.name = value
    this.save()
    return item
  }

  remove(id) {
    if (id === DEFAULT_WORKSPACE_ID) throw new Error('默认工作区不能删除')
    const index = this.items.findIndex(item => item.id === id)
    if (index < 0) return false
    this.items.splice(index, 1)
    if (this.activeId === id) this.activeId = DEFAULT_WORKSPACE_ID
    this.save()
    return true
  }
}