import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEFAULT_STALE_MS, acquireInstanceLock, readInstanceLock } from '../electron/instance-guard.js'

function tempLock(t) {
  const dir = mkdtempSync(join(tmpdir(), 'defo-instance-lock-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return join(dir, 'instance.lock')
}

test('acquires a lock and blocks a second live instance', (t) => {
  const file = tempLock(t)
  const first = acquireInstanceLock({ file, pid: 111, now: 1000, isAlive: () => true })
  assert.equal(first.ok, true)
  assert.ok(existsSync(file))
  const record = readInstanceLock(file)
  assert.equal(record.pid, 111)
  assert.equal(record.token, first.token)

  const second = acquireInstanceLock({ file, pid: 222, now: 2000, isAlive: () => true })
  assert.equal(second.ok, false)
  assert.equal(second.reason, 'busy')
  assert.equal(second.owner.pid, 111)
  assert.equal(readFileSync(file, 'utf8').includes(first.token), true)

  assert.equal(first.refresh(3000), true)
  assert.equal(readInstanceLock(file).heartbeatAt, 3000)
  first.release()
  assert.equal(existsSync(file), false)
})

test('takes over a lock whose owner process is gone', (t) => {
  const file = tempLock(t)
  const first = acquireInstanceLock({ file, pid: 111, now: 1000, isAlive: () => true })
  assert.equal(first.ok, true)
  const second = acquireInstanceLock({ file, pid: 222, now: 1001, isAlive: pid => pid === 222 })
  assert.equal(second.ok, true)
  assert.equal(readInstanceLock(file).pid, 222)
  assert.equal(first.refresh(2000), false, 'old owner must not overwrite the new lock')
  second.release()
})

test('takes over a lock with a stale heartbeat even if the pid is alive', (t) => {
  const file = tempLock(t)
  const first = acquireInstanceLock({ file, pid: 111, now: 1000, isAlive: () => true })
  assert.equal(first.ok, true)
  const second = acquireInstanceLock({
    file,
    pid: 222,
    now: 1000 + DEFAULT_STALE_MS + 1,
    isAlive: () => true,
  })
  assert.equal(second.ok, true)
  assert.equal(readInstanceLock(file).pid, 222)
  second.release()
})

test('the previous owner cannot release a lock taken over by another instance', (t) => {
  const file = tempLock(t)
  const first = acquireInstanceLock({ file, pid: 111, now: 1000, isAlive: () => true })
  assert.equal(first.ok, true)
  const second = acquireInstanceLock({ file, pid: 222, now: 1100, isAlive: pid => pid === 222 })
  assert.equal(second.ok, true)
  assert.equal(first.release(), false)
  assert.ok(existsSync(file))
  assert.equal(readInstanceLock(file).pid, 222)
  second.release()
  assert.equal(existsSync(file), false)
})

test('recovers a recently corrupted lock only after the grace window', (t) => {
  const file = tempLock(t)
  writeFileSync(file, '{broken')
  const now = Date.now()
  const busy = acquireInstanceLock({ file, pid: 222, now, isAlive: () => true })
  assert.equal(busy.ok, false)
  assert.equal(busy.reason, 'starting')

  const old = new Date(now - 10_000)
  utimesSync(file, old, old)
  const taken = acquireInstanceLock({ file, pid: 333, now, isAlive: () => true })
  assert.equal(taken.ok, true)
  assert.equal(readInstanceLock(file).pid, 333)
  taken.release()
})

test('requires a lock file path', () => {
  assert.throws(() => acquireInstanceLock({}), /lock file is required/)
})

test('main acquires the global lock before the Electron lock and releases it on shutdown', () => {
  const main = readFileSync(join(import.meta.dirname, '..', 'electron', 'main.js'), 'utf8')
  const acquireIndex = main.indexOf('acquireInstanceLock({ file: INSTANCE_LOCK_FILE })')
  const electronIndex = main.indexOf('app.requestSingleInstanceLock()')
  assert.ok(acquireIndex > 0, 'global lock is not acquired')
  assert.ok(electronIndex > acquireIndex, 'Electron lock must run after the global lock')
  assert.match(main, /const canStart = hasSingleInstanceLock && instanceLock\.ok/)
  assert.match(main, /clearInterval\(instanceHeartbeat\); instanceLock\.release\(\)/)
  assert.match(main, /appData'\), 'DefoBrowser', 'instance\.lock'/)
  assert.match(main, /instanceLock\.ensure\(\)/)
})

test('ensure refreshes, recreates a missing lock, and refuses a stolen lock', (t) => {
  const file = tempLock(t)
  const first = acquireInstanceLock({ file, pid: 111, now: 1000, isAlive: () => true })
  assert.equal(first.ok, true)
  assert.equal(first.ensure(2000), true)
  assert.equal(readInstanceLock(file).heartbeatAt, 2000)

  rmSync(file)
  assert.equal(first.ensure(3000), true)
  assert.equal(readInstanceLock(file).token, first.token)

  const second = acquireInstanceLock({ file, pid: 222, now: 3000 + DEFAULT_STALE_MS + 1, isAlive: () => true })
  assert.equal(second.ok, true)
  assert.equal(first.ensure(4000 + DEFAULT_STALE_MS + 1), false)
  assert.equal(readInstanceLock(file).pid, 222)
  second.release()
})