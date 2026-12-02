import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const BIN = join(ROOT, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js')
const home = await mkdtemp(join(tmpdir(), 'dsh-probe-'))
const child = spawn(process.execPath, [
  BIN, '--profile', 'probe', '--from-default-profile', 'web', '--no-open', '--port', '0',
], {
  cwd: ROOT,
  env: { ...process.env, DSH_HOME: home, DSH_TELEMETRY_DISABLED: '1' },
  stdio: ['ignore', 'pipe', 'pipe'],
  windowsHide: true,
})

let buffer = ''
let started = false
const urlPromise = new Promise((resolveUrl, rejectUrl) => {
  const timer = setTimeout(() => rejectUrl(new Error('dsh did not print a URL in 120s')), 120_000)
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', (chunk) => {
    if (started) return
    buffer += chunk
    const match = buffer.match(/https?:\/\/127\.0\.0\.1:\d+\/[^\s]*token=[^\s]+/)
    if (match) {
      started = true
      clearTimeout(timer)
      resolveUrl(match[0])
    }
  })
  child.stderr.setEncoding('utf8')
  child.stderr.on('data', (chunk) => process.stderr.write(`[dsh] ${chunk}`))
  child.on('exit', (code) => {
    if (!started) {
      clearTimeout(timer)
      rejectUrl(new Error(`dsh exited ${code}`))
    }
  })
})

let cookie
let url
async function rpc(endpoint, args) {
  const origin = new URL(url).origin
  const response = await fetch(`${origin}/api/${endpoint}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({
      type: 'client-request',
      rpcId: randomUUID(),
      method: endpoint,
      payload: { args },
    }),
  })
  const body = await response.json()
  const result = body?.result
  if (!result || result.ok !== true) {
    throw new Error(`${endpoint} failed: ${JSON.stringify(result ?? body)}`)
  }
  return result.value
}

try {
  url = await urlPromise
  const minted = await fetch(url, { redirect: 'manual' })
  const setCookies = minted.headers.getSetCookie()
  console.log('mint status', minted.status, 'cookies', setCookies.length)
  cookie = setCookies.map((value) => value.split(';', 1)[0]).join('; ')

  const describe = await rpc('settings/describe', {})
  const ns = describe.namespaces.find((entry) => entry.ns === 'llm-pi-ai')
  console.log('namespaces', describe.namespaces.map((entry) => entry.ns).join(','))
  console.log('llm-pi-ai revision', ns?.revision, 'writable', describe.writable)

  const route = 'probe-test'
  const profile = {
    displayName: 'Probe Provider',
    apiKeyEnv: 'PROBE_TEST_API_KEY',
    api: 'openai-completions',
    baseURL: 'https://example.com/v1',
    models: [{ id: 'probe-model', name: 'Probe Model' }],
  }
  const written = await rpc('settings/mutate', {
    ns: 'llm-pi-ai',
    ops: [{ op: 'set', path: ['providers', route], value: profile }],
    expectedRevision: ns.revision,
  })
  console.log('written provider', JSON.stringify(written.user?.providers?.[route]))
  console.log('new revision', written.revision)

  const stored = await rpc('credentials/set', { ref: 'PROBE_TEST_API_KEY', value: 'sk-probe-123' })
  console.log('credential set result', stored === undefined ? 'undefined' : JSON.stringify(stored))
  const described = await rpc('credentials/describe', { refs: ['PROBE_TEST_API_KEY'] })
  console.log('credential described', JSON.stringify(described))

  await rpc('settings/mutate', {
    ns: 'llm-pi-ai',
    ops: [{ op: 'unset', path: ['providers', route] }],
    expectedRevision: written.revision,
  })
  await rpc('credentials/unset', { ref: 'PROBE_TEST_API_KEY' })
  const cleaned = await rpc('settings/describe', {})
  const cleanNs = cleaned.namespaces.find((entry) => entry.ns === 'llm-pi-ai')
  console.log('cleaned provider keys', Object.keys(cleanNs.user?.providers ?? {}).join(',') || '(none)')
  console.log('PASS')
} finally {
  child.kill()
  await new Promise((resolveExit) => child.once('exit', resolveExit))
  await rm(home, { recursive: true, force: true })
}