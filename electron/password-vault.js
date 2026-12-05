import { randomUUID } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const VAULT_VERSION = 1
const MAX_RECORDS = 5000
const MAX_USERNAME = 320
const MAX_PASSWORD = 4096
const MAX_ORIGIN = 2048
const MAX_SOURCE = 120

export const VAULT_UNAVAILABLE_MESSAGE = '系统加密不可用，已拒绝读写密码库（不会降级为明文存储）'

function normalizeOrigin(value) {
  const text = String(value ?? '').trim()
  if (!text || text.length > MAX_ORIGIN) return ''
  try {
    const parsed = new URL(text)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return ''
    return parsed.origin
  } catch {
    return ''
  }
}

function normalizeSource(value) {
  return String(value ?? '').trim().slice(0, MAX_SOURCE)
}

function normalizeEntry(raw) {
  if (!raw || typeof raw !== 'object') return undefined
  const origin = normalizeOrigin(raw.origin)
  const password = typeof raw.password === 'string' ? raw.password : ''
  if (!origin || !password || password.length > MAX_PASSWORD) return undefined
  return {
    origin,
    username: String(raw.username ?? '').trim().slice(0, MAX_USERNAME),
    password,
    source: normalizeSource(raw.source ?? raw.profile),
  }
}

function normalizeRecord(value) {
  if (!value || typeof value !== 'object') return undefined
  const id = String(value.id ?? '').trim()
  const origin = normalizeOrigin(value.origin)
  const password = typeof value.password === 'string' ? value.password : ''
  if (!id || !origin || !password || password.length > MAX_PASSWORD) return undefined
  const createdAt = String(value.createdAt ?? '')
  return {
    id,
    origin,
    username: String(value.username ?? '').trim().slice(0, MAX_USERNAME),
    password,
    createdAt,
    updatedAt: String(value.updatedAt ?? createdAt),
    source: normalizeSource(value.source),
  }
}

function recordKey(record) {
  return `${record.origin}\u0000${record.username}`
}

function metadataOf(record) {
  return {
    id: record.id,
    origin: record.origin,
    username: record.username,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    source: record.source,
  }
}

export function groupVaultEntries(records) {
  const groups = new Map()
  for (const record of Array.isArray(records) ? records : []) {
    const origin = normalizeOrigin(record?.origin)
    const id = String(record?.id ?? '').trim()
    if (!origin || !id) continue
    if (!groups.has(origin)) groups.set(origin, { site: origin, count: 0, entries: [] })
    const group = groups.get(origin)
    group.entries.push({
      id,
      username: String(record?.username ?? '').trim().slice(0, MAX_USERNAME),
      updatedAt: String(record?.updatedAt ?? record?.createdAt ?? ''),
      source: normalizeSource(record?.source),
    })
    group.count = group.entries.length
  }
  return [...groups.values()]
    .sort((a, b) => a.site.localeCompare(b.site))
    .map(group => ({
      ...group,
      entries: group.entries.sort((a, b) => a.username.localeCompare(b.username)),
    }))
}

export class PasswordVault {
  constructor(file, crypto) {
    if (!file) throw new Error('密码库路径不能为空')
    this.file = file
    this.crypto = crypto ?? { isEncryptionAvailable: () => false }
  }

  isAvailable() {
    try {
      return Boolean(this.crypto?.isEncryptionAvailable?.())
    } catch {
      return false
    }
  }

  assertAvailable() {
    if (!this.isAvailable()) throw new Error(VAULT_UNAVAILABLE_MESSAGE)
  }

  readRecords() {
    if (!existsSync(this.file)) return []
    let raw
    try { raw = readFileSync(this.file, 'utf8').trim() } catch { return [] }
    if (!raw) return []
    try {
      const encrypted = Buffer.from(raw, 'base64')
      if (encrypted.length === 0) return []
      const text = this.crypto.decryptString(encrypted)
      const value = JSON.parse(String(text ?? ''))
      if (!value || typeof value !== 'object' || value.version !== VAULT_VERSION || !Array.isArray(value.entries)) return []
      const records = []
      for (const item of value.entries) {
        const record = normalizeRecord(item)
        if (record) records.push(record)
      }
      return records
    } catch {
      return []
    }
  }

  writeRecords(records) {
    mkdirSync(dirname(this.file), { recursive: true, mode: 0o700 })
    const payload = JSON.stringify({ version: VAULT_VERSION, entries: records })
    const encrypted = this.crypto.encryptString(payload)
    const data = Buffer.isBuffer(encrypted) ? encrypted.toString('base64') : String(encrypted ?? '')
    if (!data) throw new Error('密码库加密失败')
    const temp = `${this.file}.${process.pid}.tmp`
    try {
      writeFileSync(temp, data, { encoding: 'utf8', mode: 0o600 })
      renameSync(temp, this.file)
      try { chmodSync(this.file, 0o600) } catch {}
    } finally {
      try { if (existsSync(temp)) unlinkSync(temp) } catch {}
    }
  }

  list() {
    this.assertAvailable()
    return this.readRecords()
      .map(metadataOf)
      .sort((a, b) => a.origin.localeCompare(b.origin) || a.username.localeCompare(b.username))
  }

  getPassword(id) {
    this.assertAvailable()
    const record = this.readRecords().find(item => item.id === String(id ?? ''))
    if (!record) return undefined
    return {
      id: record.id,
      origin: record.origin,
      username: record.username,
      password: record.password,
    }
  }

  upsert(entries) {
    this.assertAvailable()
    const records = this.readRecords()
    const index = new Map(records.map((record, position) => [recordKey(record), position]))
    const now = new Date().toISOString()
    let added = 0
    let updated = 0
    let skipped = 0
    for (const raw of Array.isArray(entries) ? entries : []) {
      const entry = normalizeEntry(raw)
      if (!entry) {
        skipped += 1
        continue
      }
      const position = index.get(recordKey(entry))
      if (position === undefined) {
        if (records.length >= MAX_RECORDS) {
          skipped += 1
          continue
        }
        records.push({
          id: randomUUID(),
          origin: entry.origin,
          username: entry.username,
          password: entry.password,
          createdAt: now,
          updatedAt: now,
          source: entry.source,
        })
        index.set(recordKey(entry), records.length - 1)
        added += 1
        continue
      }
      const record = records[position]
      record.password = entry.password
      record.updatedAt = now
      if (entry.source) record.source = entry.source
      updated += 1
    }
    if (added > 0 || updated > 0) this.writeRecords(records)
    return { added, updated, skipped, total: records.length }
  }

  remove(id) {
    this.assertAvailable()
    const records = this.readRecords()
    const key = String(id ?? '')
    const position = records.findIndex(item => item.id === key)
    if (position < 0) return undefined
    const [removed] = records.splice(position, 1)
    this.writeRecords(records)
    return metadataOf(removed)
  }

  clear() {
    this.assertAvailable()
    const removed = this.readRecords().length
    this.writeRecords([])
    return { removed }
  }
}

export const PASSWORD_VAULT_UNAVAILABLE_MESSAGE = VAULT_UNAVAILABLE_MESSAGE