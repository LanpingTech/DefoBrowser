import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  TOOLKIT_ACTIONS,
  buildToolkitSteps,
  checkToolkitRunnable,
  findToolkit,
  inferToolkitSite,
  normalizeToolkitAction,
  normalizeToolkitSite,
  summarizeToolkit,
  toolkitActionCategory,
} from '../electron/toolkit-runner.js'

function toolkit(overrides = {}) {
  return {
    id: 'toolkit-1',
    site: 'shop.example.com',
    name: '下单',
    version: 1,
    enabled: true,
    steps: [{ tool: 'browser_click', args: { selector: '#buy' } }],
    notes: '',
    sourceWorkflow: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

test('normalizes toolkit actions and rejects unknown ones', () => {
  assert.equal(normalizeToolkitAction('RUN'), 'run')
  assert.equal(normalizeToolkitAction(undefined), 'list')
  assert.equal(normalizeToolkitAction('nope'), '')
  assert.deepEqual(TOOLKIT_ACTIONS, ['list', 'get', 'run', 'save', 'enable', 'disable', 'delete'])
})

test('maps toolkit actions to policy categories', () => {
  assert.equal(toolkitActionCategory('list'), 'read')
  assert.equal(toolkitActionCategory('get'), 'read')
  assert.equal(toolkitActionCategory('run'), 'execute')
  assert.equal(toolkitActionCategory('save'), 'interact')
  assert.equal(toolkitActionCategory('delete'), 'interact')
})

test('normalizes site hosts from urls and bare domains', () => {
  assert.equal(normalizeToolkitSite('https://www.Shop.Example.com/cart?x=1'), 'shop.example.com')
  assert.equal(normalizeToolkitSite('shop.example.com'), 'shop.example.com')
  assert.equal(normalizeToolkitSite('shop.example.com:8443/path'), 'shop.example.com')
  assert.equal(normalizeToolkitSite('localhost:3000'), 'localhost')
  assert.equal(normalizeToolkitSite(''), '')
})

test('browser error pages are not treated as a site', () => {
  // 新建 Agent 空间的初始页是 chrome-error://chromewebdata/，不能当成站点。
  assert.equal(normalizeToolkitSite('chrome-error://chromewebdata/'), '')
  assert.equal(normalizeToolkitSite('about:blank'), '')
  assert.equal(normalizeToolkitSite('file:///C:/tmp/page.html'), '')
})

test('finds a toolkit by id first and by name with site scoping', () => {
  const items = [
    toolkit({ id: 'a', name: '下单', site: 'shop.example.com' }),
    toolkit({ id: 'b', name: '下单', site: 'other.example.com' }),
  ]
  assert.equal(findToolkit(items, { id: 'b' }).id, 'b')
  assert.equal(findToolkit(items, { name: '下单', site: 'other.example.com' }).id, 'b')
  assert.equal(findToolkit(items, { name: '下单' }).id, 'a')
  assert.equal(findToolkit(items, { name: '不存在' }), undefined)
  assert.equal(findToolkit(items, {}), undefined)
})

test('summarizes a toolkit without leaking step arguments', () => {
  const summary = summarizeToolkit(toolkit({
    steps: [{ tool: 'browser_fill', args: { selector: '#pwd', value: 'secret' } }],
  }))
  assert.equal(summary.steps, 1)
  assert.equal(summary.args, undefined)
  assert.equal(JSON.stringify(summary).includes('secret'), false)
})

test('a disabled toolkit cannot run', () => {
  const result = checkToolkitRunnable(toolkit({ enabled: false }), { activeSite: 'shop.example.com' })
  assert.equal(result.ok, false)
  assert.equal(result.code, 'disabled')
  assert.match(result.reason, /已停用/)
})

test('an empty toolkit cannot run', () => {
  const result = checkToolkitRunnable(toolkit({ steps: [] }), { activeSite: 'shop.example.com' })
  assert.equal(result.ok, false)
  assert.equal(result.code, 'empty')
})

test('a toolkit refuses to run on a different site', () => {
  const result = checkToolkitRunnable(toolkit(), { activeSite: 'blog.example.com' })
  assert.equal(result.ok, false)
  assert.equal(result.code, 'site-mismatch')
  assert.match(result.reason, /shop\.example\.com/)
})

test('a toolkit that navigates itself may run from another site', () => {
  const selfNavigating = toolkit({
    steps: [
      { tool: 'browser_open', args: { url: 'https://shop.example.com/item' } },
      { tool: 'browser_click', args: { selector: '#buy' } },
    ],
  })
  const result = checkToolkitRunnable(selfNavigating, { activeSite: 'blog.example.com' })
  assert.equal(result.ok, true)
})

test('a toolkit runs when the active site matches', () => {
  const result = checkToolkitRunnable(toolkit(), { activeSite: 'https://shop.example.com/cart' })
  assert.equal(result.ok, true)
  assert.equal(result.code, 'ok')
})

test('builds toolkit steps from recorded history', () => {
  const steps = buildToolkitSteps([
    { tool: 'browser_open', args: { url: 'https://shop.example.com/' } },
    { tool: 'browser_click', args: { selector: '#a' } },
    { tool: 'not_a_browser_tool', args: {} },
    { tool: 'browser_toolkit', args: {} },
    { tool: 'browser_fill', args: null },
  ])
  assert.equal(steps.length, 3)
  assert.deepEqual(steps.map(step => step.tool), ['browser_open', 'browser_click', 'browser_fill'])
  assert.deepEqual(steps[2].args, {})
})

test('infers the toolkit site from the first browser_open step', () => {
  assert.equal(inferToolkitSite([{ tool: 'browser_click', args: {} }], 'shop.example.com'), 'shop.example.com')
  assert.equal(
    inferToolkitSite([{ tool: 'browser_open', args: { url: 'https://news.example.com/a' } }], 'shop.example.com'),
    'news.example.com',
  )
})
