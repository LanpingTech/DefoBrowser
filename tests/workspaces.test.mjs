import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEFAULT_WORKSPACE_ID, WorkspaceStore, selectEmptyWorkspaceIds } from '../electron/workspaces.js'

test('always keeps a default workspace and a valid active id', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-workspaces-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const store = new WorkspaceStore(join(dir, 'workspaces.json'))
  assert.equal(store.get().activeId, DEFAULT_WORKSPACE_ID)
  assert.equal(store.create('工作').name, '工作')
  store.setActive('missing')
  assert.equal(store.get().activeId, DEFAULT_WORKSPACE_ID)
})

test('selects only non-default empty workspaces for batch cleanup', () => {
  const items = [
    { id: DEFAULT_WORKSPACE_ID, name: '默认' },
    { id: 'ws-empty-a', name: '空 A' },
    { id: 'ws-used', name: '有标签' },
    { id: 'ws-empty-b', name: '空 B' },
  ]
  const counts = new Map([['ws-used', 2], ['ws-empty-a', 0]])
  assert.deepEqual(selectEmptyWorkspaceIds(items, counts), ['ws-empty-a', 'ws-empty-b'])
  assert.deepEqual(selectEmptyWorkspaceIds(items, { 'ws-used': 1 }), ['ws-empty-a', 'ws-empty-b'])
  assert.deepEqual(selectEmptyWorkspaceIds([], counts), [])
})

test('persists names and active workspace, and protects the default', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-workspaces-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'workspaces.json')
  const store = new WorkspaceStore(file)
  const work = store.create('工作')
  store.setActive(work.id)
  const reloaded = new WorkspaceStore(file)
  assert.equal(reloaded.get().activeId, work.id)
  assert.equal(reloaded.get().items.length, 2)
  assert.throws(() => reloaded.remove(DEFAULT_WORKSPACE_ID))
  assert.equal(reloaded.remove(work.id), true)
  assert.equal(reloaded.get().activeId, DEFAULT_WORKSPACE_ID)
})