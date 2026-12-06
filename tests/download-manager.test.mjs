import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DownloadManager } from '../electron/download-manager.js'

class FakeSession extends EventEmitter {}

class FakeItem extends EventEmitter {
  constructor({ filename = '报告.pdf', url = 'https://example.com/report.pdf', total = 100 } = {}) {
    super()
    this.filename = filename
    this.url = url
    this.total = total
    this.received = 0
    this.paused = false
    this.savePath = ''
    this.done = false
  }
  getFilename() { return this.filename }
  getURL() { return this.url }
  getMimeType() { return 'application/pdf' }
  getTotalBytes() { return this.total }
  getReceivedBytes() { return this.received }
  isPaused() { return this.paused }
  getSavePath() { return this.savePath }
  setSavePath(path) { this.savePath = path }
}

function makeManager(t, overrides = {}) {
  const changes = []
  const manager = new DownloadManager({
    onChange: snapshot => changes.push(snapshot),
    resolveContext: () => ({ label: '示例页', kind: 'human', id: 'view-1' }),
    openPath: async () => '',
    showItemInFolder: () => {},
    throttleMs: 0,
    ...overrides,
  })
  t.after(() => manager.dispose())
  return { manager, changes }
}

test('tracks a download from will-download through completion', (t) => {
  const { manager, changes } = makeManager(t)
  const session = new FakeSession()
  manager.watch(session)
  const item = new FakeItem()
  session.emit('will-download', {}, item, { id: 1 })

  assert.equal(manager.snapshot().length, 1)
  assert.equal(manager.snapshot()[0].filename, '报告.pdf')
  assert.equal(manager.snapshot()[0].tabLabel, '示例页')
  assert.equal(manager.snapshot()[0].state, 'progressing')
  assert.ok(changes.length >= 1)

  item.received = 40
  item.emit('updated', {}, 'progressing')
  assert.equal(manager.snapshot()[0].receivedBytes, 40)
  assert.equal(manager.snapshot()[0].totalBytes, 100)

  const dir = mkdtempSync(join(tmpdir(), 'defo-download-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  item.savePath = join(dir, 'report.pdf')
  writeFileSync(item.savePath, 'ok')
  item.received = 100
  item.emit('done', {}, 'completed')

  const done = manager.snapshot()[0]
  assert.equal(done.state, 'completed')
  assert.equal(done.canOpen, true)
})

test('opens only completed files and reports missing records', async (t) => {
  const { manager } = makeManager(t)
  const session = new FakeSession()
  manager.watch(session)
  const item = new FakeItem()
  session.emit('will-download', {}, item, { id: 1 })
  const id = manager.snapshot()[0].id

  assert.deepEqual(await manager.open(id), { ok: false, error: '文件尚未下载完成' })
  assert.equal(manager.showInFolder('missing').ok, false)
  assert.equal(manager.remove('missing').ok, false)

  const dir = mkdtempSync(join(tmpdir(), 'defo-download-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  item.savePath = join(dir, 'report.pdf')
  writeFileSync(item.savePath, 'ok')
  item.emit('done', {}, 'completed')
  assert.equal((await manager.open(id)).ok, true)
  assert.equal(manager.showInFolder(id).ok, true)
})

test('removes one record and clears all records without touching files', (t) => {
  const { manager } = makeManager(t)
  const session = new FakeSession()
  manager.watch(session)
  session.emit('will-download', {}, new FakeItem({ filename: 'a.txt' }), { id: 1 })
  session.emit('will-download', {}, new FakeItem({ filename: 'b.txt' }), { id: 2 })
  assert.equal(manager.snapshot().length, 2)
  const first = manager.snapshot()[0].id
  assert.equal(manager.remove(first).ok, true)
  assert.equal(manager.snapshot().length, 1)
  assert.equal(manager.clear().ok, true)
  assert.equal(manager.snapshot().length, 0)
})

test('uses a supplied save path without showing a save dialog', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-download-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const target = join(dir, 'report.pdf')
  const { manager } = makeManager(t, { savePathFor: () => target })
  const session = new FakeSession()
  manager.watch(session)
  const item = new FakeItem()
  session.emit('will-download', {}, item, { id: 1 })
  assert.equal(item.savePath, target)
  writeFileSync(target, 'ok')
  item.emit('done', {}, 'completed')
  assert.equal((await manager.open(manager.snapshot()[0].id)).ok, true)
})

test('falls back to a generic label and stops watching after dispose', (t) => {
  const { manager } = makeManager(t, { resolveContext: () => ({}) })
  const session = new FakeSession()
  manager.watch(session)
  session.emit('will-download', {}, new FakeItem(), null)
  assert.equal(manager.snapshot()[0].tabLabel, '当前页面')
  manager.dispose()
  session.emit('will-download', {}, new FakeItem({ filename: 'late.txt' }), null)
  assert.equal(manager.snapshot().length, 1)
})

test('uses the lower of current and reported total without shrinking', (t) => {
  const { manager } = makeManager(t)
  const session = new FakeSession()
  manager.watch(session)
  const item = new FakeItem({ total: 0 })
  session.emit('will-download', {}, item, null)
  item.total = 500
  item.received = 50
  item.emit('updated', {}, 'progressing')
  assert.equal(manager.snapshot()[0].totalBytes, 500)
  item.total = 0
  item.emit('updated', {}, 'progressing')
  assert.equal(manager.snapshot()[0].totalBytes, 500)
})