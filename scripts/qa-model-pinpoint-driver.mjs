// 模型指认实测：隔离 userData 启动应用，开启模型指认，跑 10 条人工指认基准。
// 用法：node scripts/qa-model-pinpoint-driver.mjs
// 证据：docs/qa/0.0.9/model-pinpoint.json

import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'

const require = createRequire(import.meta.url)
const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const ELECTRON = require('electron')
const MODE = String(process.env.DEFO_QA_PINPOINT_MODE || 'model')
const EVIDENCE = join(ROOT, 'docs', 'qa', '0.0.9', MODE === 'human' ? 'human-fallback.json' : 'model-pinpoint.json')

function isolatedEnv(userData, endpointFile, mode) {
  const sandbox = join(userData, 'sandbox')
  return {
    ...process.env,
    DEFO_QA_DOWNLOAD_DIR: join(sandbox, 'downloads'),
    DEFO_DOWNLOAD_ROOT: join(sandbox, 'downloads'),
    DEFO_TRAIL_DIR: join(sandbox, 'trail'),
    DEFO_AGENT_ENDPOINT: endpointFile,
    DEFO_LOGIN_PROFILES: join(userData, 'login-profiles.json'),
    DEFO_SESSION_MODELS_FILE: join(userData, 'session-models.json'),
    DEFO_PASSWORD_VAULT: join(userData, 'password-vault.bin'),
    DEFO_AGENT_APPROVALS: join(userData, 'agent-approvals.json'),
    DEFO_HISTORY_INDEX: join(userData, 'history-index.json'),
    DEFO_BOOKMARKS_FILE: join(userData, 'bookmarks.json'),
    DEFO_BOOKMARK_INDEX: join(userData, 'bookmark-index.json'),
    DEFO_UI_SETTINGS_FILE: join(userData, 'ui-settings.json'),
    DEFO_WORKSPACES_FILE: join(userData, 'workspaces.json'),
    DEFO_TAB_GROUPS_FILE: join(userData, 'tab-groups.json'),
    DEFO_SITE_LEARNINGS_FILE: join(userData, 'site-learnings.json'),
    DEFO_HUMAN_TABS_FILE: join(userData, 'human-tabs.json'),
    DEFO_DATA_FLOW_FILE: join(userData, 'data-flow.json'),
    DEFO_RECOVERY_SNAPSHOT: join(userData, 'recovery-snapshot.json'),
    DEFO_BENCH_TIMEOUT_MS: '25000',
    ...(mode === 'human'
      ? { DEFO_QA_AUTO_PINPOINT: '1' }
      : { DEFO_AGENT_AUTO_APPROVE: '1' }),
  }
}

function collectTail(child, limit = 12000) {
  const state = { text: '' }
  const append = (chunk) => {
    state.text = `${state.text}${String(chunk)}`
    if (state.text.length > limit) state.text = state.text.slice(-limit)
  }
  child.stdout?.on('data', append)
  child.stderr?.on('data', append)
  return state
}

async function waitFile(file, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (existsSync(file)) return true
    await delay(150)
  }
  return false
}

function run(cmd, args, options = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { ...options, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    const log = collectTail(child)
    child.once('exit', (code, signal) => resolve({ code, signal, stdout: log.text }))
  })
}

async function stopTree(child) {
  if (!child || child.exitCode !== null) return
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
    } else {
      child.kill('SIGKILL')
    }
  } catch {}
  await new Promise((resolve) => {
    const timer = setTimeout(resolve, 8000)
    child.once('exit', () => { clearTimeout(timer); resolve() })
  })
}

async function main() {
  const startedAt = new Date().toISOString()
  const userData = mkdtempSync(join(tmpdir(), 'defo-model-pinpoint-'))
  const endpointFile = join(userData, 'agent-endpoint.json')
  writeFileSync(join(userData, 'ui-settings.json'), `${JSON.stringify({
    selectionEntry: true,
    aiPanel: true,
    railVisible: true,
    verticalTabs: false,
    deepIndex: false,
    modelPinpoint: MODE !== 'human',
  }, null, 2)}\n`)
  const env = isolatedEnv(userData, endpointFile, MODE)
  const app = spawn(ELECTRON, [ROOT, `--user-data-dir=${userData}`], {
    cwd: ROOT,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  })
  const appLog = collectTail(app)
  let report = null
  let error = ''
  try {
    if (!await waitFile(endpointFile, 30_000)) throw new Error('agent endpoint was not created')
    // 给 DSH 的模型目录和设置 RPC 留出启动时间，避免第一条任务落在未就绪窗口。
    await delay(9000)
    const bench = await run(process.execPath, ['benchmarks/real-tasks.mjs', '--manual-only', '--json'], {
      cwd: ROOT,
      env: { ...process.env, DEFO_AGENT_ENDPOINT: endpointFile },
    })
    const text = String(bench.stdout || '').trim()
    const start = text.indexOf('{')
    if (start >= 0) {
      try { report = JSON.parse(text.slice(start)) } catch {}
    }
    if (!report) throw new Error(`benchmark output was not JSON: ${text.slice(-800)}`)
    if (bench.code !== 0) error = `benchmark exited with code ${bench.code}`
  } catch (caught) {
    error = String(caught?.message || caught)
  } finally {
    await stopTree(app)
    if (process.env.DEFO_QA_KEEP !== '1') {
      try { rmSync(userData, { recursive: true, force: true }) } catch {}
    } else {
      console.log(`kept: ${userData}`)
    }
  }
  const results = Array.isArray(report?.results) ? report.results : []
  const passed = results.filter(item => item.ok).length
  const evidence = {
    version: '0.0.9',
    startedAt,
    finishedAt: new Date().toISOString(),
    error,
    mode: MODE === 'human' ? 'qa-human-fallback' : 'model-pinpoint',
    catalogVersion: report?.catalogVersion ?? null,
    passed,
    total: results.length,
    ok: !error && results.length >= 10 && passed >= 8,
    latency: report?.latency ?? null,
    results: results.map(item => ({ name: item.name, ok: item.ok, ms: item.ms, ...(item.error ? { error: item.error } : {}) })),
    appLogTail: appLog.text.slice(-4000),
  }
  mkdirSync(dirname(EVIDENCE), { recursive: true })
  writeFileSync(EVIDENCE, `${JSON.stringify(evidence, null, 2)}\n`, 'utf8')
  console.log(`${passed}/${results.length} passed${error ? ` (${error})` : ''}`)
  console.log(`evidence: ${EVIDENCE}`)
  process.exit(evidence.ok ? 0 : 1)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})