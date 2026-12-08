import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, extname, join } from 'node:path'
import { randomUUID } from 'node:crypto'

export const TRASH_TYPES = Object.freeze(['artifact', 'bookmark', 'workspace', 'workflow', 'toolkit'])
const TYPE_SET = new Set(TRASH_TYPES)
const MAX_ITEMS = 5000
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000

function cleanName(value, max = 160) {
  return String(value ?? '').trim().slice(0, max)
}

function uniquePath(path) {
  if (!existsSync(path)) return path
  const ext = extname(path)
  const stem = path.slice(0, path.length - ext.length)
  for (let index = 1; index < 1000; index += 1) {
    const candidate = `${stem}-恢复(${index})${ext}`
    if (!existsSync(candidate)) return candidate
  }
  return `${stem}-恢复-${Date.now()}${ext}`
}

export class LocalTrash {
  constructor({ file = '', dir = '', now = () => Date.now() } = {}) {
    this.file = String(file ?? '')
    this.dir = String(dir ?? '')
    this.now = now
    this.items = []
    this.load()
    this.prune()
  }

  load() {
    if (!this.file || !existsSync(this.file)) return
    try {
      const value = JSON.parse(readFileSync(this.file, 'utf8'))
      if (!Array.isArray(value?.items)) return
      this.items = value.items
        .filter(item => item && TYPE_SET.has(item.type) && typeof item.id === 'string')
        .map(item => ({
          id: item.id,
          type: item.type,
          name: cleanName(item.name),
          at: Number(item.at) || 0,
          data: item.data && typeof item.data === 'object' ? item.data : {},
          ...(typeof item.storedName === 'string' && item.storedName ? { storedName: item.storedName } : {}),
        }))
        .slice(0, MAX_ITEMS)
    } catch {
      this.items = []
    }
  }

  save() {
    if (!this.file) return
    try {
      mkdirSync(dirname(this.file), { recursive: true })
      const temp = `${this.file}.tmp`
      writeFileSync(temp, `${JSON.stringify({ version: 1, items: this.items }, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
      renameSync(temp, this.file)
    } catch {}
  }

  add({ type, name = '', data = {}, filePath = '' } = {}) {
    const item = this.build({ type, name, data, filePath })
    this.items = [item, ...this.items].slice(0, MAX_ITEMS)
    this.save()
    return this.view(item)
  }

  build({ type, name = '', data = {}, filePath = '' } = {}) {
    if (!TYPE_SET.has(type)) throw new Error('不支持的回收站类型')
    const id = randomUUID()
    let storedName = ''
    if (type === 'artifact' && filePath) {
      const source = String(filePath)
      if (!existsSync(source)) throw new Error('要删除的文件不存在')
      mkdirSync(this.dir, { recursive: true })
      storedName = `${id}${extname(source)}`
      renameSync(source, join(this.dir, storedName))
      data = { ...data, originalPath: source }
    }
    return { id, type, name: cleanName(name), at: this.now(), data, ...(storedName ? { storedName } : {}) }
  }

  // 批量删除只落一次盘，避免清空几千条书签时反复重写整个回收站文件。
  addMany(records = []) {
    const created = []
    let failed = 0
    let lastError = ''
    for (const record of Array.isArray(records) ? records : []) {
      try {
        created.push(this.build(record))
      } catch (error) {
        failed += 1
        lastError = String(error?.message || error)
      }
    }
    if (created.length > 0) {
      this.items = [...created, ...this.items].slice(0, MAX_ITEMS)
      this.save()
    }
    return { items: created.map(item => this.view(item)), failed, error: lastError }
  }

  view(item) {
    if (!item) return undefined
    return {
      id: item.id,
      type: item.type,
      name: item.name,
      at: new Date(item.at).toISOString(),
      ...(item.type === 'artifact' && item.data.originalPath ? { originalPath: item.data.originalPath } : {}),
    }
  }

  list(type = '') {
    const wanted = String(type ?? '')
    return this.items
      .filter(item => !wanted || item.type === wanted)
      .map(item => this.view(item))
  }

  get(id) {
    return this.items.find(item => item.id === String(id ?? ''))
  }

  restoreFile(id) {
    const item = this.get(id)
    if (!item || item.type !== 'artifact' || !item.storedName) return ''
    const source = join(this.dir, item.storedName)
    if (!existsSync(source)) return ''
    const original = String(item.data.originalPath ?? '')
    if (!original) return ''
    mkdirSync(dirname(original), { recursive: true })
    const target = uniquePath(original)
    renameSync(source, target)
    return target
  }

  drop(id) {
    const index = this.items.findIndex(item => item.id === String(id ?? ''))
    if (index < 0) return false
    const [item] = this.items.splice(index, 1)
    if (item.storedName) {
      try { rmSync(join(this.dir, item.storedName), { force: true }) } catch {}
    }
    this.save()
    return true
  }

  take(id) {
    const item = this.get(id)
    if (!item) return null
    const copy = { ...item, data: { ...item.data } }
    this.drop(id)
    return copy
  }

  clear(type = '') {
    const wanted = String(type ?? '')
    let removed = 0
    this.items = this.items.filter((item) => {
      if (wanted && item.type !== wanted) return true
      removed += 1
      if (item.storedName) {
        try { rmSync(join(this.dir, item.storedName), { force: true }) } catch {}
      }
      return false
    })
    if (removed > 0) this.save()
    return removed
  }

  prune(maxAgeMs = MAX_AGE_MS) {
    const cutoff = this.now() - Math.max(0, Number(maxAgeMs) || 0)
    let removed = 0
    this.items = this.items.filter((item) => {
      if (item.at >= cutoff) return true
      removed += 1
      if (item.storedName) {
        try { rmSync(join(this.dir, item.storedName), { force: true }) } catch {}
      }
      return false
    })
    if (removed > 0) this.save()
    return removed
  }
}