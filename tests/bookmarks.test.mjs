import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BookmarkStore } from '../electron/bookmarks.js'

test('imports unique http bookmarks and skips duplicates', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-bookmarks-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const store = new BookmarkStore(join(dir, 'bookmarks.json'))
  const result = store.importItems([
    { title: '示例', url: 'https://example.com/a', folder: '工作' },
    { title: '重复', url: 'https://example.com/a', folder: '其他' },
    { title: '无效', url: 'chrome://settings' },
  ])
  assert.deepEqual({ imported: result.imported, skipped: result.skipped }, { imported: 1, skipped: 2 })
  assert.equal(store.list().length, 1)
})

test('persists bookmarks and removes one item', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-bookmarks-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'bookmarks.json')
  const store = new BookmarkStore(file)
  store.importItems([{ title: '页面', url: 'https://example.com/a', folder: '默认' }])
  const id = store.list()[0].id
  const reloaded = new BookmarkStore(file)
  assert.equal(reloaded.list().length, 1)
  assert.equal(reloaded.remove(id), true)
  assert.equal(new BookmarkStore(file).list().length, 0)
})

test('clears bookmarks, persists the empty list and allows importing again', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-bookmarks-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'bookmarks.json')
  const store = new BookmarkStore(file)
  store.importItems([
    { title: 'A', url: 'https://a.example.com/', folder: '工作' },
    { title: 'B', url: 'https://b.example.com/', folder: '工作' },
  ])
  assert.deepEqual(store.clear(), { removed: 2 })
  assert.deepEqual(store.list(), [])
  assert.deepEqual(new BookmarkStore(file).list(), [])
  assert.equal(store.importItems([{ title: 'C', url: 'https://c.example.com/' }]).imported, 1)
  assert.equal(store.list().length, 1)
})