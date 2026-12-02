import WebSocket from 'ws'

const port = process.env.CDP_PORT || '9333'
const needle = process.argv[2]
const code = process.argv[3] || 'Comma'
const key = process.argv[4] || ','
const modifiers = Number(process.argv[5] ?? '3')
const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then(response => response.json())
const target = targets.find(item => typeof item.url === 'string' && item.url.includes(needle))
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
await call('Runtime.enable')
const keyCode = code === 'Comma' ? 188 : 0
await call('Input.dispatchKeyEvent', {
  type: 'keyDown', key, code, modifiers,
  windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode,
})
await call('Input.dispatchKeyEvent', {
  type: 'keyUp', key, code, modifiers,
  windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode,
})
await new Promise(resolve => setTimeout(resolve, 600))
const result = await call('Runtime.evaluate', {
  expression: `JSON.stringify({dialogs:[...document.querySelectorAll('[role=dialog]')].map(el=>({text:(el.innerText||'').replace(/\\s+/g,' ').slice(0,200),cls:(typeof el.className==='string'?el.className:'').slice(0,60)})), text:document.body.innerText.slice(-400)})`,
  returnByValue: true,
})
console.log(result.result?.value)
socket.close()