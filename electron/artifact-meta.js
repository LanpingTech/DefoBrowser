import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const MAX_TAGS = 20
const MAX_TAG_LENGTH = 30
const MAX_NOTE_LENGTH = 500
const MAX_ARCHIVE_LENGTH = 80

function clean(value, max) {
  return String(value ?? '').replace(/\u0000/g, '').trim().slice(0, max)
}

function normalizeTags(value) {
  const tags = (Array.isArray(value) ? value : String(value ?? '').split(','))
    .map(tag => clean(tag, MAX_TAG_LENGTH))
    .filter(Boolean)
  return [...new Set(tags)].slice(0, MAX_TAGS)
}

function normalizeMeta(value) {
  const tags = normalizeTags(value?.tags)
  const note = clean(value?.note, MAX_NOTE_LENGTH)
  const archive = clean(value?.archive, MAX_ARCHIVE_LENGTH)
  return { tags, note, archive }
}

// 产物元数据只写独立文件，不改下载文件本身，删除文件时同步清掉对应条目。
export class ArtifactMetaStore {
  constructor(file = '') {
    this.file = String(file ?? '')
    this.items = new Map()
    this.load()
  }

  load() {
    this.items = new Map()
    if (!this.file || !existsSync(this.file)) return 0
    try {
      const value = JSON.parse(readFileSync(this.file, 'utf8'))
      const entries = value && typeof value === 'object' && value.items && typeof value.items === 'object' ? value.items : {}
      for (const [path, meta] of Object.entries(entries)) {
        const normalized = normalizeMeta(meta)
        if (!normalized.tags.length && !normalized.note && !normalized.archive) continue
        this.items.set(resolve(path), normalized)
      }
    } catch {
      this.items = new Map()
    }
    return this.items.size
  }

  persist() {
    if (!this.file) return false
    try {
      mkdirSync(dirname(this.file), { recursive: true })
      const temp = `${this.file}.tmp`
      writeFileSync(temp, `${JSON.stringify({ version: 1, items: Object.fromEntries(this.items) }, null, 2)}\n`, 'utf8')
      renameSync(temp, this.file)
      return true
    } catch {
      return false
    }
  }

  get(filePath) {
    const meta = this.items.get(resolve(String(filePath ?? '')))
    return meta ? { tags: [...meta.tags], note: meta.note, archive: meta.archive } : { tags: [], note: '', archive: '' }
  }

  set(filePath, value) {
    const key = resolve(String(filePath ?? ''))
    const normalized = normalizeMeta(value)
    if (!normalized.tags.length && !normalized.note && !normalized.archive) this.items.delete(key)
    else this.items.set(key, normalized)
    this.persist()
    return this.get(key)
  }

  remove(filePath) {
    const removed = this.items.delete(resolve(String(filePath ?? '')))
    if (removed) this.persist()
    return removed
  }

  prune(paths) {
    const keep = new Set([...paths].map(path => resolve(String(path))))
    let removed = 0
    for (const key of [...this.items.keys()]) {
      if (keep.has(key)) continue
      this.items.delete(key)
      removed += 1
    }
    if (removed > 0) this.persist()
    return removed
  }

  clear() {
    const removed = this.items.size
    this.items.clear()
    this.persist()
    return removed
  }

  list() {
    return [...this.items.entries()].map(([path, meta]) => ({ path, ...meta, tags: [...meta.tags] }))
  }
}