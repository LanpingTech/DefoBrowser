import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { randomUUID } from 'node:crypto'

const MAX_BOOKMARKS = 5000

function normalizeUrl(value) {
  try {
    const url = new URL(String(value ?? ''))
    if (!/^https?:$/i.test(url.protocol)) return ''
    url.hash = ''
    return url.toString()
  } catch {
    return ''
  }
}

function clean(value, max) {
  return String(value ?? '').trim().slice(0, max)
}

export class BookmarkStore {
  constructor(file) {
    this.file = String(file ?? '')
    this.items = []
    this.load()
  }

  load() {
    if (!this.file || !existsSync(this.file)) return
    try {
      const value = JSON.parse(readFileSync(this.file, 'utf8'))
      if (!Array.isArray(value)) return
      this.items = value
        .map(item => ({
          id: String(item?.id || randomUUID()),
          title: clean(item?.title, 200),
          url: normalizeUrl(item?.url),
          folder: clean(item?.folder, 240),
          source: clean(item?.source, 80),
          importedAt: Number(item?.importedAt) || 0,
        }))
        .filter(item => item.url)
        .slice(0, MAX_BOOKMARKS)
    } catch {
      this.items = []
    }
  }

  save() {
    if (!this.file) return
    try {
      mkdirSync(dirname(this.file), { recursive: true })
      writeFileSync(this.file, `${JSON.stringify(this.items, null, 2)}\n`, 'utf8')
    } catch {}
  }

  list() {
    return this.items.slice().sort((a, b) => {
      const folder = String(a.folder ?? '').localeCompare(String(b.folder ?? ''), 'zh-CN')
      return folder || String(a.title ?? '').localeCompare(String(b.title ?? ''), 'zh-CN')
    })
  }

  get(id) {
    return this.items.find(item => item.id === String(id ?? ''))
  }

  importItems(items) {
    const existing = new Set(this.items.map(item => item.url))
    let imported = 0
    let skipped = 0
    for (const item of Array.isArray(items) ? items : []) {
      const url = normalizeUrl(item?.url)
      if (!url) { skipped += 1; continue }
      if (existing.has(url)) { skipped += 1; continue }
      existing.add(url)
      this.items.push({
        id: randomUUID(),
        title: clean(item?.title, 200) || url,
        url,
        folder: clean(item?.folder, 240),
        source: clean(item?.source, 80),
        importedAt: Date.now(),
      })
      imported += 1
      if (this.items.length >= MAX_BOOKMARKS) break
    }
    if (imported > 0) this.save()
    return { imported, skipped, total: this.items.length }
  }

  remove(id) {
    const index = this.items.findIndex(item => item.id === String(id ?? ''))
    if (index < 0) return false
    this.items.splice(index, 1)
    this.save()
    return true
  }

  clear() {
    const removed = this.items.length
    this.items = []
    this.save()
    return { removed }
  }
}