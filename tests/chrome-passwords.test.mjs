import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCipheriv, randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import {
  decryptChromiumPassword,
  discoverPasswordProfiles,
  extractLocalStateKey,
  readChromePasswords,
} from '../electron/chrome-passwords.js'

// 合成密钥与合成密码：全部在测试运行时生成，不触碰真实用户数据。
const KEY = Buffer.from('8f1c2d3e4a5b6c7d8e9f0a1b2c3d4e5f60718293a4b5c6d7e8f901a2b3c4d5e6', 'hex')

function v10(text, key = KEY, nonce = Buffer.alloc(12, 0x2a)) {
  const cipher = createCipheriv('aes-256-gcm', key, nonce)
  const body = Buffer.concat([cipher.update(String(text), 'utf8'), cipher.final()])
  return Buffer.concat([Buffer.from('v10', 'latin1'), nonce, body, cipher.getAuthTag()])
}

function tamper(buffer) {
  const copy = Buffer.from(buffer)
  copy[copy.length - 1] ^= 0xff
  return copy
}

function fakeDpapi(key = KEY, expectedBlob) {
  const calls = []
  return {
    available: true,
    calls,
    decrypt(blob) {
      const payload = Buffer.from(blob)
      calls.push(payload)
      if (expectedBlob && !payload.equals(expectedBlob)) throw new Error('unexpected DPAPI blob')
      return Buffer.from(key)
    },
  }
}

function createLoginData(file, rows) {
  const db = new DatabaseSync(file)
  db.exec('CREATE TABLE logins (origin_url TEXT NOT NULL, username_value TEXT, password_value BLOB)')
  const insert = db.prepare('INSERT INTO logins (origin_url, username_value, password_value) VALUES (?, ?, ?)')
  for (const row of rows) insert.run(row.origin, row.username, row.password)
  db.close()
}

function setupRoot(t, profiles) {
  const root = mkdtempSync(join(tmpdir(), 'defo-chrome-passwords-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const blob = Buffer.from('synthetic-dpapi-envelope')
  const encryptedKey = Buffer.concat([Buffer.from('DPAPI', 'latin1'), blob]).toString('base64')
  writeFileSync(join(root, 'Local State'), JSON.stringify({ os_crypt: { encrypted_key: encryptedKey } }))
  for (const [profile, rows] of Object.entries(profiles)) {
    const dir = join(root, profile)
    mkdirSync(dir, { recursive: true })
    if (rows === 'corrupt') writeFileSync(join(dir, 'Login Data'), 'not a sqlite database')
    else createLoginData(join(dir, 'Login Data'), rows)
  }
  return { root, blob }
}

test('decrypts v10 AES-256-GCM payloads and rejects tampered tags', () => {
  const sealed = v10('合成密码-甲')
  assert.equal(decryptChromiumPassword(KEY, sealed).password, '合成密码-甲')
  assert.deepEqual(decryptChromiumPassword(KEY, tamper(sealed)), { skipped: 'undecryptable' })
  assert.deepEqual(decryptChromiumPassword(randomBytes(32), sealed), { skipped: 'undecryptable' })
  assert.deepEqual(decryptChromiumPassword(KEY, Buffer.alloc(0)), { skipped: 'empty' })
  assert.deepEqual(decryptChromiumPassword(KEY, Buffer.from('v20-synthetic', 'latin1')), { skipped: 'v20' })
  assert.deepEqual(decryptChromiumPassword(KEY, Buffer.from('v11-synthetic', 'latin1')), { skipped: 'unsupported' })
  assert.deepEqual(decryptChromiumPassword(KEY, Buffer.from('v10short', 'latin1')), { skipped: 'undecryptable' })
})

test('extracts the AES key from Local State through the injected DPAPI', () => {
  const blob = Buffer.from('synthetic-dpapi-envelope')
  const state = JSON.stringify({
    os_crypt: { encrypted_key: Buffer.concat([Buffer.from('DPAPI', 'latin1'), blob]).toString('base64') },
  })
  const dpapi = fakeDpapi(KEY, blob)
  assert.deepEqual(extractLocalStateKey(state, dpapi), KEY)
  assert.equal(dpapi.calls.length, 1)
  assert.throws(() => extractLocalStateKey('{}', dpapi), /encrypted_key/)
  assert.throws(() => extractLocalStateKey(state, fakeDpapi(Buffer.alloc(16))), /长度/)
  assert.throws(() => extractLocalStateKey(state, undefined), /DPAPI/)
})

test('reads synthetic Login Data, filters non-http origins and counts skips', (t) => {
  const { root } = setupRoot(t, {
    Default: [
      { origin: 'https://mail.example.com/inbox?x=1', username: 'alice@example.com', password: v10('合成密码-A') },
      { origin: 'https://mail.example.com/login', username: 'bob', password: v10('合成密码-B') },
      { origin: 'https://mail.example.com', username: 'carol', password: Buffer.concat([Buffer.from('v20', 'latin1'), randomBytes(24)]) },
      { origin: 'https://mail.example.com', username: 'dave', password: Buffer.concat([Buffer.from('v11', 'latin1'), randomBytes(24)]) },
      { origin: 'https://mail.example.com', username: 'erin', password: tamper(v10('合成密码-E')) },
      { origin: 'ftp://files.example.com', username: 'grace', password: v10('合成密码-G') },
      { origin: 'https://shop.example.net', username: 'heidi', password: Buffer.alloc(0) },
    ],
    'Profile 1': [
      { origin: 'http://forum.example.org', username: 'ivy', password: v10('合成密码-I') },
    ],
  })
  const source = join(root, 'Default', 'Login Data')
  const before = readFileSync(source)
  const { entries, skipped } = readChromePasswords({
    roots: [{ name: 'Chrome', path: root }],
    dpapi: fakeDpapi(KEY),
    platform: 'win32',
  })
  assert.deepEqual(readFileSync(source), before, 'Login Data 源文件不能被修改')
  assert.deepEqual(discoverPasswordProfiles(root).sort(), ['Default', 'Profile 1'])

  const byUser = new Map(entries.map(entry => [entry.username, entry]))
  assert.equal(entries.length, 3)
  assert.deepEqual(byUser.get('alice@example.com'), {
    origin: 'https://mail.example.com',
    username: 'alice@example.com',
    password: '合成密码-A',
    source: 'Chrome · Default',
    profile: 'Default',
  })
  assert.equal(byUser.get('bob').origin, 'https://mail.example.com')
  assert.equal(byUser.get('bob').password, '合成密码-B')
  assert.equal(byUser.get('ivy').origin, 'http://forum.example.org')
  assert.equal(byUser.get('ivy').source, 'Chrome · Profile 1')
  assert.deepEqual(skipped, {
    v20: 1,
    unsupported: 1,
    undecryptable: 1,
    empty: 1,
    invalidOrigin: 1,
    unavailable: 0,
    unreadable: 0,
    truncated: 0,
  })
})

test('honours the entry limit and reports truncation', (t) => {
  const rows = Array.from({ length: 5 }, (_, index) => ({
    origin: `https://site${index}.example.com`,
    username: `user${index}`,
    password: v10(`合成密码-${index}`),
  }))
  const { root } = setupRoot(t, { Default: rows })
  const { entries, skipped } = readChromePasswords({
    roots: [{ name: 'Chrome', path: root }],
    dpapi: { available: false, decrypt() { throw new Error('should not be called') } },
    key: KEY,
    limit: 2,
    platform: 'win32',
  })
  assert.equal(entries.length, 2)
  assert.equal(skipped.truncated, 1)
})

test('reports unavailable on non-Windows without invoking DPAPI', (t) => {
  const { root } = setupRoot(t, { Default: [{ origin: 'https://mail.example.com', username: 'a', password: v10('合成密码') }] })
  const dpapi = fakeDpapi(KEY)
  const { entries, skipped } = readChromePasswords({ roots: [{ name: 'Chrome', path: root }], dpapi, platform: 'darwin' })
  assert.deepEqual(entries, [])
  assert.equal(skipped.unavailable, 1)
  assert.equal(dpapi.calls.length, 0)
})

test('reports unavailable when DPAPI fails and unreadable when the copy is not sqlite', (t) => {
  const { root } = setupRoot(t, {
    Default: [{ origin: 'https://mail.example.com', username: 'a', password: v10('合成密码') }],
    'Guest Profile': 'corrupt',
  })
  const failing = { available: true, decrypt() { throw new Error('DPAPI denied') } }
  const failed = readChromePasswords({ roots: [{ name: 'Edge', path: root }], dpapi: failing, platform: 'win32' })
  assert.deepEqual(failed.entries, [])
  assert.equal(failed.skipped.unavailable, 1)

  const partial = readChromePasswords({ roots: [{ name: 'Edge', path: root }], key: KEY, platform: 'win32' })
  assert.equal(partial.entries.length, 1)
  assert.equal(partial.entries[0].source, 'Edge · Default')
  assert.equal(partial.skipped.unreadable, 1)
})