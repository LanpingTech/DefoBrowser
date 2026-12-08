import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ArtifactMetaStore } from '../electron/artifact-meta.js'

function makeStore(t) {
  const dir = mkdtempSync(join(tmpdir(), 'defo-artifact-meta-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'artifact-meta.json')
  return { store: new ArtifactMetaStore(file), file }
}

test('stores tags, notes and archive without touching the artifact file', (t) => {
  const { store, file } = makeStore(t)
  const artifact = join(file, '..', 'download.txt')
  const meta = store.set(artifact, { tags: ['截图', '截图', '任务 A'], note: '  备注  ', archive: '任务 A' })
  assert.deepEqual(meta.tags, ['截图', '任务 A'])
  assert.equal(meta.note, '备注')
  const reloaded = new ArtifactMetaStore(file)
  assert.deepEqual(reloaded.get(artifact), meta)
})

test('removes metadata with the artifact and prunes orphans', (t) => {
  const { store } = makeStore(t)
  const first = join(tmpdir(), 'defo-artifact-first.txt')
  const second = join(tmpdir(), 'defo-artifact-second.txt')
  store.set(first, { tags: ['a'] })
  store.set(second, { tags: ['b'] })
  assert.equal(store.remove(first), true)
  assert.equal(store.get(first).tags.length, 0)
  assert.equal(store.prune(new Set([second])), 0)
  assert.equal(store.prune(new Set()), 1)
  assert.equal(store.list().length, 0)
})

test('empty metadata removes the entry and limits tags', (t) => {
  const { store } = makeStore(t)
  const artifact = join(tmpdir(), 'defo-artifact-empty.txt')
  store.set(artifact, { tags: ['x'], note: 'n' })
  assert.deepEqual(store.set(artifact, { tags: '', note: '', archive: '' }), { tags: [], note: '', archive: '' })
  const many = Array.from({ length: 40 }, (_, index) => `tag-${index}`)
  const meta = store.set(artifact, { tags: many })
  assert.equal(meta.tags.length, 20)
})