import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PasswordVault, VAULT_UNAVAILABLE_MESSAGE } from '../electron/password-vault.js'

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
  const dir = mkdtempSync(join(tmpdir(), 'defo-password-vault-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'passwords.bin')
  return { dir, file, vault: new PasswordVault(file, crypto) }
}

const ENTRIES = [
  { origin: 'https://mail.example.com/login', username: 'alice@example.com', password: 'p@ss-合成-甲!', source: 'Chrome · Default' },
  { origin: 'http://forum.example.org/', username: 'bob', password: 'p@ss-合成-乙!', source: 'Edge · Default' },
]

test('stores ciphertext only and list exposes metadata without passwords', (t) => {
  const { file, vault } = tempVault(t)
  assert.ok(!existsSync(file))
  const result = vault.upsert(ENTRIES)
  assert.deepEqual(result, { added: 2, updated: 0, skipped: 0, total: 2 })

  const raw = readFileSync(file, 'utf8').trim()
  assert.match(raw, /^[A-Za-z0-9+/=]+$/)
  for (const secret of ['p@ss', 'alice', 'bob', '合成']) {
    assert.ok(!raw.includes(secret), `文件不得出现明文片段 ${secret}`)
  }

  const list = vault.list()
  assert.equal(list.length, 2)
  for (const item of list) {
    assert.deepEqual(Object.keys(item).sort(), ['createdAt', 'id', 'origin', 'source', 'updatedAt', 'username'])
    assert.equal('password' in item, false)
  }
  const serialized = JSON.stringify(list)
  assert.ok(!serialized.includes('p@ss'))
  assert.ok(!serialized.includes('合成'))
  const alice = list.find(item => item.username === 'alice@example.com')
  assert.equal(alice.origin, 'https://mail.example.com')
  assert.equal(alice.source, 'Chrome · Default')

  const revealed = vault.getPassword(alice.id)
  assert.deepEqual(revealed, {
    id: alice.id,
    origin: 'https://mail.example.com',
    username: 'alice@example.com',
    password: 'p@ss-合成-甲!',
  })
  assert.equal(vault.getPassword('missing'), undefined)
})

test('dedupes by normalized origin and username and keeps ids stable', (t) => {
  const { vault } = tempVault(t)
  vault.upsert(ENTRIES)
  const first = vault.list()

  const result = vault.upsert([
    { origin: 'https://mail.example.com/other-path', username: 'alice@example.com', password: 'new-合成-丙!', source: 'Chrome · Profile 1' },
    { origin: 'http://forum.example.org', username: ' bob ', password: 'bob-合成-丁!' },
  ])
  assert.deepEqual(result, { added: 0, updated: 2, skipped: 0, total: 2 })

  const second = vault.list()
  assert.equal(second.length, 2)
  const before = first.find(item => item.username === 'alice@example.com')
  const after = second.find(item => item.username === 'alice@example.com')
  assert.equal(after.id, before.id)
  assert.equal(after.createdAt, before.createdAt)
  assert.equal(after.source, 'Chrome · Profile 1')
  assert.equal(vault.getPassword(before.id).password, 'new-合成-丙!')
  assert.equal(vault.getPassword(second.find(item => item.username === 'bob').id).password, 'bob-合成-丁!')
})

test('returns empty results for corrupt or undecryptable files', (t) => {
  const { file, vault } = tempVault(t)
  writeFileSync(file, 'not base64 at all @@@')
  assert.deepEqual(vault.list(), [])
  assert.equal(vault.getPassword('anything'), undefined)

  const writer = new PasswordVault(file, createFakeCrypto())
  writer.upsert(ENTRIES)
  const reader = new PasswordVault(file, createFakeCrypto())
  assert.deepEqual(reader.list(), [])
  assert.equal(reader.getPassword(writer.list()[0].id), undefined)
})

test('rejects reads and writes when encryption is unavailable', (t) => {
  const crypto = createFakeCrypto({ available: false })
  const { file, vault } = tempVault(t, crypto)
  assert.throws(() => vault.list(), new RegExp(VAULT_UNAVAILABLE_MESSAGE))
  assert.throws(() => vault.getPassword('id'), new RegExp(VAULT_UNAVAILABLE_MESSAGE))
  assert.throws(() => vault.upsert(ENTRIES), new RegExp(VAULT_UNAVAILABLE_MESSAGE))
  assert.throws(() => vault.clear(), new RegExp(VAULT_UNAVAILABLE_MESSAGE))
  assert.ok(!existsSync(file), '加密不可用时不得落盘任何文件')
  assert.throws(() => new PasswordVault(file, undefined).list(), new RegExp(VAULT_UNAVAILABLE_MESSAGE))
})

test('removes entries and persists across instances', (t) => {
  const crypto = createFakeCrypto()
  const { file, vault } = tempVault(t, crypto)
  vault.upsert(ENTRIES)
  const target = vault.list().find(item => item.username === 'bob')
  const removed = vault.remove(target.id)
  assert.deepEqual(Object.keys(removed).sort(), ['createdAt', 'id', 'origin', 'source', 'updatedAt', 'username'])
  assert.equal('password' in removed, false)
  assert.equal(vault.remove(target.id), undefined)

  const reopened = new PasswordVault(file, crypto)
  assert.equal(reopened.list().length, 1)
  assert.equal(reopened.getPassword(target.id), undefined)
  assert.equal(reopened.getPassword(vault.list()[0].id).password, 'p@ss-合成-甲!')
})

test('skips invalid entries without creating a store', (t) => {
  const { file, vault } = tempVault(t)
  const result = vault.upsert([
    { origin: 'ftp://files.example.com', username: 'a', password: 'secret-合成!' },
    { origin: 'https://ok.example.com', username: 'b', password: '' },
    { origin: 'not-a-url', username: 'c', password: 'secret-合成!' },
  ])
  assert.deepEqual(result, { added: 0, updated: 0, skipped: 3, total: 0 })
  assert.ok(!existsSync(file))
})

test('clears the vault but keeps the encrypted file format', (t) => {
  const { file, vault } = tempVault(t)
  vault.upsert(ENTRIES)
  assert.equal(vault.list().length, 2)
  assert.deepEqual(vault.clear(), { removed: 2 })
  assert.deepEqual(vault.list(), [])
  const raw = readFileSync(file, 'utf8').trim()
  assert.ok(raw.length > 0)
  assert.match(raw, /^[A-Za-z0-9+/=]+$/)
  for (const secret of ['p@ss', 'alice', 'bob', '合成']) {
    assert.ok(!raw.includes(secret), `清空后的密文不得包含明文 ${secret}`)
  }
  assert.deepEqual(new PasswordVault(file, createFakeCrypto()).list(), [])
  assert.deepEqual(vault.clear(), { removed: 0 })
})