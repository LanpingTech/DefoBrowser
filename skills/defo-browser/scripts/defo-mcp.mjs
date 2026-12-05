#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { isPathInside } from './artifact-path.mjs'

const SERVER_INFO = { name: 'defo-browser', version: '0.0.4' }
const PROTOCOL_VERSION = '2024-11-05'
const REQUEST_TIMEOUT_MS = Math.max(1000, Number(process.env.DEFO_REQUEST_TIMEOUT_MS) || 120_000)
const DEFAULT_ARTIFACT_ROOT = process.env.DEFO_ARTIFACTS_DIR
  || join(process.env.USERPROFILE || homedir(), 'Downloads', 'Defo Browser')
let activeArtifactRoot = DEFAULT_ARTIFACT_ROOT
const endpointArgIndex = process.argv.indexOf('--endpoint')
const explicitEndpoint = endpointArgIndex >= 0 ? process.argv[endpointArgIndex + 1] : process.env.DEFO_AGENT_ENDPOINT

function endpointCandidates() {
  const candidates = []
  if (explicitEndpoint) candidates.push(explicitEndpoint)
  if (process.env.APPDATA) {
    candidates.push(join(process.env.APPDATA, 'dsh-workbench', 'agent-endpoint.json'))
    candidates.push(join(process.env.APPDATA, 'Defo Browser', 'agent-endpoint.json'))
  }
  if (process.env.LOCALAPPDATA) candidates.push(join(process.env.LOCALAPPDATA, 'Defo', 'agent-endpoint.json'))
  return [...new Set(candidates)]
}

function loadEndpoint() {
  for (const file of endpointCandidates()) {
    if (!existsSync(file)) continue
    try {
      const value = JSON.parse(readFileSync(file, 'utf8'))
      if (typeof value?.url === 'string' && typeof value?.token === 'string') return value
    } catch {}
  }
  throw new Error('Defo is not running or agent-endpoint.json is missing')
}

async function request(endpoint, path, body, timeoutMs = REQUEST_TIMEOUT_MS) {
  const response = await fetch(`${endpoint.url}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      authorization: `Bearer ${endpoint.token}`,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(timeoutMs),
  })
  const text = await response.text()
  let value
  try { value = JSON.parse(text) } catch { throw new Error(`Defo returned non-JSON (HTTP ${response.status})`) }
  if (!response.ok || value?.ok === false) throw new Error(value?.error ?? `HTTP ${response.status}`)
  return value?.value ?? value
}

const TOOLS = [
  {
    name: 'defo_open',
    description: 'Open an HTTP(S) URL in an isolated Defo space and return its interactive snapshot.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'HTTP(S) URL to open' },
        space: { type: 'string', description: 'Isolated task space name; default mcp' },
        newTab: { type: 'boolean', description: 'Open in a new tab' },
      },
      required: ['url'],
    },
  },
  {
    name: 'defo_snapshot',
    description: 'Read the interactive elements and snapshotId of a Defo space.',
    inputSchema: {
      type: 'object',
      properties: {
        space: { type: 'string' },
        query: { type: 'string' },
        limit: { type: 'number' },
        diff: { type: 'boolean', description: 'Return only added/moved elements and diff counts' },
      },
    },
  },
  {
    name: 'defo_click_ref',
    description: 'Click an element by snapshotId and ref from defo_snapshot.',
    inputSchema: {
      type: 'object',
      properties: {
        space: { type: 'string' },
        snapshotId: { type: 'string' },
        ref: { type: 'number' },
      },
      required: ['snapshotId', 'ref'],
    },
  },
  {
    name: 'defo_click',
    description: 'Click by CSS selector, visible text, or viewport coordinates.',
    inputSchema: {
      type: 'object',
      properties: {
        space: { type: 'string' },
        selector: { type: 'string' },
        text: { type: 'string' },
        x: { type: 'number' },
        y: { type: 'number' },
      },
    },
  },
  {
    name: 'defo_fill',
    description: 'Fill form fields in one call.',
    inputSchema: {
      type: 'object',
      properties: {
        space: { type: 'string' },
        fields: { type: 'array', items: { type: 'object' } },
        submit: { type: 'boolean' },
      },
      required: ['fields'],
    },
  },
  {
    name: 'defo_content',
    description: 'Extract page content as markdown, text, HTML, or JSON.',
    inputSchema: {
      type: 'object',
      properties: {
        space: { type: 'string' },
        format: { type: 'string', enum: ['markdown', 'txt', 'html', 'json'] },
        selector: { type: 'string' },
        maxChars: { type: 'number' },
      },
    },
  },
  {
    name: 'defo_tabs',
    description: 'List tabs in a Defo space.',
    inputSchema: { type: 'object', properties: { space: { type: 'string' } } },
  },
  {
    name: 'defo_tasks',
    description: 'List all Defo browser tasks and external spaces.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'defo_close',
    description: 'Release a Defo space and its tabs.',
    inputSchema: { type: 'object', properties: { space: { type: 'string' } } },
  },
  {
    name: 'defo_screenshot',
    description: 'Capture a PNG screenshot of the active page and return it as an image. Saves to the Defo artifacts directory unless savePath is given.',
    inputSchema: {
      type: 'object',
      properties: {
        space: { type: 'string' },
        fullPage: { type: 'boolean' },
        savePath: { type: 'string', description: 'Absolute path inside the allowed write roots' },
      },
    },
  },
  {
    name: 'defo_console',
    description: 'Read console messages and uncaught exceptions captured for the active tab.',
    inputSchema: {
      type: 'object',
      properties: {
        space: { type: 'string' },
        level: { type: 'string' },
        limit: { type: 'number' },
        clear: { type: 'boolean' },
      },
    },
  },
  {
    name: 'defo_network',
    description: 'Read network requests captured for the active tab.',
    inputSchema: {
      type: 'object',
      properties: {
        space: { type: 'string' },
        urlContains: { type: 'string' },
        failedOnly: { type: 'boolean' },
        limit: { type: 'number' },
        clear: { type: 'boolean' },
      },
    },
  },
  {
    name: 'defo_pointer',
    description: 'Hover, double-click or drag elements by selector/text/coordinates.',
    inputSchema: {
      type: 'object',
      properties: {
        space: { type: 'string' },
        action: { type: 'string', enum: ['hover', 'double_click', 'drag'] },
        selector: { type: 'string' },
        text: { type: 'string' },
        x: { type: 'number' },
        y: { type: 'number' },
        from: { type: 'object' },
        to: { type: 'object' },
        steps: { type: 'number' },
      },
      required: ['action'],
    },
  },
  {
    name: 'defo_select',
    description: 'Select an option in a native select element by value, label, index or values array.',
    inputSchema: {
      type: 'object',
      properties: {
        space: { type: 'string' },
        selector: { type: 'string' },
        value: { type: 'string' },
        label: { type: 'string' },
        index: { type: 'number' },
        values: { type: 'array', items: { type: 'string' } },
      },
      required: ['selector'],
    },
  },
  {
    name: 'defo_wait',
    description: 'Wait for an element/text/url/function or a fixed delay.',
    inputSchema: {
      type: 'object',
      properties: {
        space: { type: 'string' },
        selector: { type: 'string' },
        text: { type: 'string' },
        state: { type: 'string' },
        url: { type: 'string' },
        function: { type: 'string' },
        ms: { type: 'number' },
        timeoutMs: { type: 'number' },
      },
    },
  },
  {
    name: 'defo_files',
    description: 'Upload a local file to the page or download a URL using the browser session.',
    inputSchema: {
      type: 'object',
      properties: {
        space: { type: 'string' },
        action: { type: 'string', enum: ['upload', 'download', 'pdf'] },
        selector: { type: 'string' },
        filePath: { type: 'string' },
        url: { type: 'string' },
        savePath: { type: 'string' },
        landscape: { type: 'boolean' },
      },
      required: ['action'],
    },
  },
  {
    name: 'defo_dialog',
    description: 'Inspect or set the policy for the next JavaScript dialog.',
    inputSchema: {
      type: 'object',
      properties: {
        space: { type: 'string' },
        action: { type: 'string', enum: ['inspect', 'accept', 'dismiss'] },
        promptText: { type: 'string' },
      },
      required: ['action'],
    },
  },
  {
    name: 'defo_assert',
    description: 'Assert a selector state, text, value, URL or page expression and wait until it passes.',
    inputSchema: {
      type: 'object',
      properties: {
        space: { type: 'string' },
        selector: { type: 'string' },
        state: { type: 'string', enum: ['exists', 'visible', 'hidden', 'detached'] },
        text: { type: 'string' },
        value: { type: 'string' },
        url: { type: 'string' },
        expression: { type: 'string' },
        mode: { type: 'string', enum: ['contains', 'equals'] },
        timeoutMs: { type: 'number' },
      },
    },
  },
  {
    name: 'defo_memory',
    description: 'Read, add or clear per-site notes. Notes are also attached to snapshots of that site.',
    inputSchema: {
      type: 'object',
      properties: {
        space: { type: 'string' },
        action: { type: 'string', enum: ['get', 'add', 'clear'] },
        text: { type: 'string' },
        site: { type: 'string' },
      },
      required: ['action'],
    },
  },
  {
    name: 'defo_workflow',
    description: 'List, inspect, save, run, delete or reset reusable browser workflows. Save without steps uses actions recorded in this space since the last reset.',
    inputSchema: {
      type: 'object',
      properties: {
        space: { type: 'string' },
        action: { type: 'string', enum: ['list', 'get', 'save', 'run', 'delete', 'reset'] },
        name: { type: 'string' },
        steps: { type: 'array', items: { type: 'object' } },
        params: { type: 'object' },
      },
      required: ['action'],
    },
  },
  {
    name: 'defo_toolkit',
    description: 'List, inspect, run, save, enable, disable or delete site toolkits — reusable per-site step sequences learned from past runs. Running one checks that it is enabled and belongs to the current site. Listing defaults to the current site; pass site="*" for every site.',
    inputSchema: {
      type: 'object',
      properties: {
        space: { type: 'string' },
        action: { type: 'string', enum: ['list', 'get', 'run', 'save', 'enable', 'disable', 'delete'] },
        name: { type: 'string' },
        site: { type: 'string', description: 'Host name to scope to, or "*" for all sites.' },
        id: { type: 'string' },
        steps: { type: 'array', items: { type: 'object' } },
        params: { type: 'object' },
      },
      required: ['action'],
    },
  },
  {
    name: 'defo_ai_query',
    description: 'Answer a natural-language question about the current page (title, URL, contains, count). Open-ended questions return an excerpt plus needsModel for the caller to judge.',
    inputSchema: {
      type: 'object',
      properties: {
        space: { type: 'string' },
        question: { type: 'string' },
      },
      required: ['question'],
    },
  },
  {
    name: 'defo_ai_assert',
    description: 'Evaluate a natural-language page assertion and return {passed}. Unknown statements return needsModel plus an excerpt.',
    inputSchema: {
      type: 'object',
      properties: {
        space: { type: 'string' },
        statement: { type: 'string' },
        timeoutMs: { type: 'number' },
      },
      required: ['statement'],
    },
  },
  {
    name: 'defo_checkpoint',
    description: 'Read the persisted long-task checkpoint (last URL and recent steps) for this space, or clear it.',
    inputSchema: {
      type: 'object',
      properties: {
        space: { type: 'string' },
        action: { type: 'string', enum: ['get', 'clear'] },
      },
      required: ['action'],
    },
  },
  {
    name: 'defo_nav',
    description: 'Go back, forward, reload or stop loading.',
    inputSchema: {
      type: 'object',
      properties: {
        space: { type: 'string' },
        action: { type: 'string', enum: ['back', 'forward', 'reload', 'stop'] },
      },
      required: ['action'],
    },
  },
]

const CALL_MAP = {
  defo_open: 'browser_open',
  defo_snapshot: 'browser_snapshot',
  defo_click_ref: 'browser_click_ref',
  defo_click: 'browser_click',
  defo_fill: 'browser_fill',
  defo_content: 'browser_content',
  defo_tabs: 'browser_list_tabs',
  defo_close: 'browser_close_space',
  defo_screenshot: 'browser_screenshot',
  defo_console: 'browser_console',
  defo_network: 'browser_network',
  defo_select: 'browser_select_option',
  defo_wait: 'browser_wait_for',
  defo_assert: 'browser_assert',
  defo_dialog: 'browser_dialog',
  defo_memory: 'browser_memory',
  defo_workflow: 'browser_workflow',
  defo_toolkit: 'browser_toolkit',
  defo_checkpoint: 'browser_checkpoint',
  defo_ai_query: 'browser_ai_query',
  defo_ai_assert: 'browser_ai_assert',
}

for (const tool of TOOLS) {
  tool.inputSchema.properties.requestTimeoutMs = {
    type: 'number',
    description: 'Optional HTTP request timeout in milliseconds; defaults to DEFO_REQUEST_TIMEOUT_MS or 120000.',
  }
  if (!['defo_open', 'defo_click_ref', 'defo_click', 'defo_fill', 'defo_pointer', 'defo_select', 'defo_wait', 'defo_files', 'defo_dialog', 'defo_nav'].includes(tool.name)) continue
  tool.inputSchema.properties.requestId = {
    type: 'string',
    description: 'Idempotency key. Repeating the same key in the same space returns the original receipt instead of running the action again.',
  }
}

function pointerTool(action) {
  if (action === 'hover') return { tool: 'browser_hover' }
  if (action === 'double_click') return { tool: 'browser_double_click' }
  if (action === 'drag') return { tool: 'browser_drag' }
  throw new Error(`unknown pointer action: ${action}`)
}

function navTool(action) {
  if (action === 'back') return 'browser_back'
  if (action === 'forward') return 'browser_forward'
  if (action === 'reload') return 'browser_reload'
  if (action === 'stop') return 'browser_stop'
  throw new Error(`unknown nav action: ${action}`)
}

function fileTool(action) {
  if (action === 'upload') return 'browser_upload_file'
  if (action === 'download') return 'browser_download'
  if (action === 'pdf') return 'browser_pdf'
  throw new Error(`unknown file action: ${action}`)
}

function send(message) {
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`)
}

async function callTool(name, args) {
  const endpoint = loadEndpoint()
  if (name === 'defo_tasks') return await request(endpoint, '/spaces')
  activeArtifactRoot = typeof endpoint.artifactDir === 'string' && endpoint.artifactDir
    ? endpoint.artifactDir
    : DEFAULT_ARTIFACT_ROOT
  const space = typeof args.space === 'string' && args.space.trim() ? args.space : 'mcp'
  const { space: _space, requestId, requestTimeoutMs, action, ...input } = args
  const timeoutValue = Number.isFinite(Number(requestTimeoutMs))
    ? Number(requestTimeoutMs)
    : Number.isFinite(Number(input.timeoutMs))
      ? Number(input.timeoutMs) + 5000
      : REQUEST_TIMEOUT_MS
  const requestedTimeout = Math.max(1000, timeoutValue)
  const call = (toolName, toolArgs) => request(endpoint, '/call', {
    space,
    tool: toolName,
    args: toolArgs,
    ...(typeof requestId === 'string' && requestId ? { requestId } : {}),
  }, requestedTimeout)
  if (name === 'defo_pointer') {
    return await call(pointerTool(action).tool, input)
  }
  if (name === 'defo_nav') {
    return await call(navTool(action), {})
  }
  if (name === 'defo_wait' && input.function !== undefined) {
    input.expression = input.function
    delete input.function
  }
  if (name === 'defo_files') {
    const tool = fileTool(action)
    const fileArgs = tool === 'browser_pdf'
      ? { ...(input.savePath !== undefined ? { savePath: input.savePath } : {}), ...(input.landscape === true ? { landscape: true } : {}) }
      : tool === 'browser_download'
        ? { url: input.url, ...(input.savePath !== undefined ? { savePath: input.savePath } : {}) }
        : { filePath: input.filePath, ...(input.selector !== undefined ? { selector: input.selector } : {}) }
    return await call(tool, fileArgs)
  }
  const tool = CALL_MAP[name]
  if (!tool) throw new Error(`unknown tool: ${name}`)
  return await call(tool, input)
}

function imageResult(value) {
  if (!value || typeof value.path !== 'string' || !existsSync(value.path)) return null
  if (!isPathInside(activeArtifactRoot, value.path)) {
    throw new Error('截图路径不在允许的产物目录内')
  }
  const data = readFileSync(value.path).toString('base64')
  return [
    { type: 'image', data, mimeType: 'image/png' },
    { type: 'text', text: JSON.stringify({ path: value.path, bytes: value.bytes }, null, 2) },
  ]
}

async function handle(message) {
  const id = message.id
  const method = message.method
  if (method === 'initialize') {
    send({
      id,
      result: {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO,
      },
    })
    return
  }
  if (method === 'notifications/initialized') return
  if (method === 'ping') {
    send({ id, result: {} })
    return
  }
  if (method === 'tools/list') {
    send({ id, result: { tools: TOOLS } })
    return
  }
  if (method === 'tools/call') {
    try {
      const name = message.params?.name
      const value = await callTool(name, message.params?.arguments ?? {})
      const content = name === 'defo_screenshot'
        ? (imageResult(value) ?? [{ type: 'text', text: JSON.stringify(value, null, 2) }])
        : [{ type: 'text', text: JSON.stringify(value, null, 2) }]
      send({
        id,
        result: { content },
      })
    } catch (error) {
      send({
        id,
        result: {
          content: [{ type: 'text', text: String(error?.message || error) }],
          isError: true,
        },
      })
    }
    return
  }
  if (id !== undefined) {
    send({ id, error: { code: -32601, message: `method not found: ${method ?? ''}` } })
  }
}

const input = createInterface({ input: process.stdin, crlfDelay: Infinity })
input.on('line', (line) => {
  const text = line.trim()
  if (!text) return
  let message
  try { message = JSON.parse(text) } catch {
    send({ error: { code: -32700, message: 'parse error' } })
    return
  }
  void handle(message)
})