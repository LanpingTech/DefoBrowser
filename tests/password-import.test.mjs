import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { importPasswordsToVault, resolvePasswordRoots, summarizeSkipped } from '../electron/chrome-passwords.js'
import { PasswordVault, VAULT_UNAVAILABLE_MESSAGE, groupVaultEntries } from '../electron/password-vault.js'

const KEY = Buffer.from('8f1c2d3e4a5b6c7d8e9f0a1b2c3d4e5f60718293a4b5c6d7e8f901a2b3c4d5e6', 'hex')

function v10(text, key = KEY, nonce = Buffer.alloc(12, 0x2a)) {
  const cipher = createCipheriv('aes-256-gcm', key, nonce)
  const body = Buffer.concat([cipher.update(String(text), 'utf8'), cipher.final()])
  return Buffer.concat([Buffer.from('v10', 'latin1'), nonce, body, cipher.getAuthTag()])
}

function fakeDpapi(key = KEY, expectedBlob) {
  return {
    available: true,
    decrypt(blob) {
      const payload = Buffer.from(blob)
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
  const root = mkdtempSync(join(tmpdir(), 'defo-password-import-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const blob = Buffer.from('synthetic-dpapi-envelope')
  const encryptedKey = Buffer.concat([Buffer.from('DPAPI', 'latin1'), blob]).toString('base64')
  writeFileSync(join(root, 'Local State'), JSON.stringify({ os_crypt: { encrypted_key: encryptedKey } }))
  for (const [profile, rows] of Object.entries(profiles)) {
    const dir = join(root, profile)
    mkdirSync(dir, { recursive: true })
    createLoginData(join(dir, 'Login Data'), rows)
  }
  return { root, blob }
}

function createFakeCrypto({ available = true, key = randomBytes(32) } = {}) {
  return {
    isEncryptionAvailable: () => available,
    encryptString(text) {
      const nonce = randomBytes(12)
      const cipher = createCipheriv('aes-256-gcm', key, nonce)
      const body = Buffer.concat([cipher.update(String(text), 'utf8'), cipher.final()])
      return Buffer.concat([nonce, body, cipher.getAuthTag()])
    },
    decryptString(buffer) {
      const data = Buffer.from(buffer)
      if (data.length < 28) throw new Error('ciphertext too short')
      const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12))
      decipher.setAuthTag(data.subarray(data.length - 16))
      return Buffer.concat([decipher.update(data.subarray(12, data.length - 16)), decipher.final()]).toString('utf8')
    },
  }
}

function tempVault(t, crypto = createFakeCrypto()) {
  const dir = mkdtempSync(join(tmpdir(), 'defo-password-import-vault-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return { dir, file: join(dir, 'passwords.bin'), vault: new PasswordVault(join(dir, 'passwords.bin'), crypto) }
}

test('resolves explicit Chrome and Edge password roots', (t) => {
  const base = mkdtempSync(join(tmpdir(), 'defo-password-roots-'))
  t.after(() => rmSync(base, { recursive: true, force: true }))
  const chrome = join(base, 'chrome')
  const edge = join(base, 'edge')
  mkdirSync(chrome)
  mkdirSync(edge)
  const roots = [
    { name: 'Chrome', path: chrome },
    { name: 'Edge', path: edge },
  ]
  assert.deepEqual(resolvePasswordRoots({ roots }), roots)
  assert.deepEqual(resolvePasswordRoots({ roots, browsers: ['edge'] }), [roots[1]])
  assert.deepEqual(resolvePasswordRoots({ roots, browsers: ['Firefox'] }), [])
})

test('imports synthetic passwords into the encrypted vault and exposes metadata only', (t) => {
  const { root } = setupRoot(t, {
    Default: [
      { origin: 'https://mail.example.com/inbox?x=1', username: 'alice@example.com', password: v10('合成密码-甲!') },
      { origin: 'https://shop.example.net/login', username: 'bob', password: v10('合成密码-乙!') },
      { origin: 'https://mail.example.com', username: 'carol', password: Buffer.concat([Buffer.from('v20', 'latin1'), randomBytes(24)]) },
      { origin: 'ftp://files.example.com', username: 'dave', password: v10('合成密码-丙!') },
      { origin: 'https://empty.example.com', username: 'erin', password: Buffer.alloc(0) },
    ],
  })
  const sourceFile = join(root, 'Default', 'Login Data')
  const before = readFileSync(sourceFile)
  const { file, vault } = tempVault(t)

  const result = importPasswordsToVault({
    vault,
    roots: [{ name: 'Chrome', path: root }],
    dpapi: fakeDpapi(KEY),
    platform: 'win32',
  })
  assert.deepEqual(result, {
    added: 2,
    updated: 0,
    invalid: 0,
    total: 2,
    scanned: 2,
    skipped: 3,
    skippedDetail: {
      v20: 1,
      unsupported: 0,
      undecryptable: 0,
      empty: 1,
      invalidOrigin: 1,
      unavailable: 0,
      unreadable: 0,
      truncated: 0,
      total: 3,
    },
    sources: ['Chrome'],
  })
  assert.deepEqual(readFileSync(sourceFile), before, 'Login Data 源文件不能被修改')
  assert.ok(existsSync(file))
  const raw = readFileSync(file, 'utf8').trim()
  assert.match(raw, /^[A-Za-z0-9+/=]+$/)
  for (const secret of ['合成', 'alice', 'bob', 'p@ss']) assert.ok(!raw.includes(secret), `密文不得包含明文 ${secret}`)
  assert.ok(!JSON.stringify(result).includes('合成'))
  assert.ok(!JSON.stringify(result).includes('alice'))

  const groups = groupVaultEntries(vault.list())
  assert.equal(groups.length, 2)
  assert.deepEqual(groups.map(group => group.site), ['https://mail.example.com', 'https://shop.example.net'])
  assert.equal(groups[0].count, 1)
  const [entry] = groups[0].entries
  assert.deepEqual(Object.keys(entry).sort(), ['id', 'source', 'updatedAt', 'username'])
  assert.equal(entry.username, 'alice@example.com')
  assert.equal(entry.source, 'Chrome · Default')
  const serialized = JSON.stringify(groups)
  assert.ok(!serialized.includes('合成'))
  assert.ok(!serialized.includes('password'))

  const again = importPasswordsToVault({
    vault,
    roots: [{ name: 'Chrome', path: root }],
    dpapi: fakeDpapi(KEY),
    platform: 'win32',
  })
  assert.equal(again.added, 0)
  assert.equal(again.updated, 2)
  assert.equal(again.total, 2)
})

test('refuses to import when the vault encryption is unavailable', (t) => {
  const { file, vault } = tempVault(t, createFakeCrypto({ available: false }))
  assert.throws(
    () => importPasswordsToVault({ vault, roots: [{ name: 'Chrome', path: 'unused' }] }),
    new RegExp(VAULT_UNAVAILABLE_MESSAGE),
  )
  assert.ok(!existsSync(file), '加密不可用时不得创建密码库文件')
})

test('reports missing browser roots and summarizes skip reasons', (t) => {
  const { vault } = tempVault(t)
  assert.throws(() => importPasswordsToVault({ vault, roots: [] }), /未找到 Chrome 或 Edge/)
  assert.deepEqual(summarizeSkipped({ v20: 2, unreadable: 1 }), {
    v20: 2,
    unsupported: 0,
    undecryptable: 0,
    empty: 0,
    invalidOrigin: 0,
    unavailable: 0,
    unreadable: 1,
    truncated: 0,
    total: 3,
  })
})