import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  clearFilesInDirectory,
  clearTrailState,
  dropTrailEntriesForScreenshots,
  isPathInside,
  listFilesInDirectory,
  removeFileInside,
} from '../electron/artifact-cleanup.js'

function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'defo-artifact-cleanup-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('accepts only paths strictly inside the allowed root', (t) => {
  const root = tempDir(t)
  const outside = tempDir(t)
  assert.equal(isPathInside(root, join(root, 'a.txt')), true)
  assert.equal(isPathInside(root, join(root, 'nested', 'a.txt')), true)
  assert.equal(isPathInside(root, root), false)
  assert.equal(isPathInside(root, join(outside, 'a.txt')), false)
  assert.equal(isPathInside(root, join(root, '..', 'a.txt')), false)
})

test('removes a regular file only when it is inside the root', (t) => {
  const root = tempDir(t)
  const outside = tempDir(t)
  const file = join(root, 'a.txt')
  writeFileSync(file, 'x')
  assert.deepEqual(removeFileInside(file, root), { ok: true })
  assert.equal(existsSync(file), false)
  assert.equal(removeFileInside(file, root).ok, false)

  const outsideFile = join(outside, 'b.txt')
  writeFileSync(outsideFile, 'x')
  assert.equal(removeFileInside(outsideFile, root).error, 'outside')
  assert.ok(existsSync(outsideFile))

  const folder = join(root, 'folder')
  mkdirSync(folder)
  assert.equal(removeFileInside(folder, root).error, 'not-file')
  assert.ok(existsSync(folder))
})

test('clears top-level files and leaves subdirectories alone', (t) => {
  const root = tempDir(t)
  writeFileSync(join(root, 'a.txt'), 'a')
  writeFileSync(join(root, 'b.png'), 'b')
  mkdirSync(join(root, 'sub'))
  writeFileSync(join(root, 'sub', 'c.txt'), 'c')
  // 现在会回报失败数量，方便界面提示「有 N 个文件删不掉」。
  assert.deepEqual(clearFilesInDirectory(root), { removed: 2, failed: 0 })
  assert.deepEqual(readdirSync(root), ['sub'])
  assert.ok(existsSync(join(root, 'sub', 'c.txt')))
})

test('clears the in-memory trail history and its screenshot files together', (t) => {
  const dir = tempDir(t)
  writeFileSync(join(dir, 'trail-1.png'), '1')
  writeFileSync(join(dir, 'trail-2.png'), '2')
  const history = [{ step: 1 }, { step: 2 }, { step: 3 }]
  assert.deepEqual(clearTrailState(history, dir), { entries: 3, files: 2 })
  assert.deepEqual(history, [])
  assert.deepEqual(readdirSync(dir), [])
})

test('lists the files in a directory without recursing', (t) => {
  const root = tempDir(t)
  writeFileSync(join(root, 'a.png'), 'a')
  writeFileSync(join(root, 'b.txt'), 'b')
  mkdirSync(join(root, 'sub'))
  writeFileSync(join(root, 'sub', 'c.txt'), 'c')
  const files = listFilesInDirectory(root).map(file => file.split(/[\\/]/).pop())
  assert.deepEqual(files.sort(), ['a.png', 'b.txt'])
})

test('listFilesInDirectory returns an empty list for a missing folder', () => {
  assert.deepEqual(listFilesInDirectory(join(tmpdir(), 'defo-not-here-at-all')), [])
})

test('drops only the trail entries that reference deleted screenshots', (t) => {
  const dir = tempDir(t)
  const shot1 = join(dir, 'trail-1.png')
  const shot2 = join(dir, 'trail-2.png')
  writeFileSync(shot1, '1')
  writeFileSync(shot2, '2')
  const history = [
    { step: 1, action: 'click', screenshot: shot1 },
    { step: 2, action: 'navigate' },
    { step: 3, action: 'scroll', screenshot: shot2 },
  ]
  const removed = dropTrailEntriesForScreenshots(history, [shot1])
  assert.equal(removed, 1)
  assert.deepEqual(history.map(entry => entry.step), [2, 3])

  const removedAll = dropTrailEntriesForScreenshots(history, [shot2])
  assert.equal(removedAll, 1)
  assert.deepEqual(history.map(entry => entry.step), [2])
})

test('keeps every trail entry when no screenshot is deleted', () => {
  const history = [{ step: 1, screenshot: 'C:/tmp/a.png' }]
  assert.equal(dropTrailEntriesForScreenshots(history, []), 0)
  assert.equal(dropTrailEntriesForScreenshots(history, ['']), 0)
  assert.equal(history.length, 1)
})