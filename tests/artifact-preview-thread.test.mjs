import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(import.meta.dirname, '..')

// 产物缩略图不能在主进程解码：主进程只列目录，图片解码交给渲染进程那条线程。
// 主进程再解码一次上百张 PNG，就会把整个应用卡住几秒。

const mainJs = readFileSync(join(ROOT, 'electron/main.js'), 'utf8')
const railJs = readFileSync(join(ROOT, 'electron/rail.js'), 'utf8')
const regression = readFileSync(join(ROOT, 'scripts/qa-rail-regression.mjs'), 'utf8')

test('the main process no longer decodes artifact thumbnails', () => {
  assert.doesNotMatch(mainJs, /nativeImage\.createFromPath\(item\.path\)/)
  assert.doesNotMatch(mainJs, /artifactThumbCache/)
  assert.doesNotMatch(railJs, /item\.thumbnail/)
})

test('artifact previews go through the local preview protocol', () => {
  assert.match(mainJs, /protocol\.handle\('defo-local'/)
  assert.match(mainJs, /isAllowedArtifactPath\(target\)/)
  assert.match(mainJs, /item\.previewUrl = localPreviewUrl\(item\.path\)/)
  assert.match(mainJs, /net\.fetch\(pathToFileURL\(target\)\.toString\(\)\)/)
  assert.match(railJs, /item\.previewUrl/)
  assert.match(railJs, /startsWith\('defo-local:\/\/'\)/)
})

test('the rail regression covers every section with a delete button', () => {
  for (const section of [
    '工作区', '标签分组', '智能体任务', '登录账号', '已保存密码', '书签', '妙招', '站点工具包', '站点策略', '产物',
  ]) {
    assert.match(regression, new RegExp(`deleteAndConfirm\\(selector, '${section}'\\)`))
  }
})

test('the rail regression verifies the data really disappears', () => {
  assert.match(regression, /磁盘上还剩/)
  assert.match(regression, /存储里还留着/)
  assert.match(regression, /await acceptModal\('清空'\)/)
})

test('the rail regression never touches the real download folder', () => {
  assert.match(mainJs, /process\.env\.DEFO_QA_RAIL === '1'/)
  assert.match(mainJs, /process\.env\.DEFO_DOWNLOAD_ROOT = process\.env\.DEFO_DOWNLOAD_ROOT \|\| join\(qaRoot, 'downloads'\)/)
  assert.match(mainJs, /process\.env\.DEFO_TRAIL_DIR = process\.env\.DEFO_TRAIL_DIR \|\| join\(qaRoot, 'trail'\)/)
})
