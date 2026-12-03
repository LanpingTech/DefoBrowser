#!/usr/bin/env node
import { cpSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const argv = process.argv.slice(2)
const command = argv.shift()

function fail(message) {
  process.stderr.write(`defo-agent: ${message}\n`)
  process.exit(1)
}

function option(name, fallback) {
  const index = argv.indexOf(`--${name}`)
  if (index < 0) return fallback
  const value = argv[index + 1]
  if (value === undefined || value.startsWith('--')) fail(`missing value for --${name}`)
  argv.splice(index, 2)
  return value
}

function flag(name) {
  const index = argv.indexOf(`--${name}`)
  if (index < 0) return false
  argv.splice(index, 1)
  return true
}

function positional(index) {
  return argv[index]
}

function parseJson(text, label) {
  try { return JSON.parse(text) } catch { fail(`${label} must be valid JSON`) }
}

function endpointCandidates() {
  const candidates = []
  const explicit = option('endpoint', process.env.DEFO_AGENT_ENDPOINT)
  if (explicit) candidates.push(explicit)
  if (process.env.APPDATA) {
    candidates.push(join(process.env.APPDATA, 'dsh-workbench', 'agent-endpoint.json'))
    candidates.push(join(process.env.APPDATA, 'Defo Browser', 'agent-endpoint.json'))
  }
  if (process.env.LOCALAPPDATA) {
    candidates.push(join(process.env.LOCALAPPDATA, 'Defo', 'agent-endpoint.json'))
  }
  return [...new Set(candidates)]
}

function loadEndpoint() {
  for (const file of endpointCandidates()) {
    if (!existsSync(file)) continue
    let value
    try { value = JSON.parse(readFileSync(file, 'utf8')) } catch { continue }
    if (typeof value?.url === 'string' && typeof value?.token === 'string') return { file, ...value }
  }
  fail('Defo is not running or the agent endpoint file is missing (looked for agent-endpoint.json)')
}

async function request(endpoint, path, body) {
  let response
  try {
    response = await fetch(`${endpoint.url}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        authorization: `Bearer ${endpoint.token}`,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(120_000),
    })
  } catch (error) {
    fail(`cannot reach Defo at ${endpoint.url}: ${String(error?.message || error)}`)
  }
  const text = await response.text()
  let value
  try { value = JSON.parse(text) } catch { fail(`Defo returned non-JSON: HTTP ${response.status}`) }
  if (!response.ok || value?.ok === false) fail(value?.error ?? `HTTP ${response.status}`)
  return value?.value ?? value
}

function commonArgs() {
  const space = option('space', 'default')
  const newTab = flag('new-tab')
  return { space, newTab }
}

function print(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`)
}

async function main() {
  if (!command || command === 'help' || command === '--help') {
    process.stdout.write(`defo-agent — external browser entry for Defo

Usage:
  defo-agent open <url> [--space name] [--new-tab]
  defo-agent snapshot [--query text] [--limit n] [--diff] [--space name]
  defo-agent click-ref <snapshotId> <ref> [--space name]
  defo-agent click [--selector css] [--text text] [--x n] [--y n] [--space name]
  defo-agent fill <json-array> [--submit] [--space name]
  defo-agent content [--format markdown] [--selector css] [--space name]
  defo-agent execute <script> [--space name]
  defo-agent tabs [--space name]
  defo-agent close [--space name]
  defo-agent tasks
  defo-agent install-skill [--dir path]
  defo-agent call <tool> <json> [--space name]
  defo-agent batch <json-array> [--space name]

Endpoint: --endpoint FILE or DEFO_AGENT_ENDPOINT.
Each --space maps to an isolated Defo agent task; the human's own tab is untouched.
`)
    return
  }

  if (command === 'install-skill') {
    const target = option('dir', join(homedir(), '.agents', 'skills', 'defo-browser'))
    const source = dirname(dirname(fileURLToPath(import.meta.url)))
    mkdirSync(dirname(target), { recursive: true })
    cpSync(source, target, { recursive: true, force: true })
    print({ installed: target })
    return
  }

  if (command === 'tasks') {
    print(await request(loadEndpoint(), '/spaces'))
    return
  }

  const { space, newTab } = commonArgs()
  if (command === 'open') {
    const url = positional(0)
    if (!url) fail('open requires a URL')
    print(await request(loadEndpoint(), '/call', { space, tool: 'browser_open', args: { url, newTab } }))
    return
  }
  if (command === 'snapshot') {
    const query = option('query')
    const limit = option('limit')
    const diff = flag('diff')
    print(await request(loadEndpoint(), '/call', {
      space,
      tool: 'browser_snapshot',
      args: {
        ...(query !== undefined ? { query } : {}),
        ...(limit !== undefined ? { limit: Number(limit) } : {}),
        ...(diff ? { diff: true } : {}),
      },
    }))
    return
  }
  if (command === 'click-ref') {
    const snapshotId = positional(0)
    const ref = positional(1)
    if (!snapshotId || ref === undefined) fail('click-ref requires <snapshotId> <ref>')
    print(await request(loadEndpoint(), '/call', {
      space,
      tool: 'browser_click_ref',
      args: { snapshotId, ref },
    }))
    return
  }
  if (command === 'click') {
    const selector = option('selector')
    const text = option('text')
    const x = option('x')
    const y = option('y')
    print(await request(loadEndpoint(), '/call', {
      space,
      tool: 'browser_click',
      args: {
        ...(selector !== undefined ? { selector } : {}),
        ...(text !== undefined ? { text } : {}),
        ...(x !== undefined ? { x: Number(x) } : {}),
        ...(y !== undefined ? { y: Number(y) } : {}),
      },
    }))
    return
  }
  if (command === 'fill') {
    const fields = parseJson(positional(0) ?? 'null', 'fields')
    if (!Array.isArray(fields)) fail('fill requires a JSON array of fields')
    print(await request(loadEndpoint(), '/call', {
      space,
      tool: 'browser_fill',
      args: { fields, submit: flag('submit') },
    }))
    return
  }
  if (command === 'content') {
    const selector = option('selector')
    print(await request(loadEndpoint(), '/call', {
      space,
      tool: 'browser_content',
      args: {
        format: option('format', 'markdown'),
        ...(selector !== undefined ? { selector } : {}),
      },
    }))
    return
  }
  if (command === 'execute') {
    const script = positional(0)
    if (!script) fail('execute requires a script')
    print(await request(loadEndpoint(), '/call', {
      space,
      tool: 'browser_execute',
      args: { script },
    }))
    return
  }
  if (command === 'tabs') {
    print(await request(loadEndpoint(), '/call', { space, tool: 'browser_list_tabs', args: {} }))
    return
  }
  if (command === 'close') {
    print(await request(loadEndpoint(), '/call', { space, tool: 'browser_close_space', args: {} }))
    return
  }
  if (command === 'call') {
    const tool = positional(0)
    if (!tool) fail('call requires a tool name')
    const args = parseJson(positional(1) ?? '{}', 'args')
    print(await request(loadEndpoint(), '/call', { space, tool, args }))
    return
  }
  if (command === 'batch') {
    const steps = parseJson(positional(0) ?? 'null', 'steps')
    if (!Array.isArray(steps)) fail('batch requires a JSON array of { tool, args } steps')
    print(await request(loadEndpoint(), '/call', {
      space,
      tool: 'browser_batch',
      args: { steps, stopOnError: !flag('continue-on-error') },
    }))
    return
  }
  fail(`unknown command: ${command}`)
}

await main()