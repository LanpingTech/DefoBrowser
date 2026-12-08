import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { LocalTrash } from '../electron/local-trash.js'

function fixture(t, now = () => Date.now()) {
  const dir = mkdtempSync(join(tmpdir(), 'defo-trash-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const trash = new LocalTrash({
    file: join(dir, 'trash.json'),
    dir: join(dir, 'files'),
    now,
  })
  return { dir, trash }
}

test('stores bookmark/workspace-style items and lists by type', (t) => {
  const { trash } = fixture(t)
  const bookmark = trash.add({ type: 'bookmark', name: '示例', data: { url: 'https://example.com' } })
  const workspace = trash.add({ type: 'workspace', name: '工作', data: { id: 'w1' } })
  assert.equal(trash.list().length, 2)
  assert.equal(trash.list('bookmark')[0].id, bookmark.id)
  assert.equal(trash.list('workspace')[0].id, workspace.id)
  assert.equal(trash.list('artifact').length, 0)
  assert.throws(() => trash.add({ type: 'unknown' }), /不支持/)
})

test('moves an artifact into the trash and restores it', (t) => {
  const { dir, trash } = fixture(t)
  const artifacts = join(dir, 'artifacts')
  mkdirSync(artifacts, { recursive: true })
  const file = join(artifacts, 'report.txt')
  writeFileSync(file, 'hello')
  const item = trash.add({ type: 'artifact', name: 'report.txt', filePath: file })
  assert.equal(existsSync(file), false)
  assert.ok(item.id)
  const restored = trash.restoreFile(item.id)
  assert.equal(restored, file)
  assert.equal(readFileSync(file, 'utf8'), 'hello')
  assert.equal(trash.drop(item.id), true)
  assert.equal(trash.list().length, 0)
})

test('restores to a sibling name when the original path is occupied', (t) => {
  const { dir, trash } = fixture(t)
  const file = join(dir, 'a.txt')
  writeFileSync(file, 'old')
  const item = trash.add({ type: 'artifact', name: 'a.txt', filePath: file })
  writeFileSync(file, 'new')
  const restored = trash.restoreFile(item.id)
  assert.notEqual(restored, file)
  assert.equal(readFileSync(restored, 'utf8'), 'old')
  assert.equal(readFileSync(file, 'utf8'), 'new')
})

test('take drops the record and returns its data', (t) => {
  const { trash } = fixture(t)
  const item = trash.add({ type: 'workflow', name: '妙招', data: { name: '妙招', steps: [] } })
  const taken = trash.take(item.id)
  assert.equal(taken.type, 'workflow')
  assert.equal(taken.data.name, '妙招')
  assert.equal(trash.get(item.id), undefined)
})

test('batch add writes once and reports invalid records', (t) => {
  const { trash } = fixture(t)
  const result = trash.addMany([
    { type: 'bookmark', name: 'a', data: {} },
    { type: 'bookmark', name: 'b', data: {} },
    { type: 'unknown', name: 'bad' },
  ])
  assert.equal(result.items.length, 2)
  assert.equal(result.failed, 1)
  assert.equal(trash.list('bookmark').length, 2)
})

test('prunes items older than 30 days and clears by type', (t) => {
  let now = Date.now()
  const { trash } = fixture(t, () => now)
  const old = trash.add({ type: 'bookmark', name: '旧', data: {} })
  now += 31 * 24 * 60 * 60 * 1000
  const fresh = trash.add({ type: 'bookmark', name: '新', data: {} })
  trash.add({ type: 'toolkit', name: '工具', data: {} })
  assert.equal(trash.prune(), 1)
  assert.equal(trash.get(old.id), undefined)
  assert.ok(trash.get(fresh.id))
  assert.equal(trash.clear('bookmark'), 1)
  assert.equal(trash.list('bookmark').length, 0)
  assert.equal(trash.list('toolkit').length, 1)
})

test('a corrupt trash file is ignored and new items still save', (t) => {
  const { dir, trash } = fixture(t)
  writeFileSync(trash.file, '{bad')
  const reloaded = new LocalTrash({ file: trash.file, dir: join(dir, 'files') })
  assert.deepEqual(reloaded.list(), [])
  reloaded.add({ type: 'bookmark', name: 'x', data: {} })
  assert.equal(reloaded.list().length, 1)
})