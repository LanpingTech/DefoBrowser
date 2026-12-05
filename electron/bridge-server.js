import { createServer } from 'node:http'
import { timingSafeEqual } from 'node:crypto'

const MAX_BODY = 2 * 1024 * 1024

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

export async function startBridge({ token, host, onWebUrl, onResult, onHuman, onApproval, onBeforeCommand, onLog }) {
  async function pauseError(viewId, method = '') {
    if (typeof onBeforeCommand !== 'function') return ''
    return await onBeforeCommand({ viewId: String(viewId ?? ''), method: String(method ?? '') }) || ''
  }
  const server = createServer(async (req, res) => {
    try {
      if (!loopback(req)) return send(res, 403, { error: 'loopback only' })
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      if (url.pathname === '/health') return send(res, 200, { ok: true })
      const authorization = req.headers.authorization ?? ''
      const presented = authorization.startsWith('Bearer ') ? authorization.slice(7) : ''
      if (!tokenMatches(presented, token)) return send(res, 401, { error: 'unauthorized' })
      if (req.method !== 'POST') return send(res, 405, { error: 'method not allowed' })

      const body = await readJson(req)
      switch (url.pathname) {
        case '/approval': {
          if (typeof onApproval !== 'function') return send(res, 200, { allowed: false, error: 'approval unavailable' })
          const allowed = await onApproval({
            viewId: String(body.id ?? ''),
            category: String(body.category ?? ''),
            summary: String(body.summary ?? ''),
            reason: String(body.reason ?? ''),
            hardConfirm: body.hardConfirm !== false,
          })
          return send(res, 200, { allowed: allowed === true })
        }
        case '/view/create': {
          host.createView(body.id, body.key, body.label)
          await host.waitForSeedLoad?.(body.id)
          return send(res, 200, { id: body.id })
        }
        case '/view/destroy':
          host.destroyView(body.id)
          return send(res, 200, {})
        case '/view/show':
          host.showById(body.id)
          return send(res, 200, {})
        case '/view/command': {
          const paused = await pauseError(body.id, body.method)
          if (paused) return send(res, 409, { error: paused })
          return send(res, 200, { result: await host.sendCommand(body.id, body.method, body.params ?? {}) })
        }
        case '/view/capture':
          return send(res, 200, await host.capture(body.id))
        case '/view/frames':
          return send(res, 200, await host.snapshotFrames(body.id))
        case '/view/frame-click': {
          const paused = await pauseError(body.id, 'frame-click')
          if (paused) return send(res, 409, { error: paused })
          return send(res, 200, await host.clickFrame(body.id, body.frameToken, body.selector))
        }
        case '/view/pdf':
          return send(res, 200, await host.printToPdf(body.id, body.options ?? {}))
        case '/view/download': {
          const paused = await pauseError(body.id, 'download')
          if (paused) return send(res, 409, { error: paused })
          return send(res, 200, await host.download(body.id, body.url, body.target))
        }
        case '/view/console':
          return send(res, 200, { messages: host.readConsole(body.id, body.clear === true) })
        case '/view/network':
          return send(res, 200, { requests: host.readNetwork(body.id, body.clear === true) })
        case '/view/dialog/clear':
          return send(res, 200, { dialog: host.clearDialog(body.id) })
        case '/view/dialog/policy':
          return send(res, 200, { dialog: host.setDialogPolicy(body.id, body.policy ?? {}) })
        case '/view/cookies/clear':
          return send(res, 200, await host.clearCookies(body.id, body.filter ?? {}))
        case '/view/label':
          host.setLabel(body.id, body.label)
          return send(res, 200, {})
        case '/view/focus':
          host.focus(body.id)
          return send(res, 200, {})
        case '/view/reinstall-chrome':
          return send(res, 200, {})
        case '/trail':
          host.trace(body.viewId, body.entry)
          return send(res, 200, {})
        case '/task/list':
          return send(res, 200, { tasks: host.listTasks() })
        case '/task/get':
          return send(res, 200, { task: host.getTask(body.key) })
        case '/task/update':
          return send(res, 200, { task: host.updateTask(body.key, body.update ?? {}) })
        case '/task/todos':
          host.setTaskTodos(body.key, body.todos)
          return send(res, 200, {})
        case '/web-url':
          onWebUrl?.(String(body.url ?? ''))
          return send(res, 200, {})
        case '/result':
          onResult?.(body.result ?? body)
          return send(res, 200, {})
        case '/human':
          onHuman?.(body)
          return send(res, 200, {})
        default:
          return send(res, 404, { error: 'not found' })
      }
    } catch (error) {
      onLog?.(`bridge error: ${String(error)}`)
      return send(res, 500, { error: String(error) })
    }
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('bridge: no TCP address')
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  }
}