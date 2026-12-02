import WebSocket from 'ws'

const port = process.env.CDP_PORT || '9333'
const needle = process.argv[2]
const text = process.argv[3]
const sendMode = process.argv[4] ?? 'enter'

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

const focused = await call('Runtime.evaluate', {
  expression: `(()=>{const el=document.querySelector('[contenteditable="true"]'); if(!el) return 'no editor'; el.focus(); const r=el.getBoundingClientRect(); return JSON.stringify({ok:true,x:r.x,y:r.y,w:r.width,h:r.height,cls:el.className})})()`,
  returnByValue: true,
})
console.log('focus:', focused.result?.value)
const info = JSON.parse(focused.result?.value ?? '{}')
if (info.ok) {
  await call('Input.dispatchMouseEvent', { type: 'mousePressed', x: info.x + 20, y: info.y + 20, button: 'left', clickCount: 1 })
  await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: info.x + 20, y: info.y + 20, button: 'left', clickCount: 1 })
  await call('Input.insertText', { text })
  await new Promise((resolve) => setTimeout(resolve, 300))
}

if (sendMode === 'enter') {
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 })
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 })
} else if (sendMode === 'button') {
  const clicked = await call('Runtime.evaluate', {
    expression: `(()=>{const b=document.querySelector('button[aria-label="发送消息"]'); if(!b) return 'no send button'; b.click(); return 'clicked send'})()`,
    returnByValue: true,
    userGesture: true,
  })
  console.log('send:', clicked.result?.value)
}

await new Promise((resolve) => setTimeout(resolve, 800))
const textResult = await call('Runtime.evaluate', { expression: 'document.body.innerText.slice(0,2000)', returnByValue: true })
console.log(textResult.result?.value)
socket.close()