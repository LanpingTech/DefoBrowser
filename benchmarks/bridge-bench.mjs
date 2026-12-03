#!/usr/bin/env node
import { createServer } from 'node:http'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = join(HERE, '..')

const args = process.argv.slice(2)
function argValue(name, fallback) {
  const index = args.indexOf(name)
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback
}

function endpointCandidates() {
  const explicit = argValue('--endpoint', process.env.DEFO_AGENT_ENDPOINT)
  const list = []
  if (explicit) list.push(explicit)
  const appData = process.env.APPDATA
  if (appData) {
    list.push(join(appData, 'dsh-workbench', 'agent-endpoint.json'))
    list.push(join(appData, 'Defo Browser', 'agent-endpoint.json'))
  }
  list.push(join(REPO, 'logs', 'bench-endpoint.json'))
  return list
}

function loadEndpoint() {
  for (const file of endpointCandidates()) {
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8'))
      if (parsed?.url && parsed?.token) return parsed
    } catch {}
  }
  throw new Error('agent endpoint not found; start Defo first or pass --endpoint <file>')
}

function html(body) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>Defo Benchmark</title>
<style>body{font-family:system-ui;margin:24px}li{margin:2px 0}iframe{border:1px solid #ccc}</style>
</head><body>${body}</body></html>`
}

function mainPage(framePort) {
  const links = Array.from({ length: 200 }, (_, i) => `<li><a href="#item-${i}">条目 ${i} 链接</a></li>`).join('')
  const inputs = Array.from({ length: 30 }, (_, i) => `<label>字段 ${i} <input name="field-${i}" placeholder="输入 ${i}"></label>`).join('<br>')
  const buttons = Array.from({ length: 20 }, (_, i) => `<button id="btn-${i}" onclick="bump(${i})">操作按钮 ${i}</button>`).join(' ')
  return html(`
<h1>Defo 基准页面</h1>
<p>这是一个用于测量浏览器智能体桥接延迟的本地页面。包含大量链接、表单与按钮，以及一个跨域 iframe。</p>
<h2>链接列表</h2><ul>${links}</ul>
<h2>表单</h2>${inputs}
<h2>按钮</h2><div id="buttons">${buttons}</div>
<p id="out">计数 0</p>
<h2>跨域子框架</h2>
<iframe src="http://localhost:${framePort}/frame" width="600" height="300"></iframe>
<script>let n=0;function bump(i){n+=1;document.getElementById('out').textContent='计数 '+n+' 最后 '+i}</script>
`)
}

function framePage() {
  const buttons = Array.from({ length: 40 }, (_, i) => `<button id="fbtn-${i}" onclick="document.getElementById('fout').textContent='框架点击 '+${i}">框架按钮 ${i}</button>`).join(' ')
  return html(`<h3>跨域框架</h3><div>${buttons}</div><p id="fout">未点击</p>`)
}

async function startFixture() {
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    res.setHeader('Cache-Control', 'no-store')
    if (url.pathname === '/frame') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8')
      return res.end(framePage())
    }
    if (url.pathname === '/main') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8')
      return res.end(mainPage(server.address().port))
    }
    res.statusCode = 404
    res.end('not found')
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  return { server, port, url: `http://127.0.0.1:${port}/main` }
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))
  return sorted[index]
}

async function main() {
  const endpoint = loadEndpoint()
  const fixture = await startFixture()
  const health = await fetch(`${endpoint.url}/health`).then(res => res.json())
  console.log(`bridge ${endpoint.url} pid=${health.pid}`)
  console.log(`fixture ${fixture.url}`)

  const authHeaders = { 'content-type': 'application/json', authorization: `Bearer ${endpoint.token}` }
  const existing = await fetch(`${endpoint.url}/spaces`, { headers: authHeaders }).then(res => res.json()).catch(() => null)
  for (const item of existing?.spaces ?? []) {
    if (!String(item.space).startsWith('bench-')) continue
    await fetch(`${endpoint.url}/call`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ space: item.space, tool: 'browser_close_space', args: {} }),
    }).catch(() => {})
  }

  const space = `bench-${Date.now()}`
  async function call(tool, toolArgs = {}) {
    const res = await fetch(`${endpoint.url}/call`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${endpoint.token}` },
      body: JSON.stringify({ space, tool, args: toolArgs }),
    })
    const body = await res.json()
    if (!body.ok) throw new Error(`${tool}: ${body.error || 'failed'}`)
    return body.value
  }

  async function timed(label, fn, { warmup = 3, runs = 15 } = {}) {
    for (let i = 0; i < warmup; i += 1) await fn(i)
    const samples = []
    let bytes = 0
    for (let i = 0; i < runs; i += 1) {
      const started = performance.now()
      const value = await fn(i)
      samples.push(performance.now() - started)
      bytes = JSON.stringify(value ?? null).length
    }
    const sorted = [...samples].sort((a, b) => a - b)
    return {
      label,
      runs,
      p50: Math.round(percentile(sorted, 50) * 10) / 10,
      p95: Math.round(percentile(sorted, 95) * 10) / 10,
      max: Math.round(sorted[sorted.length - 1] * 10) / 10,
      avg: Math.round((samples.reduce((a, b) => a + b, 0) / samples.length) * 10) / 10,
      bytes,
    }
  }

  const results = []
  await call('browser_open', { url: fixture.url, limit: 200 })
  results.push(await timed('open（导航+快照）', () => call('browser_open', { url: fixture.url, limit: 200 })))
  const snapshot = await call('browser_snapshot', { limit: 200 })
  results.push(await timed('snapshot（含跨域框架）', () => call('browser_snapshot', { limit: 200 })))
  results.push(await timed('snapshot diff（无变化）', () => call('browser_snapshot', { diff: true, limit: 200 })))
  results.push(await timed('content markdown', () => call('browser_content', { format: 'markdown', maxChars: 20000 })))
  results.push(await timed('execute 简单脚本', () => call('browser_execute', { script: 'return document.querySelectorAll("a").length' })))

  const button = (snapshot.elements || []).find(el => el.kind === 'button')
  if (button) {
    results.push(await timed('click-ref 按钮', async () => {
      const fresh = await call('browser_snapshot', { query: '操作按钮', limit: 50 })
      const target = (fresh.elements || []).find(el => el.kind === 'button') || button
      return call('browser_click_ref', { snapshotId: fresh.snapshotId, ref: target.ref })
    }, { warmup: 2, runs: 10 }))
  }

  const frameInput = (snapshot.elements || []).find(el => /^框架按钮/.test(String(el.label ?? '')))
  if (frameInput) {
    const frameSnap = await call('browser_snapshot', { limit: 300 })
    const target = (frameSnap.elements || []).find(el => /^框架按钮/.test(String(el.label ?? '')))
    if (!target) throw new Error('frame button not found in snapshot')
    results.push(await timed('click-ref 跨域框架按钮', () => call('browser_click_ref', {
      snapshotId: frameSnap.snapshotId,
      ref: target.ref,
    }), { warmup: 2, runs: 10 }))
  }
  results.push(await timed('batch 20 步 execute', () => call('browser_batch', {
    steps: Array.from({ length: 20 }, (_, i) => ({
      tool: 'browser_execute',
      args: { script: `return ${i} + document.querySelectorAll("button").length` },
    })),
  }), { warmup: 2, runs: 10 }))

  results.push(await timed('open 新标签', async () => {
    const value = await call('browser_open', { url: fixture.url, newTab: true, limit: 120 })
    const tabs = (await call('browser_list_tabs')).tabs ?? []
    for (const tab of tabs) {
      if (!tab.active) await call('browser_close_tab', { tabId: tab.id })
    }
    return value
  }, { warmup: 2, runs: 6 }))
  results.push(await timed('list-tabs', () => call('browser_list_tabs'), { warmup: 2, runs: 10 }))

  await fetch(`${endpoint.url}/call`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${endpoint.token}` },
    body: JSON.stringify({ space, tool: 'browser_close_space', args: {} }),
  }).catch(() => {})
  fixture.server.close()
  fixture.server.closeAllConnections?.()

  const snapshotInfo = {
    snapshotId: snapshot.snapshotId,
    url: snapshot.url,
    elements: snapshot.elements?.length ?? 0,
    frameElements: (snapshot.elements || []).filter(el => /^框架按钮/.test(String(el.label ?? ''))).length,
    bytes: JSON.stringify(snapshot).length,
  }
  console.log('')
  console.log('操作'.padEnd(24), 'n'.padStart(3), 'p50(ms)'.padStart(9), 'p95(ms)'.padStart(9), 'max(ms)'.padStart(9), 'avg(ms)'.padStart(9), 'resp(B)'.padStart(9))
  for (const row of results) {
    console.log(row.label.padEnd(24), String(row.runs).padStart(3), String(row.p50).padStart(9), String(row.p95).padStart(9), String(row.max).padStart(9), String(row.avg).padStart(9), String(row.bytes).padStart(9))
  }
  console.log('')
  console.log('snapshot:', JSON.stringify(snapshotInfo))

  const report = {
    at: new Date().toISOString(),
    bridge: endpoint.url,
    fixture: fixture.url,
    snapshot: snapshotInfo,
    results,
  }
  mkdirSync(join(REPO, 'benchmarks'), { recursive: true })
  const out = join(REPO, 'benchmarks', 'results.json')
  writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`)
  console.log(`saved ${out}`)
}

main().catch((error) => {
  console.error(`benchmark failed: ${error?.stack || error}`)
  process.exitCode = 1
})