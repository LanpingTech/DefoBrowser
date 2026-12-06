import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startAgentServer, toolCategories } from '../electron/agent-server.js'
import { SiteLearningStore } from '../electron/site-learnings.js'

const ROOT = join(import.meta.dirname, '..')

// 站点工具包在 Agent 侧的落地：路由、站点归属、启用状态、增删改查。

function fakeViewHost(currentUrl = 'https://shop.example.com/item', overrides = {}) {
  return {
    createView() { return { id: 'view-1' } },
    destroyView() {},
    listTasks() { return [] },
    getTask() { return undefined },
    updateTask() {},
    dismissTask() {},
    showById() {},
    sendCommand(_id, method, params) {
      if (method === 'Runtime.evaluate' && params?.expression === 'location.href') {
        return { result: { value: currentUrl } }
      }
      return { result: { value: null } }
    },
    ...overrides,
  }
}

async function startFixture(t, { currentUrl, store, onToolkitChange } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'defo-toolkit-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const endpointFile = join(dir, 'endpoint.json')
  const toolkitStore = store ?? new SiteLearningStore(join(dir, 'site-learnings.json'))
  const changes = []
  const server = await startAgentServer({
    viewHost: fakeViewHost(currentUrl),
    endpointFile,
    log: () => {},
    fileRoots: { write: [join(dir, 'artifacts')], read: [join(dir, 'artifacts')] },
    memoryDir: join(dir, 'memory'),
    selectorCacheDir: join(dir, 'selectors'),
    checkpointDir: join(dir, 'checkpoints'),
    toolkitStore,
    onToolkitChange: (change) => { changes.push(change); onToolkitChange?.(change) },
  })
  t.after(async () => { await server.close().catch(() => {}) })
  const endpoint = JSON.parse(readFileSync(endpointFile, 'utf8'))
  const post = async (body) => {
    const response = await fetch(`${endpoint.url}/call`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${endpoint.token}` },
      body: JSON.stringify(body),
    })
    return { status: response.status, body: await response.json() }
  }
  return { server, post, toolkitStore, changes }
}

test('lists the toolkits that belong to the current site', async (t) => {
  const { post, toolkitStore } = await startFixture(t)
  toolkitStore.save({ site: 'shop.example.com', name: '下单', steps: [{ tool: 'browser_click', args: { selector: '#buy' } }] })
  toolkitStore.save({ site: 'other.example.com', name: '别站', steps: [{ tool: 'browser_click', args: { selector: '#x' } }] })

  const result = await post({ space: 'tk-list', tool: 'browser_toolkit', args: { action: 'list' } })
  assert.equal(result.status, 200)
  assert.equal(result.body.ok, true)
  assert.equal(result.body.value.site, 'shop.example.com')
  assert.equal(result.body.value.toolkits.length, 1)
  assert.equal(result.body.value.toolkits[0].name, '下单')
  assert.equal(result.body.value.toolkits[0].steps, 1)
})

test('lists every toolkit when no site is known', async (t) => {
  const { post, toolkitStore } = await startFixture(t, { currentUrl: 'about:blank' })
  toolkitStore.save({ site: 'shop.example.com', name: '下单', steps: [{ tool: 'browser_click', args: { selector: '#buy' } }] })
  toolkitStore.save({ site: 'other.example.com', name: '别站', steps: [{ tool: 'browser_click', args: { selector: '#x' } }] })

  const result = await post({ space: 'tk-list-all', tool: 'browser_toolkit', args: { action: 'list' } })
  assert.equal(result.status, 200)
  assert.equal(result.body.value.toolkits.length, 2)
})

test('site "*" lists toolkits from every site', async (t) => {
  const { post, toolkitStore } = await startFixture(t)
  toolkitStore.save({ site: 'shop.example.com', name: '下单', steps: [{ tool: 'browser_click', args: { selector: '#buy' } }] })
  toolkitStore.save({ site: 'other.example.com', name: '别站', steps: [{ tool: 'browser_click', args: { selector: '#x' } }] })

  const scoped = await post({ space: 'tk-star-1', tool: 'browser_toolkit', args: { action: 'list', site: '*' } })
  assert.equal(scoped.status, 200)
  assert.equal(scoped.body.value.site, '')
  assert.equal(scoped.body.value.toolkits.length, 2)
  assert.equal(scoped.body.value.currentSite, 'shop.example.com')
})

test('a browser error page does not hide the toolkits from the list', async (t) => {
  // 新建 Agent 空间的初始页是 chrome-error://chromewebdata/，它不能被当成站点。
  const { post, toolkitStore } = await startFixture(t, { currentUrl: 'chrome-error://chromewebdata/' })
  toolkitStore.save({ site: 'shop.example.com', name: '下单', steps: [{ tool: 'browser_click', args: { selector: '#buy' } }] })

  const result = await post({ space: 'tk-error-page', tool: 'browser_toolkit', args: { action: 'list' } })
  assert.equal(result.status, 200)
  assert.equal(result.body.value.site, '')
  assert.equal(result.body.value.toolkits.length, 1)
})

test('saves a toolkit from supplied steps and infers its site', async (t) => {
  const { post, toolkitStore } = await startFixture(t)
  const result = await post({
    space: 'tk-save',
    tool: 'browser_toolkit',
    args: {
      action: 'save',
      name: '搜索并筛选',
      steps: [
        { tool: 'browser_open', args: { url: 'https://shop.example.com/search' } },
        { tool: 'browser_fill', args: { selector: '#q', value: '耳机' } },
      ],
    },
  })
  assert.equal(result.status, 200)
  assert.equal(result.body.value.toolkit.site, 'shop.example.com')
  assert.equal(result.body.value.toolkit.steps, 2)
  const stored = toolkitStore.list()
  assert.equal(stored.length, 1)
  assert.equal(stored[0].name, '搜索并筛选')
})

test('refuses to run a disabled toolkit', async (t) => {
  const { post, toolkitStore } = await startFixture(t)
  const saved = toolkitStore.save({
    site: 'shop.example.com',
    name: '下单',
    steps: [{ tool: 'browser_click', args: { selector: '#buy' } }],
    enabled: false,
  })
  const result = await post({ space: 'tk-off', tool: 'browser_toolkit', args: { action: 'run', id: saved.id } })
  assert.equal(result.status, 400)
  assert.equal(result.body.ok, false)
  assert.match(result.body.error, /已停用/)
})

test('refuses to run a toolkit on a different site', async (t) => {
  const { post, toolkitStore } = await startFixture(t, { currentUrl: 'https://blog.example.com/post' })
  const saved = toolkitStore.save({
    site: 'shop.example.com',
    name: '下单',
    steps: [{ tool: 'browser_click', args: { selector: '#buy' } }],
  })
  const result = await post({ space: 'tk-site', tool: 'browser_toolkit', args: { action: 'run', id: saved.id } })
  assert.equal(result.status, 400)
  assert.match(result.body.error, /只适用于 shop\.example\.com/)
})

test('reports a missing toolkit instead of running nothing', async (t) => {
  const { post } = await startFixture(t)
  const result = await post({ space: 'tk-missing', tool: 'browser_toolkit', args: { action: 'run', name: '不存在的流程' } })
  assert.equal(result.status, 400)
  assert.match(result.body.error, /未找到工具包/)
})

test('rejects an unknown toolkit action', async (t) => {
  const { post } = await startFixture(t)
  const result = await post({ space: 'tk-bad-action', tool: 'browser_toolkit', args: { action: 'explode' } })
  assert.equal(result.status, 400)
  assert.match(result.body.error, /action must be one of/)
})

test('enables, disables and deletes a toolkit', async (t) => {
  const { post, toolkitStore } = await startFixture(t)
  const saved = toolkitStore.save({
    site: 'shop.example.com',
    name: '下单',
    steps: [{ tool: 'browser_click', args: { selector: '#buy' } }],
  })
  const disabled = await post({ space: 'tk-toggle', tool: 'browser_toolkit', args: { action: 'disable', id: saved.id } })
  assert.equal(disabled.status, 200)
  assert.equal(disabled.body.value.toolkit.enabled, false)

  const enabled = await post({ space: 'tk-toggle', tool: 'browser_toolkit', args: { action: 'enable', id: saved.id } })
  assert.equal(enabled.body.value.toolkit.enabled, true)

  const removed = await post({ space: 'tk-toggle', tool: 'browser_toolkit', args: { action: 'delete', id: saved.id } })
  assert.equal(removed.status, 200)
  assert.equal(removed.body.value.deleted, true)
  assert.equal(toolkitStore.list().length, 0)
})

test('notifies the rail after saving, toggling and deleting a toolkit', async (t) => {
  const { post, changes } = await startFixture(t)
  const saved = await post({
    space: 'tk-change',
    tool: 'browser_toolkit',
    args: {
      action: 'save',
      name: '下单',
      site: 'shop.example.com',
      steps: [{ tool: 'browser_click', args: { selector: '#buy' } }],
    },
  })
  const id = saved.body.value.toolkit.id
  await post({ space: 'tk-change', tool: 'browser_toolkit', args: { action: 'disable', id } })
  await post({ space: 'tk-change', tool: 'browser_toolkit', args: { action: 'delete', id } })
  assert.deepEqual(changes.map(change => change.action), ['save', 'disable', 'delete'])
  assert.equal(changes[0].toolkit.name, '下单')
})

test('toolkit calls are classified for the site policy', () => {
  assert.deepEqual(toolCategories('browser_toolkit', { action: 'list' }), ['read'])
  assert.deepEqual(toolCategories('browser_toolkit', { action: 'get' }), ['read'])
  assert.deepEqual(toolCategories('browser_toolkit', { action: 'run' }), ['execute'])
  assert.deepEqual(toolCategories('browser_toolkit', { action: 'save' }), ['interact'])
})

test('the toolkit is reachable from the sidebar, the MCP bridge and the CLI', () => {
  const main = readFileSync(join(ROOT, 'electron/main.js'), 'utf8')
  assert.match(main, /workbench:site-toolkit-run/)
  assert.match(main, /toolkitStore: siteLearningStore/)
  assert.match(main, /onToolkitChange: \(\) => notifyRailRefresh\('site-toolkits'\)/)
  assert.match(main, /agentServer\.runToolkit/)

  const preload = readFileSync(join(ROOT, 'electron/rail-preload.cjs'), 'utf8')
  assert.match(preload, /runSiteToolkit/)

  const rail = readFileSync(join(ROOT, 'electron/rail.js'), 'utf8')
  assert.match(rail, /data-site-toolkit-run/)

  const mcp = readFileSync(join(ROOT, 'skills/defo-browser/scripts/defo-mcp.mjs'), 'utf8')
  assert.match(mcp, /name: 'defo_toolkit'/)
  assert.match(mcp, /defo_toolkit: 'browser_toolkit'/)

  const cli = readFileSync(join(ROOT, 'skills/defo-browser/scripts/defo-agent.mjs'), 'utf8')
  assert.match(cli, /tool: 'browser_toolkit'/)
  assert.match(cli, /defo-agent toolkit list/)
})
