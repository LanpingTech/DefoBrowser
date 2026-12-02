import WebSocket from 'ws'

const port = process.env.CDP_PORT || '9333'
const needle = process.argv[2] || ''
const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then(response => response.json())
const pages = targets.filter(item => item.type === 'page' && typeof item.url === 'string' && item.url.includes(needle))
for (const target of pages) {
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
  try {
    await new Promise((resolve, reject) => { socket.once('open', resolve); socket.once('error', reject) })
    await call('Runtime.enable')
    const result = await call('Runtime.evaluate', {
      expression: `(() => {
        const nav = document.querySelector('nav[class*="_nav"]');
        const panel = document.querySelector('[class*="VOzbGW_panel"]') || document.querySelector('[role="dialog"]');
        const rows = [...document.querySelectorAll('[class*="_rowCard"]')].map(el => (el.innerText || '').replace(/\\s+/g, ' ').slice(0, 40));
        return JSON.stringify({
          w: innerWidth, h: innerHeight,
          hasNav: !!nav, navDisplay: nav && getComputedStyle(nav).display,
          hasPanel: !!panel, panelText: panel && panel.innerText.replace(/\\s+/g, ' ').slice(0, 600),
          rows,
          body: document.body.innerText.slice(0, 500),
        });
      })()`,
      returnByValue: true,
    })
    console.log('=== target', target.id, target.title, '===')
    console.log(result.result?.value)
  } catch (error) {
    console.log('probe failed', target.id, String(error))
  } finally {
    socket.close()
  }
}