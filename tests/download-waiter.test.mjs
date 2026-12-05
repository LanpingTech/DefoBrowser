import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { waitForDownload } from '../electron/download-waiter.js'

function fixture() {
  const session = new EventEmitter()
  const webContents = {
    id: 9,
    downloadURL(url) { this.requestedUrl = url },
  }
  const item = new EventEmitter()
  item.getURL = () => 'https://example.com/a.bin'
  item.getURLChain = () => ['https://example.com/a.bin']
  item.setSavePath = (value) => { item.savePath = value }
  item.getTotalBytes = () => 42
  item.cancel = () => { item.cancelled = true }
  return { session, webContents, item }
}

test('cancels the download and removes listeners on timeout', async () => {
  const { session, webContents, item } = fixture()
  const pending = waitForDownload({
    session,
    webContents,
    url: 'https://example.com/a.bin',
    savePath: 'a.bin',
    timeoutMs: 20,
  })
  session.emit('will-download', {}, item, webContents)
  assert.equal(item.savePath, 'a.bin')
  await assert.rejects(pending, /timed out/)
  assert.equal(item.cancelled, true)
  assert.equal(session.listenerCount('will-download'), 0)
  assert.equal(item.listenerCount('done'), 0)
})

test('cancels the download and removes listeners when the transfer fails', async () => {
  const { session, webContents, item } = fixture()
  const pending = waitForDownload({
    session,
    webContents,
    url: 'https://example.com/a.bin',
    savePath: 'a.bin',
    timeoutMs: 1000,
  })
  session.emit('will-download', {}, item, webContents)
  item.emit('done', {}, 'interrupted')
  await assert.rejects(pending, /download interrupted/)
  assert.equal(item.cancelled, true)
  assert.equal(session.listenerCount('will-download'), 0)
  assert.equal(item.listenerCount('done'), 0)
})

test('resolves the saved file and removes its session listener', async () => {
  const { session, webContents, item } = fixture()
  const pending = waitForDownload({
    session,
    webContents,
    url: 'https://example.com/a.bin',
    savePath: 'a.bin',
    timeoutMs: 1000,
  })
  session.emit('will-download', {}, item, webContents)
  item.emit('done', {}, 'completed')
  assert.deepEqual(await pending, { path: 'a.bin', bytes: 42 })
  assert.equal(session.listenerCount('will-download'), 0)
})

test('fails instead of using page-only matching when the URL chain is unavailable', async () => {
  const { session, webContents, item } = fixture()
  item.getURLChain = () => { throw new Error('chain unavailable') }
  item.getURL = () => 'https://cdn.example.com/final.bin'
  const pending = waitForDownload({
    session,
    webContents,
    url: 'https://example.com/a.bin',
    savePath: 'a.bin',
    timeoutMs: 1000,
  })
  session.emit('will-download', {}, item, webContents)
  await assert.rejects(pending, /chain unavailable/)
  assert.equal(item.savePath, undefined)
  assert.equal(session.listenerCount('will-download'), 0)
})

test('matches a request URL anywhere in a redirect chain', async () => {
  const { session, webContents, item } = fixture()
  item.getURLChain = () => [
    'https://example.com/a.bin',
    'https://redirect.example.com/mid',
    'https://cdn.example.com/final',
  ]
  const pending = waitForDownload({
    session,
    webContents,
    url: 'https://example.com/a.bin',
    savePath: 'a.bin',
    timeoutMs: 1000,
  })
  session.emit('will-download', {}, item, webContents)
  item.emit('done', {}, 'completed')
  assert.deepEqual(await pending, { path: 'a.bin', bytes: 42 })
})

test('binds to the first matching download and ignores later ones', async () => {
  const { session, webContents, item } = fixture()
  const later = fixture().item
  const pending = waitForDownload({
    session,
    webContents,
    url: 'https://example.com/a.bin',
    savePath: 'a.bin',
    timeoutMs: 1000,
  })
  session.emit('will-download', {}, item, webContents)
  session.emit('will-download', {}, later, webContents)
  assert.equal(later.savePath, undefined)
  item.emit('done', {}, 'completed')
  assert.deepEqual(await pending, { path: 'a.bin', bytes: 42 })
  assert.equal(later.cancelled, undefined)
})

test('ignores downloads from another page', async () => {
  const { session, webContents, item } = fixture()
  const pending = waitForDownload({
    session,
    webContents,
    url: 'https://example.com/a.bin',
    savePath: 'a.bin',
    timeoutMs: 1000,
  })
  session.emit('will-download', {}, item, { id: 10 })
  assert.equal(item.savePath, undefined)
  session.emit('will-download', {}, item, webContents)
  item.emit('done', {}, 'completed')
  assert.deepEqual(await pending, { path: 'a.bin', bytes: 42 })
})

test('falls back to the file size when getTotalBytes throws', async () => {
  const { session, webContents, item } = fixture()
  item.getTotalBytes = () => { throw new Error('boom') }
  const pending = waitForDownload({
    session,
    webContents,
    url: 'https://example.com/a.bin',
    savePath: 'defo-waiter-missing.bin',
    timeoutMs: 1000,
  })
  session.emit('will-download', {}, item, webContents)
  item.emit('done', {}, 'completed')
  assert.deepEqual(await pending, { path: 'defo-waiter-missing.bin', bytes: 0 })
  assert.equal(session.listenerCount('will-download'), 0)
})