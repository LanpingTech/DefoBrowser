#!/usr/bin/env node
import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CATALOG_VERSION, REAL_TASK_MIN, buildRealBenchTasks } from './real-tasks-catalog.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = join(HERE, '..')
const VERSION = (() => {
  try { return String(JSON.parse(readFileSync(join(REPO, 'package.json'), 'utf8')).version || '') } catch { return '' }
})()
const args = process.argv.slice(2)
const arg = (name, fallback) => {
  const i = args.indexOf(name)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}
const live = !args.includes('--no-live')
const asJson = args.includes('--json')
const includeManual = args.includes('--manual')
const manualOnly = args.includes('--manual-only')

// `--list` 只打印任务名，不加载 endpoint、不启动 fixture server、不执行任务。
// 加 `--json` 时输出任务集元数据，供第三方核对版本与数量。
if (args.includes('--list')) {
  const listed = buildRealBenchTasks({
    fixture: 'http://127.0.0.1/',
    uploadPath: join(tmpdir(), 'defo-real-bench-upload.txt'),
    live,
  })
  if (asJson) {
    console.log(JSON.stringify({
      catalogVersion: CATALOG_VERSION,
      live,
      count: listed.length,
      manualCount: listed.filter(task => task.manual === true).length,
      tasks: listed.map(task => task.name),
    }, null, 2))
  } else {
    console.log(JSON.stringify(listed.map(task => task.name), null, 2))
  }
  process.exit(0)
}

function endpointCandidates() {
  const explicit = arg('--endpoint', process.env.DEFO_AGENT_ENDPOINT)
  const list = []
  if (explicit) list.push(explicit)
  if (process.env.APPDATA) {
    list.push(join(process.env.APPDATA, 'dsh-workbench', 'agent-endpoint.json'))
    list.push(join(process.env.APPDATA, 'Defo Browser', 'agent-endpoint.json'))
  }
  list.push(join(REPO, 'logs', 'real-bench-endpoint.json'))
  return list
}
function loadEndpoint() {
  for (const file of endpointCandidates()) {
    if (!existsSync(file)) continue
    try {
      const value = JSON.parse(readFileSync(file, 'utf8'))
      if (value?.url && value?.token) return { file, ...value }
    } catch {}
  }
  throw new Error('agent endpoint not found; start Defo first or pass --endpoint')
}

const html = `<!doctype html><html><head><meta charset="utf-8"><title>Defo Real Benchmark</title>
<style>body{font-family:system-ui;margin:24px}label{display:block;margin:6px 0}button{margin:3px}</style></head><body>
<h1>订单工作台</h1>
<h2>视觉兜底目标</h2>
<canvas id="pinpoint-board" width="500" height="220" style="display:block;border:1px solid #cbd5e1;cursor:pointer"></canvas>
<div style="display:flex;gap:12px;align-items:center;margin-top:10px">
  <div id="pinpoint-icon-a" onclick="window.__pinpointHit('pinpoint-7')" style="width:96px;height:56px;background:#e0f2fe;border:1px solid #7dd3fc;display:grid;place-items:center;cursor:pointer">图形 A</div>
  <div id="pinpoint-icon-b" onclick="window.__pinpointHit('pinpoint-8')" style="width:96px;height:56px;background:#fef3c7;border:1px solid #fcd34d;display:grid;place-items:center;cursor:pointer">图形 B</div>
  <svg id="pinpoint-svg" width="72" height="56" viewBox="0 0 72 56" style="cursor:pointer"><ellipse cx="36" cy="28" rx="30" ry="20" fill="#dcfce7" stroke="#86efac" stroke-width="2" onclick="window.__pinpointHit('pinpoint-9')"/></svg>
  <img id="pinpoint-map" width="140" height="56" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='56'%3E%3Crect width='140' height='56' fill='%23f3e8ff' stroke='%23d8b4fe'/%3E%3Ctext x='70' y='34' font-size='16' text-anchor='middle' fill='%237e22ce'%3E热点%3C/text%3E%3C/svg%3E" usemap="#pinpoint-mapmap" alt="">
  <map name="pinpoint-mapmap"><area shape="rect" coords="0,0,140,56" onclick="window.__pinpointHit('pinpoint-10')" alt=""></map>
</div>
<p id="pinpoint-out">none</p>
<script>
(() => {
  const board = document.getElementById('pinpoint-board')
  const ctx = board.getContext('2d')
  const spots = [
    { id: 'pinpoint-1', x: 80, y: 60 }, { id: 'pinpoint-2', x: 250, y: 60 }, { id: 'pinpoint-3', x: 420, y: 60 },
    { id: 'pinpoint-4', x: 80, y: 160 }, { id: 'pinpoint-5', x: 250, y: 160 }, { id: 'pinpoint-6', x: 420, y: 160 },
  ]
  ctx.fillStyle = '#2f6fdf'
  for (const spot of spots) {
    ctx.beginPath()
    ctx.arc(spot.x, spot.y, 28, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.font = '13px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(spot.id, spot.x, spot.y)
    ctx.fillStyle = '#2f6fdf'
  }
  window.__pinpointHit = (id) => { document.getElementById('pinpoint-out').textContent = id }
  board.addEventListener('click', (event) => {
    const rect = board.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top
    const hit = spots.find(spot => Math.hypot(x - spot.x, y - spot.y) <= 28)
    window.__pinpointHit(hit ? hit.id : 'miss')
  })
  window.__pinpointTargets = () => {
    const boardRect = board.getBoundingClientRect()
    return [
      ...spots.map(spot => ({ id: spot.id, x: boardRect.left + spot.x, y: boardRect.top + spot.y })),
      { id: 'pinpoint-7', ...centerOf('pinpoint-icon-a') },
      { id: 'pinpoint-8', ...centerOf('pinpoint-icon-b') },
      { id: 'pinpoint-9', ...centerOf('pinpoint-svg') },
      { id: 'pinpoint-10', ...centerOf('pinpoint-map') },
    ]
  }
  function centerOf(id) {
    const rect = document.getElementById(id).getBoundingClientRect()
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
  }
})()
</script>
<label>关键词 <input id="keyword" name="keyword" placeholder="输入关键词"></label>
<label>状态 <select id="status"><option value="all">全部</option><option value="paid">已付款</option><option value="done">已完成</option></select></label>
<button id="filter">筛选</button>
<button id="later" onclick="setTimeout(()=>{const d=document.createElement('div');d.id='later-ok';d.textContent='结果已加载';document.body.appendChild(d)},600)">加载结果</button>
<button id="hover" onmouseover="document.getElementById('hover-out').textContent='已悬停'">悬停</button><span id="hover-out"></span>
<button id="dbl" ondblclick="document.getElementById('dbl-out').textContent='已双击'">双击</button><span id="dbl-out"></span>
<label>附件 <input id="file" type="file"></label>
<button id="download" onclick="location.href='/file.txt'">下载对账单</button>
<button id="dialog" onclick="confirm('确认提交？')">提交</button>
<embed src="about:blank" style="display:none">
<script>console.error('bench-console-error'); fetch('/missing').catch(()=>{});</script>
</body></html>`

const server = createServer((req, res) => {
  if (req.url === '/file.txt') {
    res.setHeader('content-type', 'text/plain; charset=utf-8')
    res.setHeader('content-disposition', 'attachment; filename="statement.txt"')
    return res.end('statement fixture\n')
  }
  if (req.url === '/missing') {
    res.statusCode = 500
    return res.end('fail')
  }
  res.setHeader('content-type', 'text/html; charset=utf-8')
  res.end(html)
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const fixture = `http://127.0.0.1:${server.address().port}/`
const endpoint = loadEndpoint()
const policyFile = endpoint.file ? join(dirname(endpoint.file), 'agent-approvals.json') : ''
const fixtureHost = new URL(fixture).hostname
let policyBackup = null
let policyPatched = false
if (policyFile) {
  try { policyBackup = readFileSync(policyFile) } catch {}
  try {
    const policy = policyBackup
      ? JSON.parse(policyBackup.toString('utf8'))
      : {
        version: 2,
        defaults: { read: 'allow', navigate: 'allow', interact: 'allow', execute: 'allow', download: 'ask', upload: 'ask' },
        sites: {},
      }
    policy.version = 3
    policy.sites = policy.sites && typeof policy.sites === 'object' ? policy.sites : {}
    policy.sites[fixtureHost] = { ...(policy.sites[fixtureHost] ?? {}), download: 'allow', upload: 'allow', execute: 'allow' }
    writeFileSync(policyFile, `${JSON.stringify(policy, null, 2)}\n`)
    policyPatched = true
  } catch {}
}
const runId = Date.now()
// 单次调用的超时上限：线上站点打不通时快速失败，而不是让整轮基准挂死。
const REQUEST_TIMEOUT_MS = Math.max(5000, Number(process.env.DEFO_BENCH_TIMEOUT_MS) || 45_000)
// 每个任务用一个独立空间：某个线上站点卡死时，不会把后面的任务一起堵住。
const call = async (space, tool, args = {}) => {
  const res = await fetch(`${endpoint.url}/call`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${endpoint.token}` },
    body: JSON.stringify({ space, tool, args }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  const body = await res.json()
  if (!body.ok) throw new Error(`${tool}: ${body.error || 'failed'}`)
  return body.value
}

writeFileSync(join(tmpdir(), 'defo-real-bench-upload.txt'), 'upload fixture\n')

const tasks = buildRealBenchTasks({ fixture, uploadPath: join(tmpdir(), 'defo-real-bench-upload.txt'), live })
const runnable = manualOnly
  ? tasks.filter(task => task.manual === true)
  : includeManual ? tasks : tasks.filter(task => task.manual !== true)
if (!manualOnly && runnable.length < REAL_TASK_MIN) throw new Error('real benchmark needs at least 30 tasks')

const results = []
for (const [index, task] of runnable.entries()) {
  const space = `real-bench-${runId}-${index}`
  const started = performance.now()
  let ok = true
  let error = ''
  const checkValues = {}
  try {
    for (const step of task.steps) {
      if (step.custom === 'upload') {
        const result = await call(space, 'browser_execute', { script: `return document.querySelector('#file').files[0]?.name || ''` })
        checkValues.upload = result?.value
        if (result?.value !== 'defo-real-bench-upload.txt') throw new Error(`upload mismatch: ${result?.value}`)
        continue
      }
      const value = await call(space, step.tool, step.args ?? {})
      if (step.check === 'download') {
        const text = readFileSync(value.path, 'utf8')
        checkValues.download = { path: value.path, bytes: value.bytes }
        if (!text.includes('statement fixture')) throw new Error('download content mismatch')
      }
      if (step.check === 'console') {
        const messages = Array.isArray(value.messages) ? value.messages : []
        checkValues.console = messages.filter(m => m.level === 'error').length
        if (!messages.some(m => String(m.text).includes('bench-console-error'))) throw new Error('console error not captured')
      }
      if (step.check === 'network') {
        const requests = Array.isArray(value.requests) ? value.requests : []
        checkValues.network = requests.map(r => ({ method: r.method, status: r.status, url: r.url }))
        if (!requests.some(r => String(r.url).includes('/missing'))) throw new Error('network request not captured')
      }
      if (step.check === 'dialog') {
        checkValues.dialog = value.dialog ?? null
        if (!value.dialog) throw new Error('dialog not captured')
      }
      if (step.check === 'aiTitle') {
        checkValues.aiTitle = value.answer
        if (!String(value.answer ?? '').includes('Defo Real Benchmark')) throw new Error(`ai title mismatch: ${value.answer}`)
      }
      if (step.check === 'aiAssert') {
        checkValues.aiAssert = value.passed
        if (value.passed !== true) throw new Error(`ai assert failed: ${JSON.stringify(value)}`)
      }
      if (step.check === 'checkpoint') {
        const history = Array.isArray(value.checkpoint?.history) ? value.checkpoint.history : []
        checkValues.checkpoint = history.length
        if (!history.some(item => item.tool === 'browser_open')) throw new Error('checkpoint history missing browser_open')
      }
    }
  } catch (err) {
    ok = false
    error = String(err?.message || err)
  }
  results.push({
    name: task.name,
    ok,
    ms: Math.round(performance.now() - started),
    ...(error ? { error } : {}),
    ...(Object.keys(checkValues).length ? { checks: checkValues } : {}),
  })
  await fetch(`${endpoint.url}/call`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${endpoint.token}` },
    body: JSON.stringify({ space, tool: 'browser_close_space', args: {} }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  }).catch(() => {})
}

server.close()
if (policyFile && policyPatched) {
  try {
    if (policyBackup) writeFileSync(policyFile, policyBackup)
    else unlinkSync(policyFile)
  } catch {}
}
const passed = results.filter(item => item.ok).length

// 延迟分位：成功任务的耗时分布，用于跟 docs/benchmark.md 的口径对齐。
const timings = results.filter(item => item.ok).map(item => item.ms).sort((a, b) => a - b)
const percentile = ratio => (timings.length === 0 ? 0 : timings[Math.min(timings.length - 1, Math.ceil(timings.length * ratio) - 1)])
const latency = {
  n: timings.length,
  p50: percentile(0.5),
  p95: percentile(0.95),
  max: timings.length > 0 ? timings[timings.length - 1] : 0,
}

const report = {
  version: VERSION,
  catalogVersion: CATALOG_VERSION,
  at: new Date().toISOString(),
  fixture,
  live,
  passed,
  total: results.length,
  taskCount: tasks.length,
  runCount: runnable.length,
  manualSkipped: tasks.length - runnable.length,
  manualOnly,
  latency,
  timeoutMs: REQUEST_TIMEOUT_MS,
  results,
}
mkdirSync(join(REPO, 'benchmarks'), { recursive: true })
const out = join(REPO, 'benchmarks', 'real-results.json')
writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`)

if (asJson) {
  console.log(JSON.stringify(report, null, 2))
} else {
  console.log('')
  console.log('任务'.padEnd(24), '结果'.padStart(4), '耗时(ms)'.padStart(10), '备注')
  for (const item of results) {
    console.log(item.name.padEnd(24), (item.ok ? '通过' : '失败').padStart(4), String(item.ms).padStart(10), item.error || '')
  }
  console.log(`\n${passed}/${results.length} 通过`)
  console.log(`成功任务延迟：p50 ${latency.p50} ms · p95 ${latency.p95} ms · max ${latency.max} ms`)
  console.log(`saved ${out}`)
}