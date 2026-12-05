import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  restrictAclArgs,
  restrictFileToCurrentUser,
  windowsAccountName,
} from '../electron/secure-file.js'

test('builds a Windows account name from the environment', () => {
  assert.equal(windowsAccountName({ USERNAME: 'alice', USERDOMAIN: 'DESKTOP' }), 'DESKTOP\\alice')
  assert.equal(windowsAccountName({ USERNAME: 'alice' }), 'alice')
  assert.equal(windowsAccountName({}), '')
})

test('restricts the endpoint to the current user with icacls', () => {
  assert.deepEqual(restrictAclArgs('C:\\Temp\\agent-endpoint.json', 'DESKTOP\\alice'), [
    'C:\\Temp\\agent-endpoint.json',
    '/inheritance:r',
    '/grant:r',
    'DESKTOP\\alice:F',
  ])
})

test('reports an ACL failure instead of silently succeeding', async () => {
  const result = await restrictFileToCurrentUser('agent-endpoint.json', {
    platform: 'win32',
    env: { USERNAME: 'alice', USERDOMAIN: 'DESKTOP' },
    runner: async () => { throw new Error('access denied') },
  })
  assert.equal(result.ok, false)
  assert.match(result.error, /access denied/)
})

test('skips ACL work on non-Windows platforms', async () => {
  const result = await restrictFileToCurrentUser('agent-endpoint.json', { platform: 'linux' })
  assert.deepEqual(result, { ok: true, skipped: true })
})