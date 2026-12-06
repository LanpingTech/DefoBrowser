const { ipcRenderer } = require('electron')

const MAX_SELECTION = 4000
const MIN_SELECTION = 1
let host
let button
let currentText = ''
let selectionTimer
let enabled = true
try { enabled = ipcRenderer.sendSync('defo:selection-entry-setting') === true } catch {}
ipcRenderer.on('defo:selection-entry-enabled', (_event, value) => {
  enabled = value === true
  if (!enabled) hide()
})

function hide() {
  currentText = ''
  if (button) button.style.display = 'none'
}

function editableSelection(selection) {
  const node = selection?.anchorNode
  const element = node?.nodeType === 1 ? node : node?.parentElement
  if (!element) return false
  if (element.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return true
  return Boolean(document.activeElement?.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"]'))
}

function showForSelection() {
  if (!enabled) {
    hide()
    return
  }
  const selection = window.getSelection()
  const text = String(selection?.toString() || '').trim()
  if (text.length < MIN_SELECTION || text.length > MAX_SELECTION || editableSelection(selection)) {
    hide()
    return
  }
  const range = selection.rangeCount > 0 ? selection.getRangeAt(0) : null
  const rect = range?.getBoundingClientRect()
  if (!rect || (rect.width === 0 && rect.height === 0)) {
    hide()
    return
  }
  if (!/^(https?|file):/i.test(location.protocol)) {
    hide()
    return
  }
  currentText = text
  const width = 64
  const left = Math.min(Math.max(8, rect.left + rect.width / 2 - width / 2), Math.max(8, window.innerWidth - width - 8))
  const below = rect.bottom + 8
  const top = below + 32 <= window.innerHeight ? below : Math.max(8, rect.top - 38)
  button.style.left = `${left}px`
  button.style.top = `${top}px`
  button.style.display = 'inline-flex'
}

function scheduleShow() {
  clearTimeout(selectionTimer)
  selectionTimer = setTimeout(showForSelection, 120)
}

function init() {
  if (window.top !== window) return
  window.addEventListener('keydown', (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return
    if (String(event.key || '').toLowerCase() !== 'f') return
    event.preventDefault()
    event.stopPropagation()
    ipcRenderer.send('defo:find-open')
  }, true)
  host = document.createElement('div')
  host.setAttribute('data-defo-selection-entry', '')
  host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647;'
  const shadow = host.attachShadow({ mode: 'closed' })
  const style = document.createElement('style')
  style.textContent = `
    button {
      all: initial;
      position: fixed;
      display: none;
      align-items: center;
      gap: 4px;
      height: 30px;
      padding: 0 12px;
      border: 1px solid rgba(255,255,255,.24);
      border-radius: 999px;
      background: #1f6feb;
      color: #fff;
      box-shadow: 0 6px 18px rgba(15,23,42,.22);
      font: 12px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif;
      cursor: pointer;
      user-select: none;
      z-index: 2147483647;
    }
    button:hover { background: #175ec4; }
    button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
  `
  button = document.createElement('button')
  button.type = 'button'
  button.textContent = '问 AI'
  button.title = '把选中的文字带入 Defo 对话'
  button.setAttribute('aria-label', '把选中的文字带入 Defo 对话')
  button.addEventListener('mousedown', (event) => {
    event.preventDefault()
    event.stopPropagation()
  })
  button.addEventListener('click', (event) => {
    event.preventDefault()
    event.stopPropagation()
    if (!currentText) return
    ipcRenderer.send('defo:selection-ask', {
      text: currentText,
      title: String(document.title || '').slice(0, 200),
      url: String(location.href || '').slice(0, 2000),
    })
    hide()
  })
  shadow.append(style, button)
  document.documentElement.appendChild(host)

  window.addEventListener('mouseup', scheduleShow, true)
  window.addEventListener('keyup', (event) => {
    if (event.key === 'Escape') {
      hide()
      return
    }
    if (event.shiftKey || event.key === 'a' || event.key === 'A') scheduleShow()
  }, true)
  window.addEventListener('scroll', hide, true)
  window.addEventListener('resize', hide, true)
  window.addEventListener('mousedown', (event) => {
    if (event.composedPath?.().includes(host)) return
    hide()
  }, true)
  document.addEventListener('selectionchange', scheduleShow)
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', init, { once: true })
} else {
  init()
}