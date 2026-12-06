import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(import.meta.dirname, '..')
const read = file => readFileSync(join(ROOT, file), 'utf8')

test('all app surfaces declare light and dark color schemes', () => {
  for (const file of ['electron/rail.html', 'electron/topbar.html', 'electron/context-panel.html', 'electron/confirm.html', 'electron/model-settings.html', 'electron/find-bar.html', 'electron/pinpoint.html']) {
    const html = read(file)
    assert.match(html, /color-scheme:\s*light dark/, file + ' must support both color schemes')
    assert.match(html, /@media \(prefers-color-scheme: dark\)/, file + ' must provide dark overrides')
    assert.doesNotMatch(html, /color-scheme:\s*light;/, file + ' must not force light only')
  }
})

test('motion, contrast and placeholder rules are mechanically gated', () => {
  const tokens = read('electron/design-tokens.css')
  assert.match(tokens, /@media \(prefers-reduced-motion: reduce\)/)
  assert.match(tokens, /--fs-body:\s*13px/)
  assert.match(tokens, /--fs-caption:\s*12px/)
  assert.match(tokens, /--fs-micro:\s*10px/)

  const rail = read('electron/rail.html')
  for (const token of ['--ok-text', '--warn-text', '--bad-text']) {
    assert.ok(rail.includes(token + ':'), 'rail.html missing ' + token)
  }
  assert.doesNotMatch(rail, /\.agent-audit-row \.ok \{ color: var\(--ok\); \}/)
  assert.doesNotMatch(rail, /\.agent-audit-row \.bad \{ color: var\(--bad\); \}/)

  const topbar = read('electron/topbar.html')
  assert.match(topbar, /#url::placeholder \{ color: var\(--placeholder\); \}/)
  assert.doesNotMatch(topbar, /#9aa4b2/)
  assert.match(rail, /左侧栏所有文字统一 13px/)
  assert.match(rail, /\.badge \{[\s\S]*?font-size: var\(--fs-body\);/)

  const context = read('electron/context-panel.html')
  assert.match(context, /#submit|id="submit"/)
  assert.match(context, /\.list \{[\s\S]*?flex:\s*1;[\s\S]*?min-height:\s*0;/)
  assert.doesNotMatch(context, /height:\s*360px/)
})

test('main process exposes page zoom, rail visibility and human cancel without usage metrics', () => {
  const main = read('electron/main.js')
  for (const marker of [
    'setZoomFactor',
    'workbench:rail-toggle',
    'workbench:human-cancel',
    'workbench:workspaces-clear-empty',
    '历史会话',
  ]) {
    assert.ok(main.includes(marker), 'main.js missing ' + marker)
  }
  assert.doesNotMatch(main, /usage-metrics|usageMetrics|recordUsage/, 'usage metrics must stay removed')
  const rail = read('electron/rail.js')
  assert.ok(rail.includes('topOpenDialog'), 'rail.js must trap Tab inside open dialogs')
  assert.ok(rail.includes('prefers-reduced-motion'), 'rail.js must respect reduced motion')
  assert.ok(rail.includes("data-empty-action=\"focus-chat\""), 'task empty state must offer a next action')
  assert.doesNotMatch(main, /更多会话视图/, 'trajectory toggle must not open the DSH view menu (it flashes a popup)')
  assert.match(main, /verticalTabs/, 'main must pass the vertical tabs setting to the topbar')
  assert.match(rail, /vertical-tabs-section/, 'rail must expose the vertical tab section')
  assert.match(read('electron/topbar.html'), /body\.vertical-tabs \.tabs/, 'topbar must hide horizontal tabs in vertical mode')
})