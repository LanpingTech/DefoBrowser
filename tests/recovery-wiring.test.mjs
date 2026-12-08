import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const main = readFileSync(join(ROOT, 'electron', 'main.js'), 'utf8')
const host = readFileSync(join(ROOT, 'electron', 'view-host.js'), 'utf8')

test('main snapshots task and approval state and restores on startup', () => {
  assert.match(main, /new RecoverySnapshotStore\(RECOVERY_SNAPSHOT_FILE\)/)
  assert.match(main, /function writeRecoverySnapshot/)
  assert.match(main, /function recoverApplicationState/)
  assert.match(main, /viewHost\?\.restoreTaskStates\(snapshot\.tasks\)/)
  assert.match(main, /scheduleRecoverySnapshot\(\)/)
  assert.match(main, /recoverApplicationState\(\)/)
})

test('clean shutdown marks the snapshot clean', () => {
  assert.match(main, /writeRecoverySnapshot\(\{ cleanExit: true \}\)/)
})

test('recovery notice is shown and abandoned approvals are not re-prompted', () => {
  assert.match(main, /上次异常退出/)
  assert.match(main, /不会重复弹出/)
  assert.match(main, /workbench:topbar-toast/)
  assert.doesNotMatch(main, /agentApprovalQueue\.push\(snapshot/)
})

test('view host restores only agent task cards, never human tabs or views', () => {
  assert.match(host, /restoreTaskStates\(tasks = \[\]\)/)
  assert.match(host, /task\.kind === 'human'\) continue/)
  assert.doesNotMatch(host, /restoreTaskStates[\s\S]{0,500}createView\(/)
})