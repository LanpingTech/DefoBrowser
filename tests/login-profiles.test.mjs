import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { LoginProfileStore } from '../electron/login-profiles.js'

function tempStore(t) {
  const dir = mkdtempSync(join(tmpdir(), 'defo-login-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return new LoginProfileStore(join(dir, 'login-profiles.json'))
}

test('adds, activates and removes site accounts', (t) => {
  const store = tempStore(t)
  const first = store.add({ site: '1688', name: 'work', loginUrl: 'https://example.com' })
  assert.equal(first.site, '1688')
  assert.equal(first.key, 'work')
  assert.equal(first.profileKey, '1688-work')
  assert.equal(store.activeAccount('1688').id, first.id)

  const second = store.add({ site: '1688', name: '账号B' })
  assert.equal(second.profileKey, '1688-b')
  store.activate('1688', second.id)
  assert.equal(store.activeAccount('1688').id, second.id)

  const list = store.list().sites
  assert.equal(list.length, 1)
  assert.equal(list[0].accounts.length, 2)
  assert.equal(list[0].activeId, second.id)

  store.remove('1688', second.id)
  assert.equal(store.activeAccount('1688').id, first.id)
  store.remove('1688', first.id)
  assert.equal(store.list().sites.length, 0)
})

test('updates display name and login URL without changing the profile key', (t) => {
  const store = tempStore(t)
  const account = store.add({ site: 'example', name: 'demo' })
  const updated = store.update({
    site: 'example',
    id: account.id,
    name: 'Demo 2',
    loginUrl: 'https://example.com/login',
  })
  assert.equal(updated.name, 'Demo 2')
  assert.equal(updated.profileKey, account.profileKey)
  assert.equal(updated.loginUrl, 'https://example.com/login')
})

test('rejects invalid site identifiers', (t) => {
  const store = tempStore(t)
  assert.throws(() => store.add({ site: 'Bad Site', name: 'x' }))
  assert.throws(() => store.add({ site: 'ok', name: '' }))
})