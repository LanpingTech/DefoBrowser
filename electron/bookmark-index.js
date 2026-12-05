import * as nodeFs from 'node:fs'
import { dirname } from 'node:path'
import { randomUUID } from 'node:crypto'

const MAX_TITLE = 200
const MAX_URL = 4000
const MAX_TEXT = 20000
const MAX_FOLDER = 240
const SNIPPET_RADIUS = 60
const SNIPPET_FALLBACK = 160

const LATIN_WORD = /[a-z0-9]+/g
const CJK_RUN = /[\u3400-\u9fff]+/g

// 字段命中权重：标题 > URL > 正文 = 目录。
const FIELD_WEIGHTS = [
  ['title', 5],
  ['url', 3],
  ['text', 1],
  ['folder', 1],
]

function clean(value, max) {
  return String(value ?? '')
    .replace(/\u0000/g, '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, max)
}

function normalizeEntry(record) {
  const source = record && typeof record === 'object' ? record : {}
  const id = String(source.id ?? '').trim() || randomUUID()
  return {
    id,
    title: clean(source.title, MAX_TITLE),
    url: clean(source.url, MAX_URL),
    text: clean(source.text, MAX_TEXT),
    folder: clean(source.folder, MAX_FOLDER),
    savedAt: Number(source.savedAt) || 0,
  }
}

// 查询分词：英文按小写词，中文按连续片段 + 二元组。返回去重后的 token 列表。
function tokenize(value) {
  const text = String(value ?? '').toLowerCase()
  const tokens = []
  const seen = new Set()
  const push = (term) => {
    if (!term || seen.has(term)) return
    seen.add(term)
    tokens.push(term)
  }
  for (const word of text.match(LATIN_WORD) ?? []) push(word)
  for (const run of text.match(CJK_RUN) ?? []) {
    push(run)
    if (run.length === 1) continue
    for (let index = 0; index < run.length - 1; index += 1) push(run.slice(index, index + 2))
  }
  return tokens
}

function collapseWhitespace(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim()
}

// 正文里第一个命中位置，用于围绕命中处截取 snippet。
function firstMatch(text, tokens) {
  const lower = text.toLowerCase()
  let best
  for (const token of tokens) {
    const index = lower.indexOf(token)
    if (index < 0) continue
    if (!best || index < best.index || (index === best.index && token.length > best.token.length)) {
      best = { index, token }
    }
  }
  return best
}

function snippetOf(entry, tokens) {
  const text = String(entry.text ?? '')
  if (!text.trim()) {
    const fallback = collapseWhitespace(entry.title || entry.url)
    return fallback.length > SNIPPET_FALLBACK ? `${fallback.slice(0, SNIPPET_FALLBACK)}…` : fallback
  }
  const match = firstMatch(text, tokens)
  if (!match) {
    const flat = collapseWhitespace(text)
    return flat.length > SNIPPET_FALLBACK ? `${flat.slice(0, SNIPPET_FALLBACK)}…` : flat
  }
  const start = Math.max(0, match.index - SNIPPET_RADIUS)
  const end = Math.min(text.length, match.index + match.token.length + SNIPPET_RADIUS)
  const body = collapseWhitespace(text.slice(start, end))
  return `${start > 0 ? '…' : ''}${body}${end < text.length ? '…' : ''}`
}

function atomicWrite(fs, file, payload) {
  fs.mkdirSync(dirname(file), { recursive: true })
  const temp = `${file}.tmp`
  fs.writeFileSync(temp, payload, 'utf8')
  try {
    fs.renameSync(temp, file)
  } catch {
    fs.writeFileSync(file, payload, 'utf8')
  }
}

export class BookmarkIndex {
  constructor({ file = '', fs } = {}) {
    this.file = String(file ?? '')
    this.fs = fs ?? nodeFs
    this.entries = new Map()
    this.load()
  }

  // 损坏或非数组的 JSON 一律按空索引处理，不向调用方抛错。
  load() {
    this.entries = new Map()
    if (!this.file) return 0
    try {
      if (!this.fs.existsSync(this.file)) return 0
      const value = JSON.parse(this.fs.readFileSync(this.file, 'utf8'))
      if (!Array.isArray(value)) return 0
      for (const item of value) {
        if (!item || typeof item !== 'object' || !item.id) continue
        const entry = normalizeEntry(item)
        this.entries.set(entry.id, entry)
      }
    } catch {
      this.entries = new Map()
    }
    return this.entries.size
  }

  save() {
    if (!this.file) return false
    try {
      const payload = `${JSON.stringify([...this.entries.values()], null, 2)}\n`
      atomicWrite(this.fs, this.file, payload)
      return true
    } catch {
      return false
    }
  }

  upsert(records = []) {
    let added = 0
    let updated = 0
    for (const record of Array.isArray(records) ? records : []) {
      if (!record || typeof record !== 'object') continue
      const entry = normalizeEntry(record)
      if (this.entries.has(entry.id)) updated += 1
      else added += 1
      this.entries.set(entry.id, entry)
    }
    if (added > 0 || updated > 0) this.save()
    return { added, updated, total: this.entries.size }
  }

  remove(id) {
    const key = String(id ?? '')
    if (!this.entries.delete(key)) return false
    this.save()
    return true
  }

  clear() {
    const removed = this.entries.size
    this.entries = new Map()
    this.save()
    return { removed }
  }

  size() {
    return this.entries.size
  }

  search(query, { limit = 20 } = {}) {
    const tokens = tokenize(query)
    if (tokens.length === 0) return []
    const max = Number.isFinite(Number(limit)) ? Math.max(0, Math.floor(Number(limit))) : 20
    if (max === 0) return []
    const scored = []
    for (const entry of this.entries.values()) {
      const fields = {
        title: String(entry.title ?? '').toLowerCase(),
        url: String(entry.url ?? '').toLowerCase(),
        text: String(entry.text ?? '').toLowerCase(),
        folder: String(entry.folder ?? '').toLowerCase(),
      }
      let score = 0
      let matchedBy
      for (const token of tokens) {
        for (const [field, weight] of FIELD_WEIGHTS) {
          if (!fields[field].includes(token)) continue
          score += weight
          if (!matchedBy) matchedBy = field
        }
      }
      if (!matchedBy) continue
      scored.push({ entry, score, matchedBy })
    }
    scored.sort((a, b) => b.score - a.score
      || a.entry.title.localeCompare(b.entry.title, 'zh-CN')
      || (a.entry.id < b.entry.id ? -1 : a.entry.id > b.entry.id ? 1 : 0))
    return scored.slice(0, max).map(({ entry, score, matchedBy }) => ({
      id: entry.id,
      title: entry.title || entry.url,
      url: entry.url,
      snippet: snippetOf(entry, tokens),
      score: Math.round(score * 100) / 100,
      matchedBy,
    }))
  }
}
