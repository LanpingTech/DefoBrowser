#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

const SERVER_INFO = { name: 'defo-browser', version: '0.0.3' }
const PROTOCOL_VERSION = '2024-11-05'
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

async function request(endpoint, path, body) {
  const response = await fetch(`${endpoint.url}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      authorization: `Bearer ${endpoint.token}`,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(120_000),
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
}

function send(message) {
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`)
}

async function callTool(name, args) {
  const endpoint = loadEndpoint()
  if (name === 'defo_tasks') return await request(endpoint, '/spaces')
  const tool = CALL_MAP[name]
  if (!tool) throw new Error(`unknown tool: ${name}`)
  const space = typeof args.space === 'string' && args.space.trim() ? args.space : 'mcp'
  const { space: _space, ...input } = args
  return await request(endpoint, '/call', { space, tool, args: input })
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
      const value = await callTool(message.params?.name, message.params?.arguments ?? {})
      send({
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(value, null, 2) }],
        },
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