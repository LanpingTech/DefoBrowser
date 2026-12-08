import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { RecoverySnapshotStore } from '../electron/recovery-snapshot.js'

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'defo-recovery-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return { dir, store: new RecoverySnapshotStore(join(dir, 'recovery-snapshot.json')) }
}

test('writes and reads a normalized snapshot', (t) => {
  const { store } = fixture(t)
  const ok = store.write({
    cleanExit: false,
    appVersion: '0.0.9',
    tasks: [{
      key: 'agent-1',
      label: '调研任务',
      kind: 'agent',
      status: 'running',
      control: 'agent',
      paused: true,
      workspaceId: 'default',
      latestAction: '打开页面',
      todos: [{ text: '收集资料', status: 'pending' }],
      updatedAt: 1234,
    }],
    approvals: [{
      id: 'approval-1',
      site: 'example.com',
      tool: 'browser_click',
      space: '默认',
      category: 'submit',
      categories: ['submit'],
      hardConfirm: true,
      summary: '不要保存这段审批摘要',
      resolve: () => {},
    }],
    activeApprovalId: 'approval-1',
  })
  assert.equal(ok, true)
  const snapshot = store.read()
  assert.equal(snapshot.version, 1)
  assert.equal(snapshot.cleanExit, false)
  assert.equal(snapshot.appVersion, '0.0.9')
  assert.equal(snapshot.tasks.length, 1)
  assert.equal(snapshot.tasks[0].key, 'agent-1')
  assert.equal(snapshot.tasks[0].paused, true)
  assert.equal(snapshot.tasks[0].todos[0].text, '收集资料')
  assert.equal(snapshot.approvals.length, 1)
  assert.equal(snapshot.approvals[0].hardConfirm, true)
  assert.equal('summary' in snapshot.approvals[0], false)
  assert.equal('resolve' in snapshot.approvals[0], false)
  assert.equal(snapshot.activeApprovalId, 'approval-1')
})

test('does not persist prompt text or page bodies', (t) => {
  const { store } = fixture(t)
  store.write({
    tasks: [{
      key: 'agent-2',
      label: '任务',
      prompt: '这是提示词原文',
      pageText: '页面正文原文',
      status: 'idle',
    }],
    prompt: '顶层提示词',
    pageText: '顶层正文',
  })
  const raw = readFileSync(store.file, 'utf8')
  assert.equal(raw.includes('提示词原文'), false)
  assert.equal(raw.includes('页面正文原文'), false)
  assert.equal(raw.includes('顶层提示词'), false)
  assert.equal(raw.includes('顶层正文'), false)
})

test('a corrupt or incompatible snapshot is ignored', (t) => {
  const { store } = fixture(t)
  writeFileSync(store.file, '{not json')
  assert.equal(store.read(), null)
  writeFileSync(store.file, JSON.stringify({ version: 99, at: new Date().toISOString() }))
  assert.equal(store.read(), null)
  writeFileSync(store.file, JSON.stringify({ version: 1, at: 'not-a-date' }))
  assert.equal(store.read(), null)
})

test('clean exit flag roundtrips and snapshot can be cleared', (t) => {
  const { store } = fixture(t)
  store.write({ cleanExit: true })
  assert.equal(store.read().cleanExit, true)
  assert.equal(store.clear(), true)
  assert.equal(store.read(), null)
  assert.equal(store.clear(), false)
})

test('prunes snapshots older than 30 days', (t) => {
  const { store } = fixture(t)
  store.write({ cleanExit: false })
  const value = JSON.parse(readFileSync(store.file, 'utf8'))
  value.at = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString()
  writeFileSync(store.file, JSON.stringify(value))
  assert.equal(store.prune(), true)
  assert.equal(store.read(), null)
  store.write({ cleanExit: false })
  assert.equal(store.prune(), false)
  assert.ok(store.read())
})

test('file mode is restricted on POSIX', { skip: process.platform === 'win32' }, (t) => {
  const { store } = fixture(t)
  store.write({ cleanExit: false })
  assert.equal(statSync(store.file).mode & 0o777, 0o600)
})