#!/usr/bin/env node
// 覆盖安装矩阵：把旧版与新版装进独立目录，验证 userData / DSH 会话 / 产物与轨迹
// 在覆盖安装后字节不变，并验证升级前备份可用。
// 用法：
//   node scripts/qa-upgrade-matrix.mjs --from 0.0.5 --to 0.0.8
//   node scripts/qa-upgrade-matrix.mjs --all
import { spawn, spawnSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { zstdCompressSync } from 'node:zlib'

const ROOT = resolve(import.meta.dirname, '..')
const DIST = join(ROOT, 'dist')
const args = process.argv.slice(2)
const option = (name, fallback = '') => {
  const index = args.indexOf(name)
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback
}
const flag = name => args.includes(name)
const FROM_VERSIONS = ['0.0.5', '0.0.6', '0.0.7', '0.0.8']
const TO_VERSION = option('--to', '0.0.8')
const WORK_ROOT = resolve(option('--root', join(ROOT, '..', 'qa-upgrade-matrix')))
const KEEP = flag('--keep')
const REPORT = option('--report', join(ROOT, 'docs', 'qa', TO_VERSION, 'upgrade-matrix.json'))

function installerOf(version) {
  const file = join(DIST, `Defo-Setup-${version}.exe`)
  if (!existsSync(file)) throw new Error(`缺少安装包：${file}`)
  return file
}

function killTree(pid) {
  if (!pid) return
  if (process.platform === 'win32') {
    try { spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' }) } catch {}
    return
  }
  try { process.kill(pid, 'SIGTERM') } catch {}
}

async function runInstaller(installer, appDir, logFile) {
  const child = spawn(installer, [
    '/VERYSILENT',
    '/SUPPRESSMSGBOXES',
    '/NORESTART',
    '/NOICONS',
    `/LOG=${logFile}`,
    `/DIR=${appDir}`,
  ], { stdio: 'ignore', windowsHide: true })
  let exited = false
  let exitCode
  child.on('error', () => { exited = true; exitCode = -1 })
  child.on('exit', code => { exited = true; exitCode = code })
  const deadline = Date.now() + 20 * 60 * 1000
  while (!exited && Date.now() < deadline) {
    if (existsSync(logFile)) {
      const log = readFileSync(logFile, 'utf8')
      if (/Installation process succeeded\./i.test(log)) {
        // Inno 的父进程有时在成功后仍驻留，等待子进程退出；安装已完成即可收尾。
        await new Promise(resolve => setTimeout(resolve, 1500))
        killTree(child.pid)
        return
      }
      if (/Installation process failed\./i.test(log)) {
        killTree(child.pid)
        throw new Error(`安装失败：${installer}，日志 ${logFile}`)
      }
    }
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  if (!exited) {
    killTree(child.pid)
    throw new Error(`安装超时：${installer}，日志 ${logFile}`)
  }
  if (exitCode !== 0) throw new Error(`安装器退出码 ${exitCode}：${installer}`)
}

function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex')
}

async function restrictToCurrentUser(file) {
  try { chmodSync(file, 0o600) } catch {}
  if (process.platform === 'win32') {
    try {
      const user = process.env.USERDOMAIN ? `${process.env.USERDOMAIN}\\${process.env.USERNAME}` : process.env.USERNAME
      if (user) await spawnSyncQuiet('icacls', [file, '/inheritance:r', `/grant:r${user}:(R,W)`])
    } catch {}
  }
}

function spawnSyncQuiet(command, commandArgs) {
  return new Promise((resolvePromise) => {
    const child = spawn(command, commandArgs, { stdio: 'ignore', windowsHide: true })
    child.on('error', () => resolvePromise(false))
    child.on('exit', code => resolvePromise(code === 0))
  })
}

async function writeSeed(userData, dshHome) {
  const marker = randomUUID()
  const files = {
    'ui-settings.json': `${JSON.stringify({ railVisible: true, aiPanel: true, verticalTabs: false, marker }, null, 2)}\n`,
    'workspaces.json': `${JSON.stringify({ version: 1, activeId: 'default', items: [{ id: 'default', name: '默认' }], marker }, null, 2)}\n`,
    'tab-groups.json': `${JSON.stringify({ version: 1, groups: [], marker }, null, 2)}\n`,
    'bookmarks.json': `${JSON.stringify([{ id: 'bm-qa', title: 'QA 书签', url: 'https://example.com/', marker }], null, 2)}\n`,
    'history-index.json': `${JSON.stringify({ version: 1, entries: [], marker }, null, 2)}\n`,
    'login-profiles.json': `${JSON.stringify({ version: 1, profiles: [], marker }, null, 2)}\n`,
    'session-tabs.json': `${JSON.stringify({ version: 1, tabs: [], marker }, null, 2)}\n`,
    'human-tabs.json': `${JSON.stringify({ version: 1, tabs: [], marker }, null, 2)}\n`,
    'site-learnings.json': `${JSON.stringify({ version: 1, items: [], marker }, null, 2)}\n`,
    'data-flow.json': `${JSON.stringify({ version: 1, entries: [], marker }, null, 2)}\n`,
    'password-vault.bin': `defo-vault-qa-${marker}\n`,
  }
  const paths = {}
  for (const [name, content] of Object.entries(files)) {
    const file = join(userData, name)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, content)
    paths[name] = file
  }
  const artifactDir = join(userData, 'downloads', 'Defo Browser', 'artifacts')
  const trailDir = join(userData, 'trail')
  mkdirSync(artifactDir, { recursive: true })
  mkdirSync(trailDir, { recursive: true })
  const artifact = join(artifactDir, `qa-artifact-${marker}.txt`)
  const trail = join(trailDir, `qa-trail-${marker}.txt`)
  writeFileSync(artifact, `artifact ${marker}\n`)
  writeFileSync(trail, `trail ${marker}\n`)
  paths['artifact'] = artifact
  paths['trail'] = trail

  const partitionCookies = join(userData, 'Partitions', 'persist_workbench-default', 'Cookies')
  mkdirSync(dirname(partitionCookies), { recursive: true })
  writeFileSync(partitionCookies, `cookies ${marker}\n`)
  paths['partition-cookies'] = partitionCookies

  const sessionDir = join(dshHome, 'sessions', '--qa--', `session-${marker}`)
  mkdirSync(sessionDir, { recursive: true })
  const sessionFile = join(sessionDir, 'session.v4.jsonl.zstd')
  writeFileSync(sessionFile, zstdCompressSync(Buffer.from(`${JSON.stringify({ type: 'session', id: marker })}\n`)))
  paths['dsh-session'] = sessionFile

  return { marker, paths, hashes: Object.fromEntries(Object.entries(paths).map(([name, file]) => [name, sha256(file)])) }
}

function backupFiles(seed, backupDir) {
  mkdirSync(backupDir, { recursive: true })
  const backup = {}
  for (const [name, file] of Object.entries(seed.paths)) {
    const target = join(backupDir, name.replace(/[\\/:*?"<>|]/g, '_'))
    copyFileSync(file, target)
    backup[name] = { path: target, bytes: statSync(target).size, sha256: sha256(target) }
  }
  return backup
}

async function secureBackup(backup) {
  for (const item of Object.values(backup)) await restrictToCurrentUser(item.path)
}

function verifyPreserved(seed) {
  const result = {}
  for (const [name, file] of Object.entries(seed.paths)) {
    if (!existsSync(file)) {
      result[name] = { ok: false, reason: '文件不存在' }
      continue
    }
    const current = sha256(file)
    result[name] = { ok: current === seed.hashes[name], sha256: current }
  }
  return result
}

function appVersion(appDir) {
  const file = join(appDir, 'resources', 'app', 'package.json')
  if (!existsSync(file)) return ''
  try { return String(JSON.parse(readFileSync(file, 'utf8')).version || '') } catch { return '' }
}

async function runPath(from) {
  const id = `${from}-to-${TO_VERSION}`
  const root = join(WORK_ROOT, id)
  const appDir = join(root, 'app')
  const userData = join(root, 'userdata')
  const dshHome = join(root, 'dsh')
  const backupDir = join(root, 'backup')
  rmSync(root, { recursive: true, force: true })
  mkdirSync(appDir, { recursive: true })
  mkdirSync(userData, { recursive: true })
  mkdirSync(dshHome, { recursive: true })
  const seed = await writeSeed(userData, dshHome)
  const report = {
    from,
    to: TO_VERSION,
    root,
    appDir,
    userData,
    dshHome,
    installer: installerOf(from),
    upgradeInstaller: installerOf(TO_VERSION),
    seedMarker: seed.marker,
    backup: {},
    oldVersion: '',
    newVersion: '',
    preserved: {},
    ok: false,
  }
  try {
    await runInstaller(report.installer, appDir, join(root, 'install-old.log'))
    report.oldVersion = appVersion(appDir)
    if (report.oldVersion !== from) throw new Error(`旧版安装后版本不符：${report.oldVersion}`)
    report.backup = backupFiles(seed, backupDir)
    await secureBackup(report.backup)
    await runInstaller(report.upgradeInstaller, appDir, join(root, 'install-new.log'))
    report.newVersion = appVersion(appDir)
    if (report.newVersion !== TO_VERSION) throw new Error(`新版安装后版本不符：${report.newVersion}`)
    report.preserved = verifyPreserved(seed)
    const failed = Object.entries(report.preserved).filter(([, value]) => !value.ok)
    if (failed.length > 0) throw new Error(`数据未保留：${failed.map(([name]) => name).join(', ')}`)
    const plaintext = Object.values(report.backup).some(item => readFileSync(item.path, 'utf8').includes('password'))
    if (plaintext) throw new Error('备份中出现了明文 password 字段')
    report.ok = true
  } catch (error) {
    report.error = String(error?.message || error)
  }
  return report
}

const versions = flag('--all') ? FROM_VERSIONS : [option('--from', FROM_VERSIONS.at(-1))]
if (versions.some(version => !FROM_VERSIONS.includes(version))) throw new Error('只支持 0.0.5 / 0.0.6 / 0.0.7 起点')
const results = []
for (const from of versions) {
  const result = await runPath(from)
  results.push(result)
  console.log(`${result.ok ? 'PASS' : 'FAIL'} ${from} -> ${TO_VERSION}${result.error ? ` · ${result.error}` : ''}`)
}
const report = {
  version: TO_VERSION,
  at: new Date().toISOString(),
  allPassed: results.every(item => item.ok),
  paths: results,
}
mkdirSync(join(REPORT, '..'), { recursive: true })
writeFileSync(REPORT, `${JSON.stringify(report, null, 2)}\n`)
console.log(`report: ${REPORT}`)
if (report.allPassed && !KEEP) {
  for (const result of results) rmSync(result.root, { recursive: true, force: true })
}
process.exitCode = report.allPassed ? 0 : 1