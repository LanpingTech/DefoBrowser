#!/usr/bin/env node
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { createReadStream, existsSync, readFileSync, statSync, unlinkSync, writeFileSync, mkdirSync } from 'node:fs'
import { spawn, spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join, basename } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = join(HERE, '..')
const workDir = process.env.DEFO_E2E_WORK_DIR || join(REPO, 'logs')

function arg(name, fallback) {
  const index = process.argv.indexOf(name)
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback
}

const appPath = arg('--app', join(REPO, 'node_modules', 'electron', 'dist', 'electron.exe'))
const installer = arg('--installer', '')
if (!installer) {
  console.error('usage: node scripts/e2e-update.mjs --installer <setup exe> [--app electron.exe] [--version 0.0.5]')
  process.exit(2)
}
if (!existsSync(appPath)) throw new Error(`app not found: ${appPath}`)
if (!existsSync(installer)) throw new Error(`installer not found: ${installer}`)
const isDevApp = /electron(\.exe)?$/i.test(basename(appPath))
if (!isDevApp) console.warn('warning: packaged builds only accept official HTTPS update URLs; use the dev electron.exe for this local HTTP test')

const version = arg('--version', '0.0.5')
const hash = createHash('sha256').update(readFileSync(installer)).digest('hex')
const size = statSync(installer).size
const target = join(tmpdir(), `Defo-Setup-${version}.exe`)
if (existsSync(target)) unlinkSync(target)

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1')
  if (url.pathname === '/latest.json') {
    const port = server.address().port
    const manifest = {
      version,
      url: `http://127.0.0.1:${port}/installer`,
      sha256: hash,
      notes: `更新链路测试 ${version}`,
    }
    res.setHeader('Content-Type', 'application/json')
    return res.end(JSON.stringify(manifest))
  }
  if (url.pathname === '/installer') {
    res.setHeader('Content-Type', 'application/octet-stream')
    res.setHeader('Content-Length', String(size))
    return createReadStream(installer).pipe(res)
  }
  res.statusCode = 404
  res.end('not found')
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const port = server.address().port
const manifestUrl = `http://127.0.0.1:${port}/latest.json`
console.log(`manifest ${manifestUrl}`)
console.log(`installer ${basename(installer)} ${size} bytes sha256=${hash}`)

const child = spawn(appPath, isDevApp ? ['.'] : [], {
  cwd: isDevApp ? REPO : undefined,
  env: {
    ...process.env,
    DEFO_UPDATE_URL: manifestUrl,
    WORKBENCH_DEBUG_CDP: '1',
    DEFO_AGENT_ENDPOINT: join(workDir, 'e2e-update-agent-endpoint.json'),
  },
  stdio: 'ignore',
  detached: false,
})
console.log(`app pid=${child.pid}`)
let appExited = false
child.once('exit', (code) => {
  appExited = true
  console.log(`app exited code=${code}`)
})

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function waitFor(check, label, timeoutMs = 40_000, intervalMs = 500) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const value = await check()
    if (value) return value
    await sleep(intervalMs)
  }
  throw new Error(`timeout waiting for ${label}`)
}

async function railTarget() {
  try {
    const list = await fetch('http://127.0.0.1:9333/json/list').then(res => res.json())
    return list.find(item => typeof item.url === 'string' && item.url.includes('rail.html'))
  } catch {
    return undefined
  }
}

const targetInfo = await waitFor(railTarget, 'rail CDP target')
const socket = new WebSocket(targetInfo.webSocketDebuggerUrl)
await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve, { once: true })
  socket.addEventListener('error', reject, { once: true })
})
let nextId = 0
const pending = new Map()
socket.addEventListener('message', (event) => {
  const message = JSON.parse(String(event.data))
  if (message.id === undefined) return
  const entry = pending.get(message.id)
  if (!entry) return
  pending.delete(message.id)
  if (message.error) entry.reject(new Error(JSON.stringify(message.error)))
  else entry.resolve(message.result)
})
function send(method, params = {}) {
  const id = ++nextId
  socket.send(JSON.stringify({ id, method, params }))
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }))
}
await send('Runtime.enable')

async function evaluate(expression, timeoutMs = 15_000) {
  const result = await Promise.race([
    send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }),
    sleep(timeoutMs).then(() => { throw new Error(`evaluate timeout: ${expression}`) }),
  ])
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || 'evaluate failed')
  return result.result?.value
}

async function confirmTarget() {
  try {
    const list = await fetch('http://127.0.0.1:9333/json/list').then(res => res.json())
    return list.find(item => typeof item.url === 'string' && item.url.includes('confirm.html'))
  } catch {
    return undefined
  }
}

async function connectCdp(targetInfo) {
  const ws = new WebSocket(targetInfo.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true })
    ws.addEventListener('error', reject, { once: true })
  })
  let id = 0
  const pending = new Map()
  ws.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data))
    if (message.id === undefined) return
    const entry = pending.get(message.id)
    if (!entry) return
    pending.delete(message.id)
    if (message.error) entry.reject(new Error(JSON.stringify(message.error)))
    else entry.resolve(message.result)
  })
  const call = (method, params = {}) => {
    const callId = ++id
    ws.send(JSON.stringify({ id: callId, method, params }))
    return new Promise((resolve, reject) => pending.set(callId, { resolve, reject }))
  }
  await call('Runtime.enable')
  return {
    evaluate: async (expression, timeoutMs = 15_000) => {
      const result = await Promise.race([
        call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }),
        sleep(timeoutMs).then(() => { throw new Error(`evaluate timeout: ${expression}`) }),
      ])
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || 'evaluate failed')
      return result.result?.value
    },
    close: () => ws.close(),
  }
}

let checked
{
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    try {
      checked = await evaluate('window.workbench.checkUpdate()')
      break
    } catch (error) {
      if (!String(error?.message || error).includes('No handler registered')) throw error
      await sleep(500)
    }
  }
}
if (!checked) throw new Error('checkUpdate handler never became available')
console.log('checkUpdate', JSON.stringify(checked))
if (!checked?.ok) throw new Error(`checkUpdate failed: ${checked?.error}`)
if (checked.hasUpdate !== true) throw new Error('expected hasUpdate=true')
if (String(checked.latest) !== version) throw new Error(`expected latest ${version}, got ${checked.latest}`)
if (String(checked.sha256).toLowerCase() !== hash) throw new Error('manifest sha256 mismatch')

console.log('starting installUpdate')
evaluate(`window.workbench.installUpdate(${JSON.stringify({ url: checked.url, version: checked.latest, sha256: checked.sha256, nonce: checked.nonce })})`, 120_000)
  .then(result => console.log('installUpdate', JSON.stringify(result)))
  .catch(error => console.log(`installUpdate promise ended: ${String(error?.message || error)}`))

const confirmInfo = await waitFor(confirmTarget, 'confirm CDP target', 30_000)
const confirmCdp = await connectCdp(confirmInfo)
await waitFor(async () => {
  try {
    return (await confirmCdp.evaluate("!document.getElementById('backdrop').hidden", 5000)) === true
  } catch {
    return false
  }
}, 'update install confirmation', 240_000)
console.log('accepting update install confirmation')
await confirmCdp.evaluate("document.getElementById('ok').click()")
confirmCdp.close()

await waitFor(() => appExited, 'app exit', 180_000)
socket.close()

await waitFor(() => existsSync(target), 'downloaded installer', 30_000)
const downloaded = createHash('sha256').update(readFileSync(target)).digest('hex')
const downloadedSize = statSync(target).size
console.log(`downloaded ${target} ${downloadedSize} bytes sha256=${downloaded}`)
if (downloaded !== hash) throw new Error('downloaded file sha256 mismatch')
if (downloadedSize !== size) throw new Error('downloaded file size mismatch')

const findInstaller = () => {
  const psTarget = target.replace(/'/g, "''")
  const script = [
    `$target = '${psTarget}'`,
    '$self = $PID',
    'Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($target) -and $_.ProcessId -ne $self } | Select-Object -First 5 ProcessId,Name,CommandLine | ConvertTo-Json -Compress',
  ].join('; ')
  const result = spawnSync('powershell.exe', ['-NoProfile', '-Command', script], { encoding: 'utf8', windowsHide: true })
  if (result.status !== 0 || !result.stdout.trim()) return []
  try {
    const parsed = JSON.parse(result.stdout)
    return Array.isArray(parsed) ? parsed : [parsed]
  } catch {
    return []
  }
}
const spawned = await waitFor(() => {
  const found = findInstaller()
  return found.length > 0 ? found : undefined
}, 'spawned installer process', 20_000)
console.log('installer process', JSON.stringify(spawned))

const killed = []
for (const item of spawned) {
  const result = spawnSync('powershell.exe', ['-NoProfile', '-Command', `Stop-Process -Id ${Number(item.ProcessId)} -Force`], { encoding: 'utf8', windowsHide: true })
  if (result.status === 0) killed.push(item.ProcessId)
}
const tempProcesses = spawnSync('powershell.exe', ['-NoProfile', '-Command', [
  `$name = ${JSON.stringify(`Defo-Setup-${version}*`)}`,
  `Get-Process | Where-Object { $_.ProcessName -like $name } | Select-Object -ExpandProperty Id`,
].join('; ')], { encoding: 'utf8', windowsHide: true })
for (const line of String(tempProcesses.stdout || '').split(/\r?\n/)) {
  const pid = Number(line.trim())
  if (!Number.isInteger(pid) || pid <= 0 || killed.includes(pid)) continue
  const result = spawnSync('powershell.exe', ['-NoProfile', '-Command', `Stop-Process -Id ${pid} -Force`], { encoding: 'utf8', windowsHide: true })
  if (result.status === 0) killed.push(pid)
}
console.log(`stopped installer pids=${killed.join(',') || 'none'}`)

const evidence = {
  at: new Date().toISOString(),
  version,
  manifestUrl,
  installer: { path: installer, size, sha256: hash },
  checkUpdate: checked,
  downloaded: { path: target, size: downloadedSize, sha256: downloaded },
  installerProcess: spawned,
  stopped: killed,
  appExited,
}
mkdirSync(workDir, { recursive: true })
writeFileSync(join(workDir, 'update-e2e.json'), `${JSON.stringify(evidence, null, 2)}\n`)
server.close()
console.log('update e2e passed')
process.exit(0)