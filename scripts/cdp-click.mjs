import WebSocket from 'ws'

const port = process.env.CDP_PORT || '9333'
const needle = process.argv[2]
const selector = process.argv[3] || 'a'

const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json())
const target = targets.find((item) => typeof item.url === 'string' && item.url.includes(needle))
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
const box = await call('Runtime.evaluate', {
  expression: `(()=>{const el=document.querySelector(${JSON.stringify(selector)}); if(!el) return 'missing'; const r=el.getBoundingClientRect(); return JSON.stringify({x:r.x+r.width/2,y:r.y+r.height/2,text:el.innerText,href:el.href})})()`,
  returnByValue: true,
})
console.log('target:', box.result?.value)
const info = JSON.parse(box.result?.value ?? '{}')
if (typeof info.x === 'number') {
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: info.x, y: info.y })
  await call('Input.dispatchMouseEvent', { type: 'mousePressed', x: info.x, y: info.y, button: 'left', clickCount: 1 })
  await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: info.x, y: info.y, button: 'left', clickCount: 1 })
}
await new Promise((resolve) => setTimeout(resolve, 1500))
const after = await call('Runtime.evaluate', { expression: 'JSON.stringify({url:location.href,title:document.title})', returnByValue: true })
console.log('after:', after.result?.value)
socket.close()