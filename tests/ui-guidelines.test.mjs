import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(import.meta.dirname, '..')

test('icon-only mini buttons contain at most one visible character', () => {
  const html = readFileSync(join(ROOT, 'electron', 'rail.html'), 'utf8')
  const pattern = /<button\b[^>]*\bclass="[^"]*\bmini\b[^"]*"[^>]*>([\s\S]*?)<\/button>/gi
  let match
  while ((match = pattern.exec(html))) {
    const text = match[1].replace(/<[^>]+>/g, '').trim()
    const characters = [...text]
    assert.ok(
      characters.length <= 1,
      `mini button must be icon-only, got "${text}"`,
    )
  }
})

test('topbar command menu does not duplicate global navigation entries', () => {
  const source = readFileSync(join(ROOT, 'electron', 'main.js'), 'utf8')
  const start = source.indexOf('function showTopbarCommandMenu')
  assert.ok(start >= 0, 'showTopbarCommandMenu not found')
  const end = source.indexOf("ipcMain.handle('workbench:ask-ai'", start)
  assert.ok(end > start, 'command menu end not found')
  const menu = source.slice(start, end)
  assert.doesNotMatch(menu, /label:\s*'[^']*新建会话[^']*'/)
  assert.doesNotMatch(menu, /label:\s*'插件'/)
  assert.doesNotMatch(menu, /label:\s*'自动化'/)
})

test('all app UI typography uses the shared font scale', () => {
  const tokens = readFileSync(join(ROOT, 'electron', 'design-tokens.css'), 'utf8')
  for (const token of ['--font-ui', '--font-mono', '--fs-section', '--fs-caption', '--fs-body', '--fs-title', '--fs-heading', '--fs-micro', '--fs-icon', '--fs-icon-lg']) {
    assert.ok(tokens.includes(token + ':'), 'missing typography token ' + token)
  }
  const files = ['rail.html', 'topbar.html', 'context-panel.html', 'confirm.html', 'model-settings.html', 'find-bar.html', 'pinpoint.html']
  for (const file of files) {
    const html = readFileSync(join(ROOT, 'electron', file), 'utf8')
    assert.ok(html.includes('design-tokens.css'), file + ' does not load design-tokens.css')
    const style = html.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? ''
    assert.doesNotMatch(style, /font-size:\s*[0-9]/, 'raw px font-size found in ' + file)
    assert.doesNotMatch(style, /font:\s*[0-9]/, 'numeric font shorthand found in ' + file)
    for (const match of style.matchAll(/font-family:\s*([^;]+);/g)) {
      const value = match[1].trim()
      assert.ok(
        value === 'var(--font-ui)' || value === 'var(--font-mono)',
        'unexpected font-family in ' + file + ': ' + value,
      )
    }
  }
})