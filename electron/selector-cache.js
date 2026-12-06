import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const MAX_PER_SITE = 200

export function normalizeCacheSite(site) {
  const text = String(site ?? '').trim().toLowerCase()
  if (!text) return ''
  try {
    return new URL(text.includes('://') ? text : `http://${text}`).hostname.replace(/^www\./, '')
  } catch {
    return text.replace(/^https?:\/\//, '').split('/')[0].replace(/:\d+$/, '').replace(/^www\./, '')
  }
}

export class SelectorCache {
  constructor(dir) {
    this.file = join(String(dir ?? ''), 'selectors.json')
    this.data = null
  }

  load() {
    if (this.data) return this.data
    try {
      const value = JSON.parse(readFileSync(this.file, 'utf8'))
      this.data = value && typeof value.sites === 'object' && value.sites !== null
        ? { version: 1, sites: value.sites }
        : { version: 1, sites: {} }
    } catch {
      this.data = { version: 1, sites: {} }
    }
    return this.data
  }

  get(site, selector) {
    const key = normalizeCacheSite(site)
    const selectorKey = String(selector ?? '')
    if (!key || !selectorKey) return null
    const record = this.load().sites[key]?.[selectorKey]
    return record && typeof record.label === 'string' ? { ...record } : null
  }

  set(site, selector, record) {
    const key = normalizeCacheSite(site)
    const selectorKey = String(selector ?? '')
    if (!key || !selectorKey || !record || typeof record.label !== 'string') return false
    const data = this.load()
    const siteRecords = data.sites[key] ?? {}
    siteRecords[selectorKey] = {
      label: record.label.slice(0, 160),
      selector: String(record.selector ?? selectorKey).slice(0, 1000),
      ...(Number.isFinite(record.point?.x) && Number.isFinite(record.point?.y)
        ? { point: { x: Number(record.point.x), y: Number(record.point.y) } }
        : {}),
      updatedAt: new Date().toISOString(),
    }
    const entries = Object.entries(siteRecords)
    if (entries.length > MAX_PER_SITE) {
      entries.sort(([, a], [, b]) => String(a.updatedAt).localeCompare(String(b.updatedAt)))
      for (const [stale] of entries.slice(0, entries.length - MAX_PER_SITE)) delete siteRecords[stale]
    }
    data.sites[key] = siteRecords
    try {
      mkdirSync(dirname(this.file), { recursive: true })
      writeFileSync(this.file, `${JSON.stringify(data, null, 2)}\n`)
      return true
    } catch {
      return false
    }
  }

  remove(site, selector) {
    const key = normalizeCacheSite(site)
    const selectorKey = String(selector ?? '')
    const data = this.load()
    if (!key || !selectorKey || !data.sites[key]?.[selectorKey]) return false
    delete data.sites[key][selectorKey]
    if (Object.keys(data.sites[key]).length === 0) delete data.sites[key]
    try {
      mkdirSync(dirname(this.file), { recursive: true })
      writeFileSync(this.file, `${JSON.stringify(data, null, 2)}\n`)
      return true
    } catch {
      return false
    }
  }
}