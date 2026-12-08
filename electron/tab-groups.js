import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { randomUUID } from 'node:crypto'

export const MAX_TAB_GROUPS = 50

// 固定安全色板：只允许这些颜色进入分组，避免把任意 style 注入标签栏。
export const TAB_GROUP_COLORS = Object.freeze([
  '#2f6fdf',
  '#1f9d55',
  '#b7791f',
  '#d64545',
  '#7c3aed',
  '#0e7490',
])

function cleanName(value) {
  return String(value ?? '').trim().slice(0, 30)
}

function cleanWorkspaceId(value) {
  return String(value ?? '').trim().slice(0, 80) || 'default'
}

export function isTabGroupColor(value) {
  return TAB_GROUP_COLORS.includes(String(value ?? ''))
}

export function normalizeTabGroups(value) {
  const items = []
  const seen = new Set()
  for (const item of Array.isArray(value?.items) ? value.items : []) {
    const id = String(item?.id ?? '').trim().slice(0, 80)
    const name = cleanName(item?.name)
    if (!id || !name || seen.has(id)) continue
    seen.add(id)
    items.push({
      id,
      name,
      color: isTabGroupColor(item?.color) ? String(item.color) : TAB_GROUP_COLORS[0],
      workspaceId: cleanWorkspaceId(item?.workspaceId),
    })
    if (items.length >= MAX_TAB_GROUPS) break
  }
  return { items }
}

export function buildTabGroupView(groups, tabs) {
  const list = Array.isArray(groups) ? groups : []
  const entries = Array.isArray(tabs) ? tabs : []
  return list.map(group => {
    const grouped = entries
      .filter(tab => tab?.groupId === group.id)
      .map(tab => ({
        key: String(tab.key ?? ''),
        label: String(tab.label ?? ''),
        url: String(tab.url ?? ''),
        active: tab.active === true,
      }))
    return { ...group, tabs: grouped, count: grouped.length }
  })
}

export class TabGroupStore {
  constructor(file) {
    this.file = String(file ?? '')
    this.items = []
    this.load()
  }

  load() {
    if (!this.file || !existsSync(this.file)) return
    try {
      const value = JSON.parse(readFileSync(this.file, 'utf8'))
      this.items = normalizeTabGroups(value).items
    } catch {
      this.items = []
    }
  }

  save() {
    if (!this.file) return
    try {
      mkdirSync(dirname(this.file), { recursive: true })
      writeFileSync(this.file, `${JSON.stringify({ version: 1, items: this.items }, null, 2)}\n`, 'utf8')
    } catch {}
  }

  get(id) {
    return this.items.find(item => item.id === id)
  }

  list(workspaceId = undefined) {
    const items = workspaceId === undefined
      ? this.items
      : this.items.filter(item => item.workspaceId === cleanWorkspaceId(workspaceId))
    return items.map(item => ({ ...item }))
  }

  create(workspaceId, name, color) {
    const value = cleanName(name)
    if (!value) throw new Error('分组名称不能为空')
    const target = cleanWorkspaceId(workspaceId)
    const existing = this.items.find(item => item.workspaceId === target && item.name === value)
    if (existing) return { ...existing }
    if (this.items.length >= MAX_TAB_GROUPS) throw new Error('分组数量已达上限')
    const item = {
      id: `grp-${randomUUID()}`,
      name: value,
      color: isTabGroupColor(color) ? String(color) : TAB_GROUP_COLORS[this.items.length % TAB_GROUP_COLORS.length],
      workspaceId: target,
    }
    this.items.push(item)
    this.save()
    return { ...item }
  }

  restore(item) {
    const id = String(item?.id ?? '').trim().slice(0, 80)
    const name = cleanName(item?.name)
    if (!id || !name) throw new Error('分组数据无效')
    const existing = this.items.find(entry => entry.id === id)
    if (existing) return { ...existing }
    if (this.items.length >= MAX_TAB_GROUPS) throw new Error('分组数量已达上限')
    const restored = {
      id,
      name,
      color: isTabGroupColor(item?.color) ? String(item.color) : TAB_GROUP_COLORS[0],
      workspaceId: cleanWorkspaceId(item?.workspaceId),
    }
    this.items.push(restored)
    this.save()
    return { ...restored }
  }

  rename(id, name, color = undefined) {
    const value = cleanName(name)
    if (!value) throw new Error('分组名称不能为空')
    const item = this.get(id)
    if (!item) throw new Error('分组不存在')
    item.name = value
    if (isTabGroupColor(color)) item.color = String(color)
    this.save()
    return { ...item }
  }

  remove(id) {
    const index = this.items.findIndex(item => item.id === id)
    if (index < 0) return false
    this.items.splice(index, 1)
    this.save()
    return true
  }

  removeWorkspace(workspaceId) {
    const target = cleanWorkspaceId(workspaceId)
    const before = this.items.length
    this.items = this.items.filter(item => item.workspaceId !== target)
    if (this.items.length !== before) this.save()
    return before - this.items.length
  }
}