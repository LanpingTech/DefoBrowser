import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MAX_SITE_LEARNINGS, MAX_TOOLKIT_STEPS, SiteLearningStore } from '../electron/site-learnings.js'

const OPEN_STEP = { tool: 'browser_open', args: { url: 'https://github.com/' } }
const CLICK_STEP = { tool: 'browser_click', args: { selector: '#star' } }

function tempStore(t) {
  const dir = mkdtempSync(join(tmpdir(), 'defo-site-learnings-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'site-learnings.json')
  return { dir, file, store: new SiteLearningStore(file) }
}

test('creates a toolkit record with defaults and persists it', (t) => {
  const { file, store } = tempStore(t)
  const saved = store.save({
    site: 'https://www.GitHub.com/login?next=%2F',
    name: '登录并标星',
    steps: [OPEN_STEP, CLICK_STEP],
    notes: '先登录再标星',
    sourceWorkflow: 'wf-1',
  })

  assert.match(saved.id, /^toolkit-[0-9a-f-]{36}$/)
  assert.equal(saved.site, 'github.com')
  assert.equal(saved.name, '登录并标星')
  assert.equal(saved.version, 1)
  assert.equal(saved.enabled, true)
  assert.equal(saved.notes, '先登录再标星')
  assert.equal(saved.sourceWorkflow, 'wf-1')
  assert.equal(saved.steps.length, 2)
  assert.equal(saved.steps[0].tool, 'browser_open')
  assert.deepEqual(saved.steps[1].args, { selector: '#star' })
  assert.ok(Date.parse(saved.createdAt))
  assert.equal(saved.createdAt, saved.updatedAt)

  const payload = JSON.parse(readFileSync(file, 'utf8'))
  assert.equal(payload.version, 1)
  assert.equal(payload.items.length, 1)
  assert.deepEqual(payload.items[0], saved)

  const reloaded = new SiteLearningStore(file)
  assert.deepEqual(reloaded.list(), [saved])
  assert.deepEqual(reloaded.get(saved.id), saved)
})

test('updates an existing toolkit and bumps version, keeps createdAt', (t) => {
  const { store } = tempStore(t)
  const created = store.save({ site: 'github.com', name: '旧名', steps: [OPEN_STEP] })
  const updated = store.save({
    id: created.id,
    site: 'https://github.com/trending',
    name: ' 新名字 ',
    steps: [OPEN_STEP, CLICK_STEP],
    notes: '第二版',
    enabled: false,
  })

  assert.equal(updated.id, created.id)
  assert.equal(updated.version, 2)
  assert.equal(updated.name, '新名字')
  assert.equal(updated.steps.length, 2)
  assert.equal(updated.notes, '第二版')
  assert.equal(updated.enabled, false)
  assert.equal(updated.createdAt, created.createdAt)
  assert.equal(store.list().length, 1)
  assert.equal(store.get(created.id).version, 2)

  const third = store.save({ id: created.id, site: 'github.com', name: '新名字', steps: [OPEN_STEP] })
  assert.equal(third.version, 3)
  assert.equal(third.enabled, false)
  assert.throws(() => store.save({ id: 'toolkit-missing', site: 'github.com', name: 'x', steps: [OPEN_STEP] }),
    /站点工具包不存在/)
})

test('toggles, removes and clears by site', (t) => {
  const { store } = tempStore(t)
  const a = store.save({ site: 'a.example.com', name: 'A', steps: [OPEN_STEP] })
  const b = store.save({ site: 'b.example.com', name: 'B', steps: [OPEN_STEP] })
  store.save({ site: 'a.example.com', name: 'A2', steps: [OPEN_STEP] })

  assert.equal(store.setEnabled(a.id, false).enabled, false)
  assert.equal(store.get(a.id).enabled, false)
  assert.equal(store.setEnabled(a.id, true).enabled, true)
  assert.throws(() => store.setEnabled(a.id, 'yes'), /enabled 必须是布尔值/)
  assert.throws(() => store.setEnabled('toolkit-missing', true), /站点工具包不存在/)

  assert.equal(store.remove(b.id), true)
  assert.equal(store.remove(b.id), false)
  assert.equal(store.list().length, 2)

  assert.equal(store.clearSite('https://www.a.example.com/x'), 2)
  assert.equal(store.list().length, 0)
  assert.equal(store.clearSite('a.example.com'), 0)
})

test('filters by site and enabled, sorted by site then name', (t) => {
  const { store } = tempStore(t)
  const zeta = store.save({ site: 'zeta.example.com', name: 'alpha', steps: [OPEN_STEP] })
  store.save({ site: 'alpha.example.com', name: 'beta', steps: [OPEN_STEP] })
  store.save({ site: 'alpha.example.com', name: 'alpha', steps: [OPEN_STEP] })
  store.setEnabled(zeta.id, false)

  assert.deepEqual(store.list().map(item => `${item.site}/${item.name}`), [
    'alpha.example.com/alpha',
    'alpha.example.com/beta',
    'zeta.example.com/alpha',
  ])
  assert.deepEqual(store.list({ site: 'alpha.example.com' }).map(item => item.name), ['alpha', 'beta'])
  assert.deepEqual(store.list({ enabled: true }).map(item => item.site), ['alpha.example.com', 'alpha.example.com'])
  assert.deepEqual(store.list({ enabled: false }).map(item => item.name), ['alpha'])
  assert.deepEqual(store.list({ site: 'nope.example.com' }), [])
})

test('accepts localhost and IP hosts, rejects malformed sites', (t) => {
  const { store } = tempStore(t)
  assert.equal(store.save({ site: 'LOCALHOST:5173', name: '本地', steps: [OPEN_STEP] }).site, 'localhost')
  assert.equal(store.save({ site: 'http://127.0.0.1:8080/app', name: 'IP', steps: [OPEN_STEP] }).site, '127.0.0.1')
  assert.equal(store.save({ site: 'www.example.co.uk/path', name: '英国', steps: [OPEN_STEP] }).site, 'example.co.uk')

  for (const site of ['', '   ', 'github', 'not a domain', 'exa_mple.com', 'http://', 'example.com:abc',
    '999.1.1.1', 'a..b.com', '-bad.com', 'javascript:alert(1)']) {
    assert.throws(() => store.save({ site, name: 'x', steps: [OPEN_STEP] }), Error, `应拒绝 ${site}`)
  }
  assert.throws(() => store.clearSite('bad site'), /站点必须是合法域名/)
})

test('validates name, tool name, args and step limits', (t) => {
  const { store } = tempStore(t)
  assert.throws(() => store.save({ site: 'github.com', name: '   ', steps: [OPEN_STEP] }), /名称不能为空/)
  assert.throws(() => store.save({ site: 'github.com', name: '名'.repeat(41), steps: [OPEN_STEP] }), /名称最多 40 字/)
  assert.equal(store.save({ site: 'github.com', name: '名'.repeat(40), steps: [OPEN_STEP] }).name.length, 40)

  assert.throws(() => store.save({ site: 'github.com', name: 'x', steps: [] }), /steps 不能为空/)
  assert.throws(() => store.save({ site: 'github.com', name: 'x', steps: 'browser_open' }), /steps 必须是数组/)
  assert.throws(() => store.save({ site: 'github.com', name: 'x', steps: [OPEN_STEP], notes: '备'.repeat(1001) }),
    /备注最多 1000 字/)

  for (const tool of ['exec', 'browser_', 'Browser_open', 'browser_open ', 'browser-open', 'browser_OPEN']) {
    assert.throws(() => store.save({ site: 'github.com', name: 'x', steps: [{ tool, args: {} }] }),
      /非法工具名/, `应拒绝 ${tool}`)
  }
  assert.throws(() => store.save({ site: 'github.com', name: 'x', steps: [{ tool: 'browser_click', args: [] }] }),
    /step.args 必须是普通对象/)
  assert.throws(() => store.save({ site: 'github.com', name: 'x', steps: [{ tool: 'browser_click', args: 'x' }] }),
    /step.args 必须是普通对象/)
  assert.throws(() => store.save({ site: 'github.com', name: 'x', steps: [{ tool: 'browser_click' }] }), /step.args 必须是普通对象/)

  const circular = {}
  circular.self = circular
  assert.throws(() => store.save({ site: 'github.com', name: 'x', steps: [{ tool: 'browser_click', args: circular }] }),
    /必须可 JSON 序列化/)

  assert.throws(() => store.save({
    site: 'github.com',
    name: 'x',
    steps: [{ tool: 'browser_type', args: { text: 'x'.repeat(21 * 1024) } }],
  }), /超过 20KB/)

  const heavy = Array.from({ length: 11 }, () => ({ tool: 'browser_type', args: { text: 'x'.repeat(19 * 1024) } }))
  assert.throws(() => store.save({ site: 'github.com', name: 'x', steps: heavy }), /总大小超过 200KB/)

  assert.throws(() => store.save({ site: 'github.com', name: 'x', steps: Array(MAX_TOOLKIT_STEPS + 1).fill(OPEN_STEP) }),
    new RegExp(`steps 最多 ${MAX_TOOLKIT_STEPS} 步`))
  assert.equal(store.save({ site: 'github.com', name: '满步', steps: Array(MAX_TOOLKIT_STEPS).fill(OPEN_STEP) }).steps.length,
    MAX_TOOLKIT_STEPS)
})

test('caps total records at MAX_SITE_LEARNINGS', () => {
  const store = new SiteLearningStore('')
  for (let index = 0; index < MAX_SITE_LEARNINGS; index += 1) {
    store.save({ site: `site-${index}.example.com`, name: `工具 ${index}`, steps: [OPEN_STEP] })
  }
  assert.equal(store.list().length, MAX_SITE_LEARNINGS)
  assert.throws(() => store.save({ site: 'overflow.example.com', name: '溢出', steps: [OPEN_STEP] }),
    /数量已达上限/)
})

test('treats a corrupted file as empty and skips invalid records', (t) => {
  const { file } = tempStore(t)
  writeFileSync(file, '{not json', 'utf8')
  const broken = new SiteLearningStore(file)
  assert.deepEqual(broken.list(), [])
  assert.equal(broken.get('toolkit-x'), undefined)
  assert.equal(broken.remove('toolkit-x'), false)

  writeFileSync(file, JSON.stringify({
    version: 1,
    items: [
      { id: 'toolkit-ok', site: 'github.com', name: '好', version: 2, enabled: true, steps: [OPEN_STEP], notes: '', sourceWorkflow: '', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z' },
      { id: 'toolkit-bad-site', site: 'not a domain', name: '坏', steps: [OPEN_STEP] },
      { id: 'toolkit-bad-steps', site: 'github.com', name: '坏', steps: [] },
      { id: 'toolkit-ok', site: 'github.com', name: '重复', steps: [OPEN_STEP] },
      { id: '', site: 'github.com', name: '无 id', steps: [OPEN_STEP] },
      null,
    ],
  }), 'utf8')
  const store = new SiteLearningStore(file)
  assert.equal(store.list().length, 1)
  assert.equal(store.get('toolkit-ok').name, '好')
  assert.equal(store.get('toolkit-ok').version, 2)
  assert.deepEqual(store.get('toolkit-ok').steps, [{ tool: 'browser_open', args: { url: 'https://github.com/' } }])

  writeFileSync(file, JSON.stringify({ version: 1, items: 'nope' }), 'utf8')
  assert.deepEqual(new SiteLearningStore(file).list(), [])
})

test('returns copies that never expose internal references', (t) => {
  const { store } = tempStore(t)
  const created = store.save({ site: 'github.com', name: '副本', steps: [OPEN_STEP, CLICK_STEP], notes: '原始' })

  created.steps[0].args.url = 'https://evil.example.com/'
  created.steps.push({ tool: 'browser_execute', args: { script: 'alert(1)' } })
  created.name = '被改'
  assert.equal(store.get(created.id).steps.length, 2)
  assert.equal(store.get(created.id).steps[0].args.url, 'https://github.com/')
  assert.equal(store.get(created.id).name, '副本')

  const listed = store.list()
  listed[0].steps[1].args.selector = '#hacked'
  listed[0].enabled = false
  assert.equal(store.get(created.id).steps[1].args.selector, '#star')
  assert.equal(store.get(created.id).enabled, true)

  const got = store.get(created.id)
  got.notes = '本地改动'
  assert.equal(store.get(created.id).notes, '原始')
  assert.notEqual(store.get(created.id), store.get(created.id))
})

test('save without a file keeps working in memory', () => {
  const store = new SiteLearningStore()
  const saved = store.save({ site: 'example.com', name: '内存', steps: [OPEN_STEP] })
  assert.equal(store.list().length, 1)
  assert.equal(store.remove(saved.id), true)
  assert.equal(store.list().length, 0)
})
