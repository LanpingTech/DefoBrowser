import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { ElectronBrowserProvider } from 'dsh-browser-plus/browser-electron'

const MAX_BODY = 1024 * 1024
const TOOL_PREFIX = 'external:'

function tokenMatches(actual, expected) {
  if (typeof actual !== 'string' || typeof expected !== 'string') return false
  const a = Buffer.from(actual)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY) {
        reject(new Error('request body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (chunks.length === 0) return resolve({})
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch (error) {
        reject(new Error(`invalid JSON: ${String(error)}`))
      }
    })
    req.on('error', reject)
  })
}

function loopback(req) {
  const address = req.socket.remoteAddress ?? ''
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1'
}

function send(res, status, value) {
  const body = JSON.stringify(value)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  })
  res.end(body)
}

function spaceKeyOf(space) {
  const text = typeof space === 'string' ? space.trim() : ''
  if (!text || text.length > 80) throw new Error('space must be 1-80 characters')
  // encodeURIComponent keeps the task key free of the view host's "::" separator.
  return `${TOOL_PREFIX}${encodeURIComponent(text)}`
}

function assertHttpUrl(value) {
  if (typeof value !== 'string' || value.trim() === '') throw new Error('url is required')
  let parsed
  try { parsed = new URL(value) } catch { throw new Error('url must be a valid HTTP(S) URL') }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('url must use HTTP(S)')
  }
  return parsed.toString()
}

class AgentViewHost {
  constructor(viewHost) {
    this.viewHost = viewHost
    this.handles = new Map()
  }

  createView(key, label) {
    const id = `agent-view:${randomUUID()}`
    this.viewHost.createView(id, key, label ?? '')
    const host = this
    const handle = {
      id,
      sendCommand(method, params) {
        return host.viewHost.sendCommand(id, method, params)
      },
      capture() {
        return host.viewHost.capture(id)
      },
      printToPdf(options) {
        return host.viewHost.printToPdf(id, options)
      },
      readConsole(clear) {
        return host.viewHost.readConsole(id, clear)
      },
      readNetwork(clear) {
        return host.viewHost.readNetwork(id, clear)
      },
      clearCookies(filter) {
        return host.viewHost.clearCookies(id, filter)
      },
      setDialogPolicy(policy) {
        return host.viewHost.setDialogPolicy(id, policy)
      },
      clearDialog() {
        return host.viewHost.clearDialog(id)
      },
      async label(value) {
        host.viewHost.setLabel(id, value)
      },
      async focusWindow() {
        host.viewHost.focus(id)
      },
      async reinstallChrome() {},
    }
    this.handles.set(id, handle)
    return handle
  }

  destroyView(handle) {
    if (!handle) return
    this.handles.delete(handle.id)
    this.viewHost.destroyView(handle.id)
  }

  showView(handle) {
    if (handle) this.viewHost.showById(handle.id)
  }

  isAvailable() {
    return true
  }

  listTasks() {
    return this.viewHost.listTasks()
  }

  getTask(key) {
    return this.viewHost.getTask(key)
  }

  updateTask(key, update) {
    return this.viewHost.updateTask(key, update)
  }

  setTaskTodos(key, todos) {
    this.viewHost.setTaskTodos(key, todos)
  }

  trace(viewId, entry) {
    this.viewHost.trace(viewId, entry)
  }
}

function toolError(error) {
  const message = String(error?.message || error)
  return { error: message.slice(0, 1200) }
}

async function callTool(provider, viewHost, { space, tool, args }) {
  if (typeof tool !== 'string' || tool === '') throw new Error('tool is required')
  const key = spaceKeyOf(space)
  const label = typeof space === 'string' ? space.trim() : '外部 Agent'
  const session = await provider.open({ key, label })
  const input = args && typeof args === 'object' ? args : {}

  switch (tool) {
    case 'browser_open': {
      const url = assertHttpUrl(input.url)
      await provider.openUrl(session, { url, ...(input.newTab === true ? { newTab: true } : {}) })
      return await provider.snapshot(session, { limit: input.limit ?? 60 })
    }
    case 'browser_snapshot':
      return await provider.snapshot(session, {
        ...(typeof input.query === 'string' ? { query: input.query } : {}),
        ...(typeof input.limit === 'number' ? { limit: input.limit } : {}),
      })
    case 'browser_click_ref':
      return await provider.clickRef(session, {
        snapshotId: String(input.snapshotId ?? ''),
        ref: Number(input.ref),
      })
    case 'browser_click':
      return await provider.click(session, input)
    case 'browser_fill':
      return await provider.fillForm(session, {
        fields: Array.isArray(input.fields) ? input.fields : [],
        ...(input.submit === true ? { submit: true } : {}),
      })
    case 'browser_type':
      return await provider.type(session, { text: String(input.text ?? '') })
    case 'browser_press_key':
      return await provider.pressKey(session, {
        key: String(input.key ?? ''),
        ...(Array.isArray(input.modifiers) ? { modifiers: input.modifiers } : {}),
      })
    case 'browser_scroll':
      return await provider.scroll(session, input)
    case 'browser_content':
      return await provider.content(session, {
        format: input.format ?? 'markdown',
        ...(typeof input.selector === 'string' ? { selector: input.selector } : {}),
        ...(typeof input.maxChars === 'number' ? { maxChars: input.maxChars } : {}),
      })
    case 'browser_execute':
      return await provider.execute(session, {
        script: String(input.script ?? ''),
        ...(Array.isArray(input.args) ? { args: input.args } : {}),
      })
    case 'browser_wait_for':
      return await provider.waitForElement(session, input)
    case 'browser_list_tabs':
      return { tabs: await provider.listTabs(session) }
    case 'browser_switch_tab':
      return await provider.switchTab(session, String(input.tabId ?? ''))
    case 'browser_close_tab':
      return await provider.closeTab(session, String(input.tabId ?? ''))
    case 'browser_list_tasks':
      return { tasks: await viewHost.listTasks() }
    case 'browser_handoff':
      return await provider.updateTask(session, input.state === 'agent'
        ? { status: 'running', control: 'agent' }
        : { status: 'waiting-user', control: 'human' })
    case 'browser_batch': {
      const steps = Array.isArray(input.steps) ? input.steps.slice(0, 50) : []
      if (steps.length === 0) throw new Error('browser_batch: steps must be a non-empty array')
      const results = []
      for (const step of steps) {
        if (!step || typeof step.tool !== 'string' || step.tool === 'browser_batch') {
          results.push({ ok: false, error: 'invalid batch step' })
          if (input.stopOnError !== false) break
          continue
        }
        try {
          const value = await callTool(provider, viewHost, {
            space,
            tool: step.tool,
            args: step.args,
          })
          results.push({ ok: true, value })
        } catch (error) {
          results.push({ ok: false, ...toolError(error) })
          if (input.stopOnError !== false) break
        }
      }
      return { results }
    }
    default:
      throw new Error(`unknown tool: ${tool}`)
  }
}

export async function startAgentServer({ viewHost, endpointFile, log }) {
  if (!viewHost) throw new Error('startAgentServer: viewHost is required')
  if (!endpointFile) throw new Error('startAgentServer: endpointFile is required')
  const token = randomBytes(24).toString('hex')
  const host = new AgentViewHost(viewHost)
  const provider = new ElectronBrowserProvider(host, {
    httpOnly: true,
    snapshotMaxElements: 80,
    contentMaxChars: 100_000,
    readRoots: [],
    writeRoots: [],
  })
  const server = createServer(async (req, res) => {
    try {
      if (!loopback(req)) return send(res, 403, { error: 'loopback only' })
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      if (req.method === 'GET' && url.pathname === '/health') {
        return send(res, 200, { ok: true, pid: process.pid })
      }
      const authorization = req.headers.authorization ?? ''
      const presented = authorization.startsWith('Bearer ') ? authorization.slice(7) : ''
      if (!tokenMatches(presented, token)) return send(res, 401, { error: 'unauthorized' })
      if (url.pathname === '/spaces') {
        if (req.method !== 'GET') return send(res, 405, { error: 'method not allowed' })
        return send(res, 200, { tasks: await viewHost.listTasks() })
      }
      if (req.method !== 'POST') return send(res, 405, { error: 'method not allowed' })
      const body = await readJson(req)
      if (url.pathname !== '/call') return send(res, 404, { error: 'not found' })
      try {
        const value = await callTool(provider, viewHost, body)
        return send(res, 200, { ok: true, value })
      } catch (error) {
        log?.(`agent tool failed: ${String(error?.message || error)}`)
        return send(res, 400, { ok: false, ...toolError(error) })
      }
    } catch (error) {
      log?.(`agent server error: ${String(error)}`)
      return send(res, 500, { error: String(error) })
    }
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('agent server: no TCP address')
  const endpoint = {
    version: 1,
    url: `http://127.0.0.1:${address.port}`,
    token,
    pid: process.pid,
    startedAt: new Date().toISOString(),
  }
  mkdirSync(dirname(endpointFile), { recursive: true })
  writeFileSync(endpointFile, `${JSON.stringify(endpoint, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
  log?.(`agent bridge listening at ${endpoint.url}`)

  return {
    url: endpoint.url,
    endpointFile,
    close: async () => {
      await new Promise((resolve) => server.close(() => resolve()))
      try { unlinkSync(endpointFile) } catch {}
    },
  }
}