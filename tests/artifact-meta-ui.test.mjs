import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(import.meta.dirname, '..')
const read = file => readFileSync(join(ROOT, file), 'utf8')

test('artifact metadata is exposed to the rail and stored outside artifact files', () => {
  const main = read('electron/main.js')
  assert.match(main, /ArtifactMetaStore/)
  assert.match(main, /workbench:artifact-meta-set/)
  assert.match(main, /artifactMeta\.prune/)
  assert.match(main, /artifactMeta\.remove\(target\)/)
  assert.match(main, /item\.meta = artifactMeta\.get\(item\.path\)/)

  const preload = read('electron/rail-preload.cjs')
  assert.match(preload, /setArtifactMeta: \(filePath, payload\)/)
  assert.match(preload, /clearArtifactMeta: \(\)/)

  const rail = read('electron/rail.js')
  for (const marker of ['artifact-search', 'artifact-kind', 'artifact-time', 'artifact-tag', 'artifact-meta-modal', 'artifactFilters']) {
    assert.match(rail, new RegExp(marker))
  }
  assert.match(rail, /没有符合筛选的产物/)
})