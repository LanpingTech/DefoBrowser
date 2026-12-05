import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  clearFilesInDirectory,
  clearTrailState,
  isPathInside,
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
  assert.deepEqual(clearFilesInDirectory(root), { removed: 2 })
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