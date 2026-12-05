import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(import.meta.dirname, '..')

// 左栏所有「单项删除」按钮共用一套样式（与书签那一列一致），
// 并且主进程改完数据会推刷新，左栏不会停在旧状态。

const railJs = readFileSync(join(ROOT, 'electron/rail.js'), 'utf8')
const railHtml = readFileSync(join(ROOT, 'electron/rail.html'), 'utf8')
const mainJs = readFileSync(join(ROOT, 'electron/main.js'), 'utf8')
const railPreload = readFileSync(join(ROOT, 'electron/rail-preload.cjs'), 'utf8')

test('every single-item delete button uses the shared row-remove style', () => {
  const buttons = [...railJs.matchAll(/<button[^>]*>×<\/button>/g)].map(match => match[0])
  assert.ok(buttons.length >= 10, `左栏的删除按钮太少了：${buttons.length}`)
  for (const button of buttons) {
    assert.match(button, /class="[^"]*row-remove/, `这个删除按钮没套用 row-remove：${button}`)
  }
})

test('the shared style keeps the bookmark look: transparent, muted, red on hover', () => {
  const rule = railHtml.match(/\.row-remove \{([^}]*)\}/)
  assert.ok(rule, '样式表里缺少 .row-remove 规则')
  assert.match(rule[1], /border:\s*0/)
  assert.match(rule[1], /background:\s*transparent/)
  assert.match(rule[1], /color:\s*var\(--muted\)/)
  assert.match(rule[1], /border-radius:\s*5px/)
  const hover = railHtml.match(/\.row-remove:hover \{([^}]*)\}/)
  assert.ok(hover, '样式表里缺少 .row-remove:hover 规则')
  assert.match(hover[1], /color:\s*var\(--bad-text\)/)
})

test('the old per-button delete styles are gone', () => {
  // 这些类名只负责定位，外观统一交给 .row-remove。
  for (const pattern of [
    /\.human-tab-close:hover \{/,
    /\.task-close:hover \{/,
    /\.workspace-remove:hover \{/,
    /\.artifact-remove:hover \{/,
    /\.login-actions button\[data-login-remove\]:hover \{/,
    /\.workflow-actions button\[data-workflow-delete\]/,
    /\.tabgroup-actions button\[data-tabgroup-remove\]:hover \{/,
    /\.policy-site-head button:hover \{/,
  ]) {
    assert.doesNotMatch(railHtml, pattern)
  }
})

test('the delete buttons are excluded from the body font-size rule', () => {
  assert.match(railHtml, /button:not\([^)]*\.row-remove\)/)
})

test('the main process pushes a rail refresh after data changes', () => {
  assert.match(mainJs, /function notifyRailRefresh\(topic\)/)
  assert.match(mainJs, /railView\.webContents\.send\('workbench:rail-refresh', topic\)/)
  assert.match(railPreload, /onRailRefresh: callback => listen\('workbench:rail-refresh', callback\)/)
  assert.match(mainJs, /notifyRailRefresh\('bookmarks'\)/)
  assert.match(mainJs, /notifyRailRefresh\('workflows'\)/)
  assert.match(mainJs, /notifyRailRefresh\('site-toolkits'\)/)
  assert.match(mainJs, /notifyRailRefresh\('artifacts'\)/)
  assert.match(mainJs, /notifyRailRefresh\('trail'\)/)
  assert.match(mainJs, /notifyRailRefresh\('policy'\)/)
  assert.match(mainJs, /notifyRailRefresh\('login'\)/)
  assert.match(mainJs, /notifyRailRefresh\('passwords'\)/)
})

test('the left rail reacts to the refresh broadcast', () => {
  assert.match(railJs, /window\.workbench\.onRailRefresh\?\./)
  for (const topic of ['artifacts', 'bookmarks', 'policy', 'site-toolkits', 'workflows']) {
    assert.match(railJs, new RegExp(`['"]?${topic}['"]?:\\s*\\(\\)\\s*=>`))
  }
})

test('new downloads refresh the rail without a manual click', () => {
  assert.match(mainJs, /function watchRailDataDirs\(\)/)
  assert.match(mainJs, /watch\(dir, \{ persistent: false \}/)
})
