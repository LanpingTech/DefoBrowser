import WebSocket from 'ws'

const port = process.env.CDP_PORT || '9333'
const needle = process.argv[2]
const expression = process.argv[3]
if (!needle || !expression) {
  console.error('usage: node scripts/cdp-eval.mjs <url-substring> <expression>')
  process.exit(2)
}

const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json())
const target = targets.find((item) => typeof item.url === 'string' && item.url.includes(needle))
if (!target) {
  console.error('target not found; available:')
  for (const item of targets) console.error(`  ${item.type} ${item.url}`)
  process.exit(1)
}

const socket = new WebSocket(target.webSocketDebuggerUrl)
let nextId = 0
const pending = new Map()
const call = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++nextId
  pending.set(id, { resolve, reject })
  socket.send(JSON.stringify({ id, method, params }))
})
socket.on('message', (raw) => {
  const message = JSON.parse(String(raw))
  if (message.id === undefined) return
  const entry = pending.get(message.id)
  if (!entry) return
  pending.delete(message.id)
  if (message.error) entry.reject(new Error(JSON.stringify(message.error)))
  else entry.resolve(message.result)
})
await new Promise((resolve, reject) => {
  socket.once('open', resolve)
  socket.once('error', reject)
})
await call('Runtime.enable')
const result = await call('Runtime.evaluate', {
  expression,
  returnByValue: true,
  awaitPromise: true,
  userGesture: true,
})
console.log(JSON.stringify(result.result?.value ?? result, null, 2))
socket.close()