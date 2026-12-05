import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { createDecipheriv } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { cookieHostMatches } from './cookie-domain.mjs'

function arg(name) {
  const index = process.argv.indexOf(`--${name}`)
  return index >= 0 ? process.argv[index + 1] : undefined
}

function fail(message) {
  process.stderr.write(`chrome-import: ${message}\n`)
  process.exit(1)
}

const domainList = String(arg('domains') ?? '').trim().toLowerCase()
const domains = (domainList ? domainList.split(',') : [String(arg('domain') ?? '').trim().toLowerCase()])
  .map(value => value.trim())
  .filter(Boolean)
const userData = process.env.DEFO_CHROME_USER_DATA || join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'User Data')
const profile = String(arg('profile') ?? 'Default')

function decryptKey(encryptedKey) {
  let bytes = Buffer.from(encryptedKey, 'base64')
  if (bytes.subarray(0, 5).toString() === 'DPAPI') bytes = bytes.subarray(5)
  const payload = bytes.toString('base64')
  const script = [
    'Add-Type -AssemblyName System.Security',
    `$b=[Convert]::FromBase64String('${payload}')`,
    "$x=[System.Security.Cryptography.ProtectedData]::Unprotect($b,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser)",
    '[Convert]::ToBase64String($x)',
  ].join(';')
  const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    encoding: 'utf8',
    windowsHide: true,
  })
  if (result.status !== 0) fail('无法解密 Chrome 密钥；请确认当前 Windows 用户与 Chrome 用户一致')
  return Buffer.from(String(result.stdout).trim(), 'base64')
}

function decryptValue(key, value) {
  const buffer = Buffer.from(value)
  const prefix = buffer.subarray(0, 3).toString()
  if (prefix !== 'v10' && prefix !== 'v11') return undefined
  try {
    const nonce = buffer.subarray(3, 15)
    const tag = buffer.subarray(-16)
    const ciphertext = buffer.subarray(15, -16)
    const decipher = createDecipheriv('aes-256-gcm', key, nonce)
    decipher.setAuthTag(tag)
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
  } catch {
    return undefined
  }
}

function sameSite(value) {
  if (value === 0) return 'no_restriction'
  if (value === 1) return 'lax'
  if (value === 2) return 'strict'
  return 'unspecified'
}

let state
try {
  state = JSON.parse(readFileSync(join(userData, 'Local State'), 'utf8'))
} catch {
  fail('找不到 Chrome 配置，请确认 Chrome 已安装')
}
const encryptedKey = state?.os_crypt?.encrypted_key
if (typeof encryptedKey !== 'string') fail('Chrome 配置缺少 Cookie 密钥')
const key = decryptKey(encryptedKey)

const cookiesPath = join(userData, profile, 'Network', 'Cookies')
const fallbackPath = join(userData, profile, 'Cookies')
const source = existsSync(cookiesPath) ? cookiesPath : fallbackPath
if (!existsSync(source)) fail('找不到 Chrome Cookies 数据库')
const tempDir = mkdtempSync(join(tmpdir(), 'defo-chrome-cookies-'))
const dbPath = join(tempDir, 'Cookies')
try {
  try {
    copyFileSync(source, dbPath)
  } catch {
    fail('无法读取 Chrome Cookies；请先完全关闭 Chrome 再重试')
  }
  const db = new DatabaseSync(dbPath, { readBigInts: true })
  let rows
  try {
    rows = db.prepare('SELECT host_key,name,encrypted_value,path,expires_utc,is_secure,is_httponly,samesite FROM cookies').all()
  } catch {
    rows = db.prepare('SELECT host_key,name,encrypted_value,path,expires_utc,is_secure,is_httponly FROM cookies').all()
  }
  const cookies = []
  let skipped = 0
  const now = Date.now() / 1000
  for (const row of rows) {
    const host = String(row.host_key ?? '').replace(/^\./, '').toLowerCase()
    if (!host) continue
    if (domains.length > 0 && !domains.some(domain => cookieHostMatches(host, domain))) continue
    const value = decryptValue(key, row.encrypted_value)
    if (value === undefined) { skipped += 1; continue }
    const expires = Number(row.expires_utc ?? 0)
    const expirationDate = expires > 0 ? expires / 1_000_000 - 11644473600 : undefined
    if (expirationDate !== undefined && expirationDate <= now) continue
    const path = String(row.path || '/')
    cookies.push({
      domain: String(row.host_key || ''),
      name: String(row.name || ''),
      value,
      path,
      secure: Number(row.is_secure ?? 0) === 1,
      httpOnly: Number(row.is_httponly ?? 0) === 1,
      ...(expirationDate !== undefined ? { expirationDate } : {}),
      sameSite: sameSite(Number(row.samesite)),
    })
  }
  db.close()
  process.stdout.write(`${JSON.stringify({ cookies, skipped })}\n`)
} finally {
  try { rmSync(tempDir, { recursive: true, force: true }) } catch {}
}