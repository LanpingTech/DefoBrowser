#!/usr/bin/env node
// 三平台安装/启动矩阵的证据收集器。
// 在目标平台真机上运行，传入安装包或解包后的可执行文件；没有对应宿主时明确记 blocked。
//
// Windows 示例：
//   node scripts/qa-platform-matrix.mjs --platform win32 \
//     --installer dist/Defo-Setup-0.0.9.exe \
//     --app "dist/win-unpacked/Defo Browser.exe"
// macOS / Linux 示例：
//   node scripts/qa-platform-matrix.mjs --platform darwin --app "/Applications/Defo Browser.app/Contents/MacOS/Defo Browser"
//   node scripts/qa-platform-matrix.mjs --platform linux --app "./dist/linux-unpacked/defo-browser"

import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const ROOT = resolve(import.meta.dirname, '..')
const args = process.argv.slice(2)
const option = (name, fallback = '') => {
  const index = args.indexOf(name)
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback
}
const platform = option('--platform', process.platform)
const appPath = option('--app', '')
const installer = option('--installer', '')
const evidenceFile = resolve(option('--evidence', join(ROOT, 'docs', 'qa', '0.0.9', 'platform-matrix.json')))
const entries = []

function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex')
}

function fileInfo(file) {
  if (!file || !existsSync(file)) return null
  const info = statSync(file)
  return { path: resolve(file), bytes: info.size, sha256: sha256(file) }
}

async function probeStart(file, timeoutMs = 30_000) {
  const userData = mkdtempSync(join(tmpdir(), `defo-platform-${platform}-`))
  const child = spawn(file, [`--user-data-dir=${userData}`], {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  })
  let output = ''
  const append = chunk => { output = `${output}${String(chunk)}`.slice(-8000) }
  child.stdout?.on('data', append)
  child.stderr?.on('data', append)
  const logFile = join(userData, 'logs', 'dsh.log')
  const deadline = Date.now() + timeoutMs
  let started = false
  while (Date.now() < deadline) {
    if (existsSync(logFile)) {
      try {
        const text = readFileSync(logFile, 'utf8')
        if (/bridge listening/.test(text) && /dsh web url received/.test(text)) {
          started = true
          break
        }
      } catch {}
    }
    if (child.exitCode !== null) break
    await delay(300)
  }
  const alive = child.exitCode === null
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    else child.kill('SIGKILL')
  } catch {}
  await delay(800)
  try { rmSync(userData, { recursive: true, force: true }) } catch {}
  return { started, alive, output: output.slice(-2000) }
}

async function main() {
  const hostMatches = platform === process.platform
  const appInfo = fileInfo(appPath)
  const installerInfo = fileInfo(installer)
  if (!hostMatches) {
    entries.push({
      platform,
      status: 'blocked',
      reason: `当前宿主是 ${process.platform}，无法在 ${platform} 上启动和验证`,
      installer: installerInfo,
    })
  } else if (!appInfo) {
    entries.push({ platform, status: 'blocked', reason: '没有提供可启动的应用路径', installer: installerInfo })
  } else {
    const start = await probeStart(appInfo.path)
    entries.push({
      platform,
      status: start.started ? 'pass' : 'failed',
      reason: start.started ? '应用启动并拉起本地服务' : '未在超时内看到本地服务就绪',
      app: appInfo,
      installer: installerInfo,
      start,
      coreFlow: 'not-covered',
      note: '本探针只验证安装/启动；核心业务流程由 rail-regression 与真实基准覆盖，需在目标平台补跑。',
    })
  }
  const report = {
    version: '0.0.9',
    generatedAt: new Date().toISOString(),
    host: process.platform,
    items: entries,
    ok: entries.every(item => item.status === 'pass'),
  }
  mkdirSync(dirname(evidenceFile), { recursive: true })
  writeFileSync(evidenceFile, `${JSON.stringify(report, null, 2)}\n`, 'utf8')
  console.log(JSON.stringify({ ok: report.ok, file: evidenceFile, items: entries }, null, 2))
  process.exit(report.ok ? 0 : 1)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})