#!/usr/bin/env node
import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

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
const space = `real-bench-${Date.now()}`
const call = async (tool, args = {}) => {
  const res = await fetch(`${endpoint.url}/call`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${endpoint.token}` },
    body: JSON.stringify({ space, tool, args }),
  })
  const body = await res.json()
  if (!body.ok) throw new Error(`${tool}: ${body.error || 'failed'}`)
  return body.value
}

const tasks = [
  {
    name: '订单筛选与异步结果',
    steps: [
      { tool: 'browser_open', args: { url: fixture } },
      { tool: 'browser_fill', args: { fields: [{ selector: '#keyword', value: '咖啡杯' }] } },
      { tool: 'browser_select_option', args: { selector: '#status', value: 'paid' } },
      { tool: 'browser_click', args: { selector: '#filter' } },
      { tool: 'browser_click', args: { selector: '#later' } },
      { tool: 'browser_wait_for', args: { selector: '#later-ok', timeoutMs: 5000 } },
      { tool: 'browser_assert', args: { selector: '#later-ok', text: '结果已加载', timeoutMs: 3000 } },
      { tool: 'browser_assert', args: { selector: '#status', value: 'paid', timeoutMs: 2000 } },
    ],
  },
  {
    name: '悬停双击与下拉',
    steps: [
      { tool: 'browser_open', args: { url: fixture } },
      { tool: 'browser_hover', args: { selector: '#hover' } },
      { tool: 'browser_assert', args: { selector: '#hover-out', text: '已悬停' } },
      { tool: 'browser_double_click', args: { selector: '#dbl' } },
      { tool: 'browser_assert', args: { selector: '#dbl-out', text: '已双击' } },
    ],
  },
  {
    name: '角色定位与自然语言断言',
    steps: [
      { tool: 'browser_open', args: { url: fixture } },
      { tool: 'browser_click', args: { role: 'button', name: '筛选' } },
      { tool: 'browser_ai_query', args: { question: '标题是什么' }, check: 'aiTitle' },
      { tool: 'browser_ai_assert', args: { statement: '页面包含 订单工作台', timeoutMs: 1500 }, check: 'aiAssert' },
      { tool: 'browser_checkpoint', args: { action: 'get' }, check: 'checkpoint' },
    ],
  },
  {
    name: '上传校验',
    steps: [
      { tool: 'browser_open', args: { url: fixture } },
      { tool: 'browser_upload_file', args: { selector: '#file', filePath: join(tmpdir(), 'defo-real-bench-upload.txt') } },
      { tool: 'browser_assert', args: { selector: '#file', expression: undefined, timeoutMs: 2000 }, custom: 'upload' },
    ],
  },
  {
    name: '下载对账单',
    steps: [
      { tool: 'browser_open', args: { url: fixture } },
      { tool: 'browser_download', args: { url: `${fixture}file.txt` }, check: 'download' },
    ],
  },
  {
    name: '诊断与对话框',
    steps: [
      { tool: 'browser_open', args: { url: fixture } },
      { tool: 'browser_console', args: {} , check: 'console' },
      { tool: 'browser_network', args: { urlContains: '/missing', limit: 20 }, check: 'network' },
      { tool: 'browser_click', args: { selector: '#dialog' } },
      { tool: 'browser_dialog', args: { action: 'inspect' }, check: 'dialog' },
    ],
  },
]

if (live) {
  tasks.push(
    {
      name: '线上示例页',
      steps: [
        { tool: 'browser_open', args: { url: 'https://example.com/' } },
        { tool: 'browser_assert', args: { expression: `document.title.toLowerCase().includes('example')`, timeoutMs: 8000 } },
      ],
    },
    {
      name: '线上搜索页',
      steps: [
        { tool: 'browser_open', args: { url: 'https://www.bing.com/search?q=Defo%E6%99%BA%E8%83%BD%E6%B5%8F%E8%A7%88%E5%99%A8' } },
        { tool: 'browser_assert', args: { selector: '#b_results, main', state: 'exists', timeoutMs: 8000 } },
      ],
    },
  )
}

writeFileSync(join(tmpdir(), 'defo-real-bench-upload.txt'), 'upload fixture\n')

const results = []
for (const task of tasks) {
  const started = performance.now()
  let ok = true
  let error = ''
  const checkValues = {}
  try {
    for (const step of task.steps) {
      if (step.custom === 'upload') {
        const result = await call('browser_execute', { script: `return document.querySelector('#file').files[0]?.name || ''` })
        checkValues.upload = result?.value
        if (result?.value !== 'defo-real-bench-upload.txt') throw new Error(`upload mismatch: ${result?.value}`)
        continue
      }
      const value = await call(step.tool, step.args ?? {})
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
  }).catch(() => {})
}

server.close()
if (policyFile && policyPatched) {
  try {
    if (policyBackup) writeFileSync(policyFile, policyBackup)
    else unlinkSync(policyFile)
  } catch {}
}
console.log('')
console.log('任务'.padEnd(24), '结果'.padStart(4), '耗时(ms)'.padStart(10), '备注')
for (const item of results) {
  console.log(item.name.padEnd(24), (item.ok ? '通过' : '失败').padStart(4), String(item.ms).padStart(10), item.error || '')
}
const passed = results.filter(item => item.ok).length
console.log(`\n${passed}/${results.length} 通过`)

const report = { version: VERSION, at: new Date().toISOString(), fixture, live, passed, total: results.length, results }
mkdirSync(join(REPO, 'benchmarks'), { recursive: true })
const out = join(REPO, 'benchmarks', 'real-results.json')
writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`)
console.log(`saved ${out}`)