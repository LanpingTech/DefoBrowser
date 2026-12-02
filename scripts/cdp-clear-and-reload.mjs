import WebSocket from 'ws'

const port = process.env.CDP_PORT || '9333'
const targetUrl = process.argv[2]
const navigateTo = process.argv[3]
if (!targetUrl || !navigateTo) {
  console.error('usage: node scripts/cdp-clear-and-reload.mjs <target-url-substring> <navigate-url>')
  process.exit(2)
}

const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json())
const target = targets.find((item) => typeof item.url === 'string' && item.url.includes(targetUrl))
if (!target) {
  console.error('target not found')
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
await call('Network.enable')
await call('Network.clearBrowserCookies')
await call('Page.enable')
await call('Page.navigate', { url: navigateTo })
console.log('cookies cleared and navigation started')
await new Promise((resolve) => setTimeout(resolve, 3000))
socket.close()