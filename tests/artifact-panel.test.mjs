import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(import.meta.dirname, '..')

// 产物分区：每项都能删、分区头能真正清空；左栏分区标题加粗；开发版图标补丁。

const railHtml = readFileSync(join(ROOT, 'electron/rail.html'), 'utf8')
const railJs = readFileSync(join(ROOT, 'electron/rail.js'), 'utf8')
const mainJs = readFileSync(join(ROOT, 'electron/main.js'), 'utf8')

test('every artifact row gets a delete button', () => {
  // 不再按 kind 过滤：下载产物和步骤截图都能单独删。
  assert.doesNotMatch(railJs, /const removable = item\.kind === '产物'/)
  assert.match(railJs, /<button class="artifact-remove row-remove" data-artifact-remove="\$\{index\}"/)
})

test('the artifact section clears everything it lists', () => {
  assert.match(railHtml, /id="artifact-clear"[^>]*>清空产物</)
  assert.doesNotMatch(railJs, /artifactClear\.hidden = !artifactItems\.some/)
  assert.match(railJs, /artifactClear\.hidden = artifactItems\.length === 0/)
  assert.match(railJs, /清空本分区里的全部文件？包括下载产物和步骤截图/)
})

test('the main process lets the rail delete step screenshots too', () => {
  assert.match(mainJs, /const inArtifacts = isPathInside\(ARTIFACTS_DIR, target\)/)
  assert.match(mainJs, /const inTrail = isPathInside\(TRAIL_DIR, target\)/)
  assert.match(mainJs, /dropTrailEntriesForScreenshots\(trailHistory, \[target\]\)/)
  assert.doesNotMatch(mainJs, /只能删除下载产物；步骤截图请通过操作轨迹清空/)
})

test('clearing artifacts removes both downloads and step screenshots', () => {
  assert.match(mainJs, /const trailShots = listFilesInDirectory\(TRAIL_DIR\)/)
  assert.match(mainJs, /clearFilesInDirectoryAsync\(ARTIFACTS_DIR\)/)
  assert.match(mainJs, /clearFilesInDirectoryAsync\(TRAIL_DIR\)/)
  assert.match(mainJs, /dropTrailEntriesForScreenshots\(trailHistory, trailShots\)/)
})

test('the sidebar refreshes the trail after an artifact is removed', () => {
  assert.match(railJs, /async function refreshTrail\(\)/)
  assert.match(railJs, /window\.workbench\.trailSteps\(\)/)
  assert.match(railJs, /await refreshTrail\(\)/)
})

test('the left rail section titles are bold', () => {
  assert.match(railHtml, /\.section-label \{[^}]*font-weight: 600/)
})

test('the development icon patch is wired into install and start', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
  assert.match(pkg.scripts.postinstall, /patch-dev-icon\.cjs/)
  assert.match(pkg.scripts.start, /patch-dev-icon\.cjs/)
  const script = readFileSync(join(ROOT, 'scripts/patch-dev-icon.cjs'), 'utf8')
  assert.match(script, /assets', 'defo\.ico'/)
  assert.match(script, /node_modules', 'electron', 'dist', 'electron\.exe'/)
  // 必须留备份并在写完后回读校验，校验不过要还原。
  assert.match(script, /defo-orig/)
  assert.match(script, /校验失败，已还原原始 electron\.exe/)
})
