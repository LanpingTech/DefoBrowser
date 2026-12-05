import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const ROOT = join(import.meta.dirname, '..')

// 模型设置窗口：预设卡片、本地探测状态、测试连接按钮。
// 这一层没有浏览器 DOM 可用，所以按项目惯例做"暴露面 + 可执行性"检查。

function readMain() {
  return readFileSync(join(ROOT, 'electron/main.js'), 'utf8')
}

function readSettingsHtml() {
  return readFileSync(join(ROOT, 'electron/model-settings.html'), 'utf8')
}

test('the model settings window offers a preset section', () => {
  const html = readSettingsHtml()
  assert.match(html, /<h2>模型预设<\/h2>/)
  assert.match(html, /id="presets"/)
  assert.match(html, /id="rescan"/)
  assert.match(html, /重新检测本地模型/)
})

test('the model settings window has a connection test button', () => {
  const html = readSettingsHtml()
  assert.match(html, /id="test"/)
  assert.match(html, />测试连接</)
})

test('the preset cards tell local models apart from remote ones', () => {
  const html = readSettingsHtml()
  assert.match(html, /badge \$\{preset\.local \? 'local' : 'cloud'\}/)
  assert.match(html, /未检测到本地服务/)
  assert.match(html, /已检测到 \$\{count\} 个本地模型/)
  assert.match(html, /\.badge\.local \{/)
  assert.match(html, /\.badge\.cloud \{/)
})

test('the settings window preload exposes presets, apply and test', () => {
  const preload = readFileSync(join(ROOT, 'electron/model-settings-preload.cjs'), 'utf8')
  assert.match(preload, /presets: \(payload\) => ipcRenderer\.invoke\('workbench:model-presets'/)
  assert.match(preload, /applyPreset: \(payload\) => ipcRenderer\.invoke\('workbench:model-preset-apply'/)
  assert.match(preload, /testConnection: \(payload\) => ipcRenderer\.invoke\('workbench:model-test'/)
})

test('the sidebar preload keeps its own preset and data-flow hooks', () => {
  const preload = readFileSync(join(ROOT, 'electron/rail-preload.cjs'), 'utf8')
  assert.match(preload, /modelPresets: \(\) => ipcRenderer\.invoke\('workbench:model-presets'\)/)
  assert.match(preload, /applyModelPreset: payload => ipcRenderer\.invoke\('workbench:model-preset-apply', payload\)/)
  assert.match(preload, /testModelConnection: payload => ipcRenderer\.invoke\('workbench:model-test', payload\)/)
  assert.match(preload, /dataFlow: payload => ipcRenderer\.invoke\('workbench:data-flow', payload\)/)
  assert.match(preload, /exportDataFlow: payload => ipcRenderer\.invoke\('workbench:data-flow-export', payload\)/)
  assert.match(preload, /clearDataFlow: \(\) => ipcRenderer\.invoke\('workbench:data-flow-clear'\)/)
})

test('the model IPC handlers accept both the sidebar and the settings window', () => {
  const main = readMain()
  assert.match(main, /const modelUiSender = \(event\) => \{/)
  assert.match(main, /modelSettingsWindow && event\.sender === modelSettingsWindow\.webContents/)
  assert.match(main, /ipcMain\.handle\('workbench:model-presets'/)
  assert.match(main, /ipcMain\.handle\('workbench:model-preset-apply'/)
  assert.match(main, /ipcMain\.handle\('workbench:model-test'/)
  // 数据去向只留在左栏，模型设置窗口拿不到。
  assert.match(main, /ipcMain\.handle\('workbench:data-flow'[\s\S]{0,200}event\.sender !== railView\.webContents/)
})

test('the local probe result is cached so the panel does not stall', () => {
  const main = readMain()
  assert.match(main, /let localDiscoveryCache = \{/)
  assert.match(main, /async function currentLocalDiscovery/)
  assert.match(main, /currentLocalDiscovery\(\{ force \}\)/)
})

test('the settings window inline script is valid JavaScript', (t) => {
  const html = readSettingsHtml()
  const match = html.match(/<script>([\s\S]*?)<\/script>/)
  assert.ok(match, '模型设置窗口缺少内联脚本')
  const dir = mkdtempSync(join(tmpdir(), 'defo-ms-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'settings.mjs')
  writeFileSync(file, match[1], 'utf8')
  execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' })
})

test('the preset UI never sends a preset key to the main process by itself', () => {
  const html = readSettingsHtml()
  // 预设只填表，保存动作仍然由用户点"保存提供商"触发。
  assert.match(html, /已填入 \$\{preset\.label\}，确认无误后点保存/)
  assert.doesNotMatch(html, /api\.save\([^)]*preset/)
})
