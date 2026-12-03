const input = document.getElementById('url')
const back = document.getElementById('back')
const forward = document.getElementById('forward')
const reload = document.getElementById('reload')
const winMax = document.getElementById('win-max')
const tabsEl = document.getElementById('tabs')
const newTabBtn = document.getElementById('new-tab')

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function tabTitle(tab) {
  const label = String(tab.label || '').trim()
  if (!tab.url) return '新标签页'
  if (label && label !== '我的浏览') return label
  try {
    return new URL(tab.url).hostname || '新标签页'
  } catch {
    return '新标签页'
  }
}

function renderTabs(tabs) {
  const list = Array.isArray(tabs) ? tabs : []
  tabsEl.innerHTML = list.map(tab => `<div class="tab${tab.active ? ' active' : ''}" role="tab" tabindex="0" data-tab-key="${escapeHtml(tab.key)}" title="${escapeHtml(tab.url || tabTitle(tab))}">
    <span class="tab-title">${escapeHtml(tabTitle(tab))}</span>
    <button class="tab-close" data-tab-close="${escapeHtml(tab.key)}" title="关闭标签页" aria-label="关闭标签页">×</button>
  </div>`).join('')
  for (const element of tabsEl.querySelectorAll('.tab')) {
    element.addEventListener('click', () => window.topbar.switchTab(element.dataset.tabKey))
    element.addEventListener('auxclick', (event) => {
      if (event.button !== 1) return
      event.preventDefault()
      window.topbar.closeTab(element.dataset.tabKey)
    })
    element.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        window.topbar.switchTab(element.dataset.tabKey)
      }
    })
  }
  for (const button of tabsEl.querySelectorAll('[data-tab-close]')) {
    button.addEventListener('click', (event) => {
      event.stopPropagation()
      window.topbar.closeTab(button.dataset.tabClose)
    })
  }
  requestAnimationFrame(() => {
    tabsEl.querySelector('.tab.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  })
}

window.topbar.onTabs(renderTabs)
window.topbar.tabs().then(result => renderTabs(result?.tabs ?? [])).catch(() => {})
newTabBtn.addEventListener('click', () => window.topbar.newTab())

tabsEl.addEventListener('wheel', (event) => {
  const max = tabsEl.scrollWidth - tabsEl.clientWidth
  if (max <= 0) return
  const delta = event.deltaY !== 0 ? event.deltaY : event.deltaX
  if (delta === 0) return
  event.preventDefault()
  tabsEl.scrollLeft = Math.max(0, Math.min(max, tabsEl.scrollLeft + delta))
}, { passive: false })

let state = { url: '', canGoBack: false, canGoForward: false, loading: false }

function applyState(next) {
  state = next ?? state
  if (document.activeElement !== input) input.value = state.url || ''
  back.disabled = state.canGoBack !== true
  forward.disabled = state.canGoForward !== true
  reload.textContent = state.loading ? '×' : '↻'
  reload.title = state.loading ? '停止' : '刷新'
}

window.topbar.onState(applyState)
function applyMetrics({ railWidth, centerWidth } = {}) {
  if (Number.isFinite(railWidth)) document.documentElement.style.setProperty('--rail-width', `${railWidth}px`)
  if (Number.isFinite(centerWidth)) document.documentElement.style.setProperty('--address-width', `${centerWidth}px`)
}

window.topbar.onMetrics(applyMetrics)
window.topbar.metrics().then(applyMetrics).catch(() => {})
window.topbar.onWindowState(({ maximized }) => {
  document.body.classList.toggle('maximized', maximized === true)
  winMax.title = maximized === true ? '还原' : '最大化'
  winMax.setAttribute('aria-label', winMax.title)
})

async function navigate() {
  const value = input.value.trim()
  if (!value) return
  const result = await window.topbar.navigate(value)
  if (result?.ok) {
    input.classList.remove('error')
    input.title = ''
    input.blur()
  } else {
    input.classList.add('error')
    input.title = result?.error ?? '无法打开该网址'
  }
}

async function askAi() {
  const value = input.value.trim()
  if (!value) return
  input.disabled = true
  const result = await window.topbar.askAi(value)
  input.disabled = false
  if (result?.ok) {
    input.value = ''
    input.classList.remove('error')
    input.title = ''
    input.blur()
  } else {
    input.classList.add('error')
    input.title = result?.error ?? '未能放入对话'
  }
}

input.addEventListener('input', () => {
  input.classList.remove('error')
  input.title = ''
})
input.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault()
    void askAi()
    return
  }
  if (event.key === 'Enter') {
    event.preventDefault()
    void navigate()
  }
  if (event.key === 'Escape') input.blur()
})
back.addEventListener('click', () => window.topbar.back())
forward.addEventListener('click', () => window.topbar.forward())
reload.addEventListener('click', () => {
  if (state.loading) window.topbar.stop()
  else window.topbar.reload()
})
const cite = document.getElementById('cite')
cite.addEventListener('click', async () => {
  cite.disabled = true
  cite.textContent = '引用中'
  const result = await window.topbar.citePage()
  cite.disabled = false
  if (!result?.ok) {
    cite.textContent = '无法引用'
    cite.title = result?.error ?? '当前没有可引用的页面'
    setTimeout(() => {
      cite.textContent = '引用'
      cite.title = '把当前页选区或页面内容引用到右侧对话'
    }, 2200)
    return
  }
  cite.textContent = result.selected ? '已引用选区' : '已引用页面'
  cite.title = '已插入右侧对话输入框'
  setTimeout(() => {
    cite.textContent = '引用'
    cite.title = '把当前页选区或页面内容引用到右侧对话'
  }, 1800)
})
document.getElementById('win-min').addEventListener('click', () => window.topbar.minimize())
winMax.addEventListener('click', () => window.topbar.toggleMaximize())
document.getElementById('win-close').addEventListener('click', () => window.topbar.close())

const sessionTitle = document.getElementById('session-title')
const sessionInput = document.getElementById('session-title-input')
const sessionMore = document.getElementById('session-more')
let session = { id: '', title: '' }
let editing = false
let savingRename = false

function renderSession() {
  if (editing) return
  const title = session.title.trim()
  sessionTitle.textContent = title || '新会话'
  sessionTitle.classList.toggle('muted', title === '')
  sessionMore.disabled = session.id === ''
}

function endEditing() {
  editing = false
  sessionInput.hidden = true
  sessionTitle.hidden = false
  sessionInput.classList.remove('error')
  sessionInput.title = ''
  renderSession()
}

function beginRename() {
  if (!session.id || editing) return
  editing = true
  sessionTitle.hidden = true
  sessionInput.value = session.title
  sessionInput.classList.remove('error')
  sessionInput.title = ''
  sessionInput.hidden = false
  sessionInput.focus()
  sessionInput.select()
}

async function saveRename() {
  if (!editing || savingRename) return
  const value = sessionInput.value.trim()
  if (!value) {
    sessionInput.classList.add('error')
    sessionInput.title = '名称不能为空'
    return
  }
  savingRename = true
  const result = await window.topbar.renameSession(session.id, value)
  savingRename = false
  if (result?.ok) {
    session = { id: session.id, title: result.title || value }
    endEditing()
    return
  }
  sessionInput.classList.add('error')
  sessionInput.title = result?.error || '重命名失败'
  sessionInput.focus()
}

sessionMore.addEventListener('click', () => {
  if (session.id) window.topbar.sessionMenu(session.id, session.title)
})
sessionInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault()
    void saveRename()
  }
  if (event.key === 'Escape') {
    event.preventDefault()
    endEditing()
  }
})
sessionInput.addEventListener('input', () => {
  sessionInput.classList.remove('error')
  sessionInput.title = ''
})
sessionInput.addEventListener('blur', () => {
  if (editing && !savingRename) endEditing()
})
window.topbar.onSession((next) => {
  const incoming = { id: String(next?.id ?? ''), title: String(next?.title ?? '') }
  if (editing && incoming.id !== session.id) endEditing()
  session = incoming
  renderSession()
})
window.topbar.onRenameStart(() => beginRename())
renderSession()
