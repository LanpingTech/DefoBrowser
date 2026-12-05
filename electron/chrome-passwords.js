import { spawnSync } from 'node:child_process'
import { createDecipheriv } from 'node:crypto'
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { defaultChromiumRoots } from './chrome-import.js'

export const MAX_PASSWORDS = 5000

const CHROMIUM_PROFILE_PATTERN = /^(Default|Profile \d+|Guest Profile)$/i
const ORIGIN_PATTERN = /^https?:\/\//i
const DPAPI_PREFIX = 'DPAPI'
const DPAPI_PREFIX_BYTES = 5
const AES_KEY_BYTES = 32
const NONCE_BYTES = 12
const TAG_BYTES = 16
const V10_HEADER = 'v10'
const V20_HEADER = 'v20'
const MAX_USERNAME = 320

// 静态 PowerShell 脚本：密钥密文只经 stdin 传入，明文密钥只经 stdout 返回，
// 绝不写入 argv、命令行或临时明文文件。
export const DPAPI_PS_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  "$ProgressPreference = 'SilentlyContinue'",
  'Add-Type -AssemblyName System.Security',
  '$raw = [Console]::In.ReadToEnd()',
  '$blob = [Convert]::FromBase64String($raw.Trim())',
  '$plain = [System.Security.Cryptography.ProtectedData]::Unprotect($blob, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)',
  '[Console]::Out.Write([Convert]::ToBase64String($plain))',
].join('\n')

function toBuffer(value) {
  if (Buffer.isBuffer(value)) return value
  if (value instanceof Uint8Array) return Buffer.from(value)
  if (typeof value === 'string') return Buffer.from(value, 'utf8')
  return Buffer.alloc(0)
}

function rootInfo(root) {
  if (typeof root === 'string') return { path: root, name: '' }
  return { path: String(root?.path ?? ''), name: String(root?.name ?? '') }
}

export function isChromiumPasswordImportAvailable({ platform = process.platform } = {}) {
  return platform === 'win32'
}

export function defaultPasswordRoots() {
  const local = process.env.LOCALAPPDATA || ''
  return [
    { name: 'Chrome', path: process.env.DEFO_CHROME_USER_DATA || join(local, 'Google', 'Chrome', 'User Data') },
    { name: 'Edge', path: process.env.DEFO_EDGE_USER_DATA || join(local, 'Microsoft', 'Edge', 'User Data') },
  ].filter(root => root.path && existsSync(root.path))
}

export function resolvePasswordRoots({ browsers = [], roots } = {}) {
  const wanted = new Set((Array.isArray(browsers) ? browsers : [])
    .map(name => String(name ?? '').trim().toLowerCase())
    .filter(Boolean))
  const source = Array.isArray(roots) ? roots : defaultChromiumRoots()
  return source
    .map(rootInfo)
    .filter(root => root.path)
    .filter(root => wanted.size === 0 || wanted.has(String(root.name || '').toLowerCase()))
    .map(root => ({ name: root.name || root.path, path: root.path }))
}

const SKIPPED_KEYS = ['v20', 'unsupported', 'undecryptable', 'empty', 'invalidOrigin', 'unavailable', 'unreadable', 'truncated']

export function summarizeSkipped(skipped) {
  const detail = {}
  for (const key of SKIPPED_KEYS) detail[key] = Number(skipped?.[key]) || 0
  detail.total = SKIPPED_KEYS.reduce((sum, key) => sum + detail[key], 0)
  return detail
}

export function importPasswordsToVault({
  vault,
  roots,
  browsers,
  dpapi,
  key,
  limit = MAX_PASSWORDS,
  platform = process.platform,
} = {}) {
  if (!vault || typeof vault.upsert !== 'function' || typeof vault.assertAvailable !== 'function') {
    throw new Error('密码库不可用')
  }
  vault.assertAvailable()
  const resolved = resolvePasswordRoots({ browsers, roots })
  if (resolved.length === 0) throw new Error('未找到 Chrome 或 Edge 的用户数据目录')
  const { entries, skipped } = readChromePasswords({
    roots: resolved,
    dpapi: dpapi ?? createPowerShellDpapi({ platform }),
    key,
    limit,
    platform,
  })
  const detail = summarizeSkipped(skipped)
  const written = vault.upsert(entries)
  return {
    added: written.added,
    updated: written.updated,
    invalid: written.skipped,
    total: written.total,
    scanned: entries.length,
    skipped: detail.total + written.skipped,
    skippedDetail: detail,
    sources: resolved.map(root => root.name),
  }
}

export function discoverPasswordProfiles(root) {
  const info = rootInfo(root)
  if (!info.path) return []
  let entries
  try { entries = readdirSync(info.path, { withFileTypes: true }) } catch { return [] }
  return entries
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
    .filter(name => CHROMIUM_PROFILE_PATTERN.test(name))
    .filter(name => existsSync(join(info.path, name, 'Login Data')))
}

export function createPowerShellDpapi({ exe = 'powershell.exe', platform = process.platform, timeout = 20000 } = {}) {
  return {
    available: platform === 'win32',
    decrypt(blob) {
      if (platform !== 'win32') throw new Error('DPAPI 仅支持 Windows')
      const payload = toBuffer(blob)
      if (payload.length === 0) throw new Error('DPAPI 输入为空')
      const result = spawnSync(exe, ['-NoProfile', '-NonInteractive', '-Command', DPAPI_PS_SCRIPT], {
        input: payload.toString('base64'),
        encoding: 'utf8',
        windowsHide: true,
        timeout,
        maxBuffer: 1024 * 1024,
      })
      if (result.error) throw new Error('调用 DPAPI 失败')
      if (result.status !== 0) throw new Error('DPAPI 解密失败，请确认与浏览器使用同一 Windows 用户')
      const text = String(result.stdout ?? '').trim()
      if (!text) throw new Error('DPAPI 未返回密钥')
      const key = Buffer.from(text, 'base64')
      if (key.length !== AES_KEY_BYTES) throw new Error('DPAPI 返回的密钥长度不正确')
      return key
    },
  }
}

export function extractLocalStateKey(localStateText, dpapi) {
  let state
  try { state = JSON.parse(String(localStateText ?? '')) } catch { throw new Error('Local State 不是有效 JSON') }
  const encryptedKey = state?.os_crypt?.encrypted_key
  if (typeof encryptedKey !== 'string' || !encryptedKey.trim()) throw new Error('Local State 缺少 os_crypt.encrypted_key')
  let blob = Buffer.from(encryptedKey, 'base64')
  if (blob.subarray(0, DPAPI_PREFIX_BYTES).toString('latin1') === DPAPI_PREFIX) {
    blob = blob.subarray(DPAPI_PREFIX_BYTES)
  }
  if (blob.length === 0) throw new Error('DPAPI 密钥为空')
  if (!dpapi || typeof dpapi.decrypt !== 'function') throw new Error('DPAPI 不可用')
  const key = toBuffer(dpapi.decrypt(blob))
  if (key.length !== AES_KEY_BYTES) throw new Error('DPAPI 返回的 AES 密钥长度不正确')
  return key
}

// 只接受 Chromium v10（AES-256-GCM）；v20 为 app-bound 加密，明确跳过，不做绕过或提权。
export function decryptChromiumPassword(key, value) {
  const buffer = toBuffer(value)
  if (buffer.length === 0) return { skipped: 'empty' }
  const prefix = buffer.subarray(0, 3).toString('latin1')
  if (prefix === V20_HEADER) return { skipped: 'v20' }
  if (prefix !== V10_HEADER) return { skipped: 'unsupported' }
  const body = buffer.subarray(3)
  if (body.length < NONCE_BYTES + TAG_BYTES) return { skipped: 'undecryptable' }
  const nonce = body.subarray(0, NONCE_BYTES)
  const ciphertext = body.subarray(NONCE_BYTES, body.length - TAG_BYTES)
  const tag = body.subarray(body.length - TAG_BYTES)
  try {
    const decipher = createDecipheriv('aes-256-gcm', toBuffer(key), nonce)
    decipher.setAuthTag(tag)
    return { password: Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8') }
  } catch {
    return { skipped: 'undecryptable' }
  }
}

function normalizeOrigin(value) {
  const text = String(value ?? '').trim()
  if (!ORIGIN_PATTERN.test(text)) return ''
  try {
    const parsed = new URL(text)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return ''
    return parsed.origin
  } catch {
    return ''
  }
}

function copySqlite(source, tempDir, name) {
  const target = join(tempDir, name)
  copyFileSync(source, target)
  for (const suffix of ['-wal', '-shm']) {
    const sidecar = `${source}${suffix}`
    if (existsSync(sidecar)) copyFileSync(sidecar, `${target}${suffix}`)
  }
  return target
}

// 源文件从不被打开：先复制到临时目录，再对副本执行只读 SELECT。
function readLoginRows(source) {
  const tempDir = mkdtempSync(join(tmpdir(), 'defo-chrome-logins-'))
  let db
  try {
    const dbPath = copySqlite(source, tempDir, 'Login Data')
    db = new DatabaseSync(dbPath)
    return db.prepare('SELECT origin_url, username_value, password_value FROM logins').all()
  } finally {
    try { db?.close() } catch {}
    try { rmSync(tempDir, { recursive: true, force: true }) } catch {}
  }
}

function resolveRootKey(root, { platform, dpapi }) {
  if (platform !== 'win32') return undefined
  if (!dpapi || typeof dpapi.decrypt !== 'function' || dpapi.available === false) return undefined
  const localState = join(root.path, 'Local State')
  if (!existsSync(localState)) return undefined
  try {
    return extractLocalStateKey(readFileSync(localState, 'utf8'), dpapi)
  } catch {
    return undefined
  }
}

export function readChromePasswords({
  roots = defaultPasswordRoots(),
  dpapi = createPowerShellDpapi(),
  key: providedKey,
  limit = MAX_PASSWORDS,
  platform = process.platform,
} = {}) {
  const entries = []
  const skipped = {
    v20: 0,
    unsupported: 0,
    undecryptable: 0,
    empty: 0,
    invalidOrigin: 0,
    unavailable: 0,
    unreadable: 0,
    truncated: 0,
  }
  const max = Math.max(1, Math.min(MAX_PASSWORDS, Number(limit) || MAX_PASSWORDS))
  let fixedKey
  if (providedKey !== undefined) {
    const candidate = toBuffer(providedKey)
    if (candidate.length !== AES_KEY_BYTES) {
      skipped.unavailable += 1
      return { entries, skipped }
    }
    fixedKey = candidate
  }
  let stopped = false
  for (const rawRoot of Array.isArray(roots) ? roots : []) {
    const root = rootInfo(rawRoot)
    if (!root.path || !existsSync(root.path)) continue
    const key = fixedKey ?? resolveRootKey(root, { platform, dpapi })
    if (!key) {
      skipped.unavailable += 1
      continue
    }
    for (const profile of discoverPasswordProfiles(root)) {
      const label = `${root.name}${profile ? ` · ${profile}` : ''}`
      let rows
      try {
        rows = readLoginRows(join(root.path, profile, 'Login Data'))
      } catch {
        skipped.unreadable += 1
        continue
      }
      for (const row of rows) {
        const origin = normalizeOrigin(row?.origin_url)
        if (!origin) {
          skipped.invalidOrigin += 1
          continue
        }
        const result = decryptChromiumPassword(key, row?.password_value)
        if (result.skipped) {
          skipped[result.skipped] += 1
          continue
        }
        if (!result.password) {
          skipped.empty += 1
          continue
        }
        entries.push({
          origin,
          username: String(row?.username_value ?? '').trim().slice(0, MAX_USERNAME),
          password: result.password,
          source: label,
          profile,
        })
        if (entries.length >= max) {
          skipped.truncated += 1
          stopped = true
          break
        }
      }
      if (stopped) break
    }
    if (stopped) break
  }
  return { entries, skipped }
}

export const readChromiumPasswords = readChromePasswords