// 三轮回合：应用内写入任务和审批 → SIGKILL → 重启核对恢复 → 结束本轮。
// 用法：node scripts/qa-crash-recovery-driver.mjs
// 证据：docs/qa/0.0.9/crash-recovery.json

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
const EVIDENCE = join(ROOT, 'docs', 'qa', '0.0.9', 'crash-recovery.json')
const ROUNDS = Number(process.env.DEFO_QA_CRASH_ROUNDS || 3)
const RESULT_TIMEOUT = 45_000

function isolatedEnv(userData, mode, key, resultFile) {
  const sandbox = join(userData, 'sandbox')
  return {
    ...process.env,
    DEFO_QA_CRASH: '1',
    DEFO_QA_CRASH_MODE: mode,
    DEFO_QA_CRASH_KEY: key,
    DEFO_QA_CRASH_RESULT: resultFile,
    DEFO_QA_DOWNLOAD_DIR: join(sandbox, 'downloads'),
    DEFO_DOWNLOAD_ROOT: join(sandbox, 'downloads'),
    DEFO_TRAIL_DIR: join(sandbox, 'trail'),
    DEFO_AGENT_ENDPOINT: join(userData, 'agent-endpoint.json'),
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
  }
}

function startApp(userData, env) {
  return spawn(ELECTRON, [ROOT, `--user-data-dir=${userData}`], {
    cwd: ROOT,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  })
}

function collectTail(child, limit = 8000) {
  const state = { text: '' }
  const append = (chunk) => {
    state.text = `${state.text}${String(chunk)}`
    if (state.text.length > limit) state.text = state.text.slice(-limit)
  }
  child.stdout?.on('data', append)
  child.stderr?.on('data', append)
  return state
}

function waitExit(child, timeoutMs) {
  return new Promise((resolve) => {
    let done = false
    const timer = setTimeout(() => {
      if (done) return
      done = true
      resolve({ exited: false })
    }, timeoutMs)
    child.once('exit', (code, signal) => {
      if (done) return
      done = true
      clearTimeout(timer)
      resolve({ exited: true, code, signal })
    })
  })
}

async function waitResult(child, file, timeoutMs = RESULT_TIMEOUT) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (existsSync(file)) {
      try {
        return JSON.parse(readFileSync(file, 'utf8'))
      } catch {}
    }
    if (child.exitCode !== null) return null
    await delay(120)
  }
  return null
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
  await waitExit(child, 8000)
}

async function runCycle(round) {
  const userData = mkdtempSync(join(tmpdir(), `defo-crash-${round}-`))
  const key = `qa-recovery-${round}-${Date.now()}`
  const crashResult = join(userData, 'crash-result.json')
  const verifyResult = join(userData, 'verify-result.json')
  const evidence = { round, key, pass: false }
  let crashChild
  let verifyChild
  try {
    crashChild = startApp(userData, isolatedEnv(userData, 'crash', key, crashResult))
    const crashLog = collectTail(crashChild)
    const crash = await waitResult(crashChild, crashResult)
    // 应用内的 SIGKILL 在 Electron 主进程上不一定生效，这里再从外部强杀整棵进程树。
    await waitExit(crashChild, 1200)
    await stopTree(crashChild)
    const crashExit = crashChild.exitCode !== null || crashChild.signalCode !== null
    evidence.crash = {
      ...(crash ?? { pass: false, error: 'no crash phase result' }),
      killedByDriver: true,
      exited: crashExit,
      logTail: crashLog.text.slice(-2000),
    }
    if (!crash || !crash.key) throw new Error(`crash phase failed: ${crashLog.text.slice(-500)}`)

    verifyChild = startApp(userData, isolatedEnv(userData, 'verify', key, verifyResult))
    const verifyLog = collectTail(verifyChild)
    const verify = await waitResult(verifyChild, verifyResult)
    evidence.verify = { ...(verify ?? { pass: false, error: 'no verify phase result' }), logTail: verifyLog.text.slice(-3000) }
    if (!verify) throw new Error(`verify phase failed: ${verifyLog.text.slice(-500)}`)
    evidence.pass = crash.key === key
      && verify.key === key
      && verify.pass === true
      && verify.recovery?.abnormal === true
      && verify.approvalHidden === true
      && verify.snapshotContainsPromptText === false
  } catch (error) {
    evidence.error = String(error?.message || error)
  } finally {
    await stopTree(verifyChild)
    evidence.snapshotExists = existsSync(join(userData, 'recovery-snapshot.json'))
    try { rmSync(userData, { recursive: true, force: true }) } catch {}
  }
  return evidence
}

async function main() {
  const startedAt = new Date().toISOString()
  const rounds = []
  for (let index = 1; index <= ROUNDS; index += 1) {
    const result = await runCycle(index)
    rounds.push(result)
    console.log(`round ${index}: ${result.pass ? 'PASS' : 'FAIL'}${result.error ? ` (${result.error})` : ''}`)
  }
  const report = {
    version: '0.0.9',
    startedAt,
    finishedAt: new Date().toISOString(),
    rounds: rounds.length,
    pass: rounds.filter(item => item.pass).length,
    ok: rounds.length === ROUNDS && rounds.every(item => item.pass),
    items: rounds,
  }
  mkdirSync(dirname(EVIDENCE), { recursive: true })
  writeFileSync(EVIDENCE, `${JSON.stringify(report, null, 2)}\n`, 'utf8')
  console.log(`evidence: ${EVIDENCE}`)
  process.exit(report.ok ? 0 : 1)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})