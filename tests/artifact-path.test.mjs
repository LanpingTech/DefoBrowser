import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isPathInside } from '../skills/defo-browser/scripts/artifact-path.mjs'

test('accepts files inside the artifact root and rejects escapes', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'defo-artifact-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const artifacts = join(root, 'artifacts')
  mkdirSync(artifacts)
  const file = join(artifacts, 'shot.png')
  writeFileSync(file, 'png')
  const outside = join(root, '..', 'outside.png')
  writeFileSync(outside, 'png')
  t.after(() => rmSync(outside, { force: true }))
  assert.equal(isPathInside(artifacts, file), true)
  assert.equal(isPathInside(artifacts, outside), false)
  assert.equal(isPathInside(artifacts, join(artifacts, 'missing.png')), false)
})