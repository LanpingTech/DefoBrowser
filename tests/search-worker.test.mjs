import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SearchHost } from '../electron/search-host.js'

function writeIndexes(dir) {
  const bookmarkFile = join(dir, 'bookmarks.json')
  const historyFile = join(dir, 'history.json')
  writeFileSync(bookmarkFile, JSON.stringify([
    { id: 'b1', title: 'Alpha 书签', url: 'https://example.com/alpha', text: 'alpha body', folder: '', savedAt: 1 },
  ]))
  writeFileSync(historyFile, JSON.stringify([
    { id: 'h1', url: 'https://example.com/history', title: '历史页', text: 'alpha history', visitedAt: Date.now() },
  ]))
  return { bookmarkFile, historyFile }
}

test('runs bookmark and history queries in a worker', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-search-worker-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const files = writeIndexes(dir)
  const host = new SearchHost({ ...files, fallback: () => [] })
  t.after(() => host.close())
  const bookmarks = await host.search('bookmarks', 'alpha', { limit: 5 })
  const history = await host.search('history', 'alpha', { limit: 5 })
  assert.equal(bookmarks.length, 1)
  assert.equal(bookmarks[0].id, 'b1')
  assert.equal(history.length, 1)
  assert.equal(history[0].id, 'h1')
})

test('reloads an index after its file changes', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-search-worker-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const files = writeIndexes(dir)
  const host = new SearchHost({ ...files, fallback: () => [] })
  t.after(() => host.close())
  assert.equal((await host.search('bookmarks', 'alpha', { limit: 5 })).length, 1)
  await new Promise(resolve => setTimeout(resolve, 20))
  writeFileSync(files.bookmarkFile, JSON.stringify([
    { id: 'b2', title: 'Beta 书签', url: 'https://example.com/beta', text: 'beta body', folder: '', savedAt: 2 },
  ]))
  const reloaded = await host.search('bookmarks', 'beta', { limit: 5 })
  assert.equal(reloaded.length, 1)
  assert.equal(reloaded[0].id, 'b2')
})

test('falls back to the main-process index when the worker is unavailable', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-search-worker-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const files = writeIndexes(dir)
  const host = new SearchHost({ ...files, fallback: () => [{ id: 'fallback' }] })
  await host.close()
  const result = await host.searchWithFallback('bookmarks', 'alpha', { limit: 5 })
  assert.deepEqual(result, [{ id: 'fallback' }])
})