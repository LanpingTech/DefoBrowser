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
  const payload = body !== undefined && requestId ? { ...body, requestId } : body
  try {
    response = await fetch(`${endpoint.url}${path}`, {
      method: payload === undefined ? 'GET' : 'POST',
      headers: {
        ...(payload === undefined ? {} : { 'content-type': 'application/json' }),
        authorization: `Bearer ${endpoint.token}`,
      },
      ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
      signal: AbortSignal.timeout(requestTimeoutMs),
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
  requestId = option('request-id', '') || ''
  return { space, newTab }
}

let requestId = ''
let requestTimeoutMs = Math.max(1000, Number(process.env.DEFO_REQUEST_TIMEOUT_MS) || 120_000)

function extendRequestTimeout(value) {
  const timeout = Number(value)
  if (Number.isFinite(timeout) && timeout >= 0) {
    requestTimeoutMs = Math.max(requestTimeoutMs, timeout + 5000)
  }
}

function pointerArgs() {
  const selector = option('selector')
  const text = option('text')
  const x = option('x')
  const y = option('y')
  const button = option('button')
  const modifiers = option('modifiers')
  return {
    ...(selector !== undefined ? { selector } : {}),
    ...(text !== undefined ? { text } : {}),
    ...(x !== undefined ? { x: Number(x) } : {}),
    ...(y !== undefined ? { y: Number(y) } : {}),
    ...(button !== undefined ? { button } : {}),
    ...(modifiers !== undefined ? { modifiers: parseJson(modifiers, '--modifiers') } : {}),
  }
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
  defo-agent back|forward|reload|stop [--space name]
  defo-agent hover [--selector css] [--text text] [--x n] [--y n] [--space name]
  defo-agent dblclick [--selector css] [--text text] [--x n] [--y n] [--space name]
  defo-agent drag --from <json> --to <json> [--steps n] [--space name]
  defo-agent select --selector css (--value v | --label l | --index n | --values json) [--space name]
  defo-agent wait [--selector css] [--text text] [--state visible|attached|hidden|detached] [--url text] [--function expr] [--ms n] [--timeout ms] [--space name]
  defo-agent assert [--selector css] [--state exists|visible|hidden|detached] [--text text] [--value v] [--url text] [--function expr] [--mode equals|contains] [--timeout ms] [--space name]
  defo-agent screenshot [--full-page] [--save path] [--inline] [--space name]
  defo-agent pdf [--save path] [--landscape] [--space name]
  defo-agent console [--level level] [--limit n] [--clear] [--space name]
  defo-agent network [--url-contains text] [--failed] [--limit n] [--clear] [--space name]
  defo-agent dialog [inspect|accept|dismiss] [--prompt text] [--space name]
  defo-agent upload --file path [--selector css] [--space name]
  defo-agent download <url> [--save path] [--space name]
  defo-agent memory [get|add|clear] [text] [--site host] [--space name]
  defo-agent workflow list|get|save|run|delete|reset [name] [--steps json] [--params json] [--space name]
  defo-agent toolkit list|get|run|save|enable|disable|delete [name] [--id id] [--site host] [--steps json] [--params json] [--space name]
  defo-agent checkpoint [get|clear] [--space name]
  defo-agent ai-query <question> [--space name]
  defo-agent ai-assert <statement> [--timeout ms] [--space name]
  defo-agent tabs [--space name]
  defo-agent close [--space name]
  defo-agent tasks
  defo-agent install-skill [--dir path]
  defo-agent call <tool> <json> [--space name]
  defo-agent batch <json-array> [--space name]

Endpoint: --endpoint FILE or DEFO_AGENT_ENDPOINT.
Global: --request-timeout ms (or DEFO_REQUEST_TIMEOUT_MS; default 120000).
Each --space maps to an isolated Defo agent task; the human's own tab is untouched.
Write/submit calls may pass --request-id <id>; repeating the same ID in the same space returns the
original receipt instead of running the action again.
`)
    return
  }

  const requestTimeout = option('request-timeout')
  if (requestTimeout !== undefined) {
    const value = Number(requestTimeout)
    if (!Number.isFinite(value) || value < 1000) fail('--request-timeout must be at least 1000 ms')
    requestTimeoutMs = value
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
  if (['back', 'forward', 'reload', 'stop'].includes(command)) {
    print(await request(loadEndpoint(), '/call', { space, tool: `browser_${command}`, args: {} }))
    return
  }
  if (command === 'hover' || command === 'dblclick') {
    print(await request(loadEndpoint(), '/call', {
      space,
      tool: command === 'hover' ? 'browser_hover' : 'browser_double_click',
      args: pointerArgs(),
    }))
    return
  }
  if (command === 'drag') {
    const from = parseJson(option('from') ?? 'null', '--from')
    const to = parseJson(option('to') ?? 'null', '--to')
    if (!from || typeof from !== 'object' || !to || typeof to !== 'object') fail('drag requires --from and --to JSON objects')
    const steps = option('steps')
    print(await request(loadEndpoint(), '/call', {
      space,
      tool: 'browser_drag',
      args: { from, to, ...(steps !== undefined ? { steps: Number(steps) } : {}) },
    }))
    return
  }
  if (command === 'select') {
    const selector = option('selector')
    if (!selector) fail('select requires --selector')
    const value = option('value')
    const label = option('label')
    const index = option('index')
    const values = option('values')
    print(await request(loadEndpoint(), '/call', {
      space,
      tool: 'browser_select_option',
      args: {
        selector,
        ...(value !== undefined ? { value } : {}),
        ...(label !== undefined ? { label } : {}),
        ...(index !== undefined ? { index: Number(index) } : {}),
        ...(values !== undefined ? { values: parseJson(values, '--values') } : {}),
      },
    }))
    return
  }
  if (command === 'wait') {
    const selector = option('selector')
    const text = option('text')
    const state = option('state')
    const url = option('url')
    const fn = option('function')
    const ms = option('ms')
    const timeout = option('timeout')
    extendRequestTimeout(timeout)
    const kind = url !== undefined ? 'url' : fn !== undefined ? 'function' : ms !== undefined ? 'delay' : ''
    print(await request(loadEndpoint(), '/call', {
      space,
      tool: 'browser_wait_for',
      args: {
        ...(kind ? { kind } : {}),
        ...(selector !== undefined ? { selector } : {}),
        ...(text !== undefined ? { text } : {}),
        ...(state !== undefined ? { state } : {}),
        ...(url !== undefined ? { urlContains: url } : {}),
        ...(fn !== undefined ? { expression: fn } : {}),
        ...(ms !== undefined ? { ms: Number(ms) } : {}),
        ...(timeout !== undefined ? { timeoutMs: Number(timeout) } : {}),
      },
    }))
    return
  }
  if (command === 'assert') {
    const selector = option('selector')
    const state = option('state')
    const text = option('text')
    const value = option('value')
    const url = option('url')
    const fn = option('function')
    const mode = option('mode')
    const timeout = option('timeout')
    extendRequestTimeout(timeout)
    print(await request(loadEndpoint(), '/call', {
      space,
      tool: 'browser_assert',
      args: {
        ...(selector !== undefined ? { selector } : {}),
        ...(state !== undefined ? { state } : {}),
        ...(text !== undefined ? { text } : {}),
        ...(value !== undefined ? { value } : {}),
        ...(url !== undefined ? { urlContains: url } : {}),
        ...(fn !== undefined ? { expression: fn } : {}),
        ...(mode !== undefined ? { mode } : {}),
        ...(timeout !== undefined ? { timeoutMs: Number(timeout) } : {}),
      },
    }))
    return
  }
  if (command === 'screenshot') {
    const save = option('save')
    print(await request(loadEndpoint(), '/call', {
      space,
      tool: 'browser_screenshot',
      args: {
        ...(flag('full-page') ? { fullPage: true } : {}),
        ...(save !== undefined ? { savePath: save } : {}),
        ...(flag('inline') ? { inline: true } : {}),
      },
    }))
    return
  }
  if (command === 'pdf') {
    const save = option('save')
    print(await request(loadEndpoint(), '/call', {
      space,
      tool: 'browser_pdf',
      args: {
        ...(save !== undefined ? { savePath: save } : {}),
        ...(flag('landscape') ? { landscape: true } : {}),
      },
    }))
    return
  }
  if (command === 'console') {
    const level = option('level')
    const limit = option('limit')
    print(await request(loadEndpoint(), '/call', {
      space,
      tool: 'browser_console',
      args: {
        ...(level !== undefined ? { level } : {}),
        ...(limit !== undefined ? { limit: Number(limit) } : {}),
        ...(flag('clear') ? { clear: true } : {}),
      },
    }))
    return
  }
  if (command === 'network') {
    const urlContains = option('url-contains')
    const limit = option('limit')
    print(await request(loadEndpoint(), '/call', {
      space,
      tool: 'browser_network',
      args: {
        ...(urlContains !== undefined ? { urlContains } : {}),
        ...(limit !== undefined ? { limit: Number(limit) } : {}),
        ...(flag('failed') ? { failedOnly: true } : {}),
        ...(flag('clear') ? { clear: true } : {}),
      },
    }))
    return
  }
  if (command === 'dialog') {
    const action = positional(0) ?? 'inspect'
    if (!['inspect', 'accept', 'dismiss'].includes(action)) fail('dialog action must be inspect, accept or dismiss')
    const prompt = option('prompt')
    print(await request(loadEndpoint(), '/call', {
      space,
      tool: 'browser_dialog',
      args: { action, ...(prompt !== undefined ? { promptText: prompt } : {}) },
    }))
    return
  }
  if (command === 'upload') {
    const file = option('file')
    if (!file) fail('upload requires --file')
    const selector = option('selector')
    print(await request(loadEndpoint(), '/call', {
      space,
      tool: 'browser_upload_file',
      args: { filePath: file, ...(selector !== undefined ? { selector } : {}) },
    }))
    return
  }
  if (command === 'download') {
    const url = positional(0)
    if (!url) fail('download requires a URL')
    const save = option('save')
    print(await request(loadEndpoint(), '/call', {
      space,
      tool: 'browser_download',
      args: { url, ...(save !== undefined ? { savePath: save } : {}) },
    }))
    return
  }
  if (command === 'memory') {
    const action = ['get', 'add', 'clear'].includes(positional(0)) ? positional(0) : 'get'
    const text = action === 'get' || action === 'clear' ? '' : positional(action === 'add' ? 1 : 0) ?? ''
    const site = option('site')
    print(await request(loadEndpoint(), '/call', {
      space,
      tool: 'browser_memory',
      args: { action, ...(text ? { text } : {}), ...(site !== undefined ? { site } : {}) },
    }))
    return
  }
  if (command === 'ai-query') {
    const question = positional(0) ?? ''
    if (!question) fail('ai-query requires a question')
    print(await request(loadEndpoint(), '/call', {
      space,
      tool: 'browser_ai_query',
      args: { question },
    }))
    return
  }
  if (command === 'ai-assert') {
    const statement = positional(0) ?? ''
    if (!statement) fail('ai-assert requires a statement')
    const timeout = option('timeout')
    extendRequestTimeout(timeout)
    print(await request(loadEndpoint(), '/call', {
      space,
      tool: 'browser_ai_assert',
      args: { statement, ...(timeout !== undefined ? { timeoutMs: Number(timeout) } : {}) },
    }))
    return
  }
  if (command === 'workflow') {
    const action = positional(0) ?? 'list'
    if (!['list', 'get', 'save', 'run', 'delete', 'reset'].includes(action)) fail('workflow action must be list, get, save, run, delete or reset')
    const name = (action === 'list' || action === 'reset') ? '' : positional(1) ?? ''
    if (action !== 'list' && action !== 'reset' && action !== 'get' && !name) fail(`workflow ${action} requires a name`)
    const steps = option('steps')
    const params = option('params')
    print(await request(loadEndpoint(), '/call', {
      space,
      tool: 'browser_workflow',
      args: {
        action,
        ...(name ? { name } : {}),
        ...(steps !== undefined ? { steps: parseJson(steps, '--steps') } : {}),
        ...(params !== undefined ? { params: parseJson(params, '--params') } : {}),
      },
    }))
    return
  }
  if (command === 'toolkit') {
    const action = positional(0) ?? 'list'
    const actions = ['list', 'get', 'run', 'save', 'enable', 'disable', 'delete']
    if (!actions.includes(action)) fail(`toolkit action must be ${actions.join(', ')}`)
    const name = (action === 'list') ? '' : positional(1) ?? ''
    const id = option('id') ?? ''
    const site = option('site') ?? ''
    if (!['list'].includes(action) && !name && !id) fail(`toolkit ${action} requires a name or --id`)
    const steps = option('steps')
    const params = option('params')
    print(await request(loadEndpoint(), '/call', {
      space,
      tool: 'browser_toolkit',
      args: {
        action,
        ...(name ? { name } : {}),
        ...(id ? { id } : {}),
        ...(site ? { site } : {}),
        ...(steps !== undefined ? { steps: parseJson(steps, '--steps') } : {}),
        ...(params !== undefined ? { params: parseJson(params, '--params') } : {}),
      },
    }))
    return
  }
  if (command === 'checkpoint') {
    const action = ['get', 'clear'].includes(positional(0)) ? positional(0) : 'get'
    print(await request(loadEndpoint(), '/call', {
      space,
      tool: 'browser_checkpoint',
      args: { action },
    }))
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