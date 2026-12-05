const { ipcRenderer } = require('electron')

let lastKey = ''

function readState() {
  const tabs = [...document.querySelectorAll('[class~="wSkVaW_tab"]')]
  const active = document.querySelector('[class~="wSkVaW_tabActive"]')
  const activeLabel = (active?.innerText || '').trim()
  const toolbar = Boolean(document.querySelector('[aria-label="轨迹工具栏"]'))
  const trajectory = toolbar || activeLabel === '轨迹'
  const hasTrajectoryTab = tabs.some(tab => (tab.innerText || '').trim() === '轨迹')
  return {
    ready: true,
    mode: trajectory ? 'trajectory' : 'chat',
    available: trajectory || hasTrajectoryTab,
  }
}

function report(force = false) {
  if (!document.documentElement) return
  const state = readState()
  const key = `${state.mode}|${state.available}`
  if (!force && key === lastKey) return
  lastKey = key
  try { ipcRenderer.send('workbench:dsh-view-changed', state) } catch {}
}

function install() {
  report(true)
  let timer = 0
  const schedule = () => {
    if (timer) return
    timer = setTimeout(() => { timer = 0; report() }, 60)
  }
  new MutationObserver(schedule).observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['class', 'aria-label'],
  })
  setInterval(() => report(), 1500)
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', install, { once: true })
} else {
  install()
}