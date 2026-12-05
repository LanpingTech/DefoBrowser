import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PerPageDownloadQueue, downloadRequestMatches } from '../electron/download-queue.js'

function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

test('serializes downloads on the same page and keeps pages independent', async () => {
  const queue = new PerPageDownloadQueue()
  const first = deferred()
  const events = []
  const one = queue.run(7, async () => {
    events.push('one-start')
    await first.promise
    events.push('one-end')
    return 'one'
  })
  const two = queue.run(7, async () => {
    events.push('two-start')
    return 'two'
  })
  const three = queue.run(8, async () => {
    events.push('three')
    return 'three'
  })
  await three
  assert.deepEqual(events, ['one-start', 'three'])
  first.resolve()
  assert.equal(await one, 'one')
  assert.equal(await two, 'two')
  assert.deepEqual(events, ['one-start', 'three', 'one-end', 'two-start'])
  assert.equal(queue.has(7), false)
  assert.equal(queue.has(8), false)
})

test('a failed download does not block the next one on the same page', async () => {
  const queue = new PerPageDownloadQueue()
  await assert.rejects(queue.run(1, async () => { throw new Error('boom') }), /boom/)
  assert.equal(await queue.run(1, async () => 'next'), 'next')
})

test('matches only the target page and request URL chain', () => {
  assert.equal(downloadRequestMatches({
    pageId: 3,
    webContentsId: 3,
    url: 'https://example.com/a.bin',
    urlChain: ['https://example.com/a.bin'],
  }), true)
  assert.equal(downloadRequestMatches({
    pageId: 3,
    webContentsId: 4,
    url: 'https://example.com/a.bin',
    urlChain: ['https://example.com/a.bin'],
  }), false)
  assert.equal(downloadRequestMatches({
    pageId: 3,
    webContentsId: 3,
    url: 'https://example.com/a.bin',
    urlChain: ['https://example.com/other.bin'],
  }), false)
})

test('normalizes encoding, fragments and trailing slashes in the URL chain', () => {
  assert.equal(downloadRequestMatches({
    pageId: 3,
    webContentsId: 3,
    url: 'https://example.com/a.bin',
    urlChain: ['https://example.com/a.bin/'],
  }), true)
  assert.equal(downloadRequestMatches({
    pageId: 3,
    webContentsId: 3,
    url: 'https://example.com/a b.bin',
    urlChain: ['https://example.com/a%20b.bin'],
  }), true)
  assert.equal(downloadRequestMatches({
    pageId: 3,
    webContentsId: 3,
    url: 'https://example.com/a.bin#section',
    urlChain: ['https://example.com/a.bin'],
  }), true)
  assert.equal(downloadRequestMatches({
    pageId: 3,
    webContentsId: 3,
    url: 'https://example.com/a.bin?x=1',
    urlChain: ['https://example.com/a.bin?x=2'],
  }), false)
  assert.equal(downloadRequestMatches({
    pageId: 3,
    webContentsId: 3,
    url: 'https://example.com/a.bin',
    urlChain: ['https://example.com/start', 'https://cdn.example.com/a.bin'],
  }), false)
})