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

const TAB_FALLBACK_ICON = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.2" fill="none" stroke="#9aa3af" stroke-width="1.2"/><ellipse cx="8" cy="8" rx="2.6" ry="6.2" fill="none" stroke="#9aa3af" stroke-width="1.1"/><path d="M1.8 8h12.4" stroke="#9aa3af" stroke-width="1.1"/></svg>')

function tabGroupOf(tab) {
  const group = tab && typeof tab.group === 'object' ? tab.group : null
  if (!group) return null
  const color = /^#[0-9a-f]{6}$/i.test(String(group.color || '')) ? String(group.color) : ''
  if (!color) return null
  return { name: String(group.name || ''), color }
}

function renderTabs(tabs) {
  const list = Array.isArray(tabs) ? tabs : []
  tabsEl.innerHTML = list.map(tab => {
    const favicon = typeof tab.favicon === 'string' && /^(https?:|data:image\/)/i.test(tab.favicon) ? tab.favicon : ''
    const icon = favicon || TAB_FALLBACK_ICON
    const group = tabGroupOf(tab)
    const groupDot = group
      ? `<span class="tab-group-dot" style="background:${escapeHtml(group.color)}" title="${escapeHtml(`分组：${group.name}`)}"></span>`
      : ''
    const titleText = [tab.url || tabTitle(tab), group ? `分组：${group.name}` : ''].filter(Boolean).join(' · ')
    return `<div class="tab${tab.active ? ' active' : ''}" role="tab" tabindex="0" aria-selected="${tab.active === true}" data-tab-key="${escapeHtml(tab.key)}" title="${escapeHtml(titleText)}">
    ${groupDot}
    <img class="tab-icon${favicon ? '' : ' placeholder'}" src="${escapeHtml(icon)}" alt="" draggable="false">
    <span class="tab-title">${escapeHtml(tabTitle(tab))}</span>
    <button class="tab-close" data-tab-close="${escapeHtml(tab.key)}" title="关闭标签页" aria-label="关闭标签页">×</button>
  </div>`
  }).join('')
  for (const icon of tabsEl.querySelectorAll('.tab-icon')) {
    icon.addEventListener('error', () => {
      if (icon.classList.contains('placeholder')) return
      icon.src = TAB_FALLBACK_ICON
      icon.classList.add('placeholder')
    })
  }
  for (const element of tabsEl.querySelectorAll('.tab')) {
    element.addEventListener('click', () => window.topbar.switchTab(element.dataset.tabKey))
    element.addEventListener('auxclick', (event) => {
      if (event.button !== 1) return
      event.preventDefault()
      window.topbar.closeTab(element.dataset.tabKey)
    })
    element.addEventListener('contextmenu', (event) => {
      event.preventDefault()
      event.stopPropagation()
      window.topbar.tabMenu(element.dataset.tabKey)
    })
    element.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        const items = [...tabsEl.querySelectorAll('.tab')]
        const next = items[items.indexOf(element) + (event.key === 'ArrowLeft' ? -1 : 1)]
        if (!next) return
        window.topbar.switchTab(next.dataset.tabKey)
        setTimeout(() => {
          const active = tabsEl.querySelector('.tab.active')
          active?.focus()
          active?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
        }, 80)
        return
      }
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
  revealActiveTab(tabsEl)
}

function revealActiveTab(container) {
  if (!container) return
  const active = container.querySelector('.tab.active')
  if (!active) return
  requestAnimationFrame(() => {
    if (active === container.lastElementChild) {
      container.scrollLeft = container.scrollWidth - container.clientWidth
    } else {
      active.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
  })
}

function enableWheelScroll(element) {
  element.addEventListener('wheel', (event) => {
    const max = element.scrollWidth - element.clientWidth
    if (max <= 0) return
    const delta = event.deltaY !== 0 ? event.deltaY : event.deltaX
    if (delta === 0) return
    event.preventDefault()
    element.scrollLeft = Math.max(0, Math.min(max, element.scrollLeft + delta))
  }, { passive: false })
}

window.topbar.onTabs(renderTabs)
window.topbar.tabs().then(result => renderTabs(result?.tabs ?? [])).catch(() => {})
newTabBtn.addEventListener('click', () => window.topbar.newTab())
enableWheelScroll(tabsEl)

const sessionTabsEl = document.getElementById('session-tabs')
const newSessionBtn = document.getElementById('new-session')

const toastEl = document.getElementById('toast')
let toastTimer
function showToast(text, { anchor = 'default' } = {}) {
  toastEl.textContent = text
  if (anchor === 'session') {
    const area = sessionTabsEl?.parentElement
    const rect = area?.getBoundingClientRect()
    if (rect && rect.width > 0) {
      toastEl.style.left = `${Math.round(rect.left + 5)}px`
      toastEl.style.right = 'auto'
    }
  } else {
    toastEl.style.left = ''
    toastEl.style.right = ''
  }
  toastEl.hidden = false
  requestAnimationFrame(() => toastEl.classList.add('show'))
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    toastEl.classList.remove('show')
    setTimeout(() => { toastEl.hidden = true }, 180)
  }, 1600)
}

window.topbar.onToast((payload) => {
  if (payload?.text) showToast(payload.text)
})

let sessionRenderKey = ''
let pendingSessionsData = null
let renamingSessionId = ''

function beginSessionRename(element) {
  if (renamingSessionId) return
  const id = element.dataset.sessionId
  if (!id) return
  const titleEl = element.querySelector('.tab-title')
  if (!titleEl) return
  renamingSessionId = id
  const original = titleEl.textContent
  const input = document.createElement('input')
  input.className = 'tab-rename'
  input.type = 'text'
  input.value = original
  input.spellcheck = false
  input.addEventListener('click', event => event.stopPropagation())
  input.addEventListener('dblclick', event => event.stopPropagation())
  titleEl.replaceWith(input)
  input.focus()
  input.select()
  let ended = false

  const finish = (rerenderPending) => {
    renamingSessionId = ''
    if (rerenderPending && pendingSessionsData) {
      const data = pendingSessionsData
      pendingSessionsData = null
      renderSessions(data)
    } else {
      pendingSessionsData = null
    }
  }

  const restore = () => {
    if (ended) return
    ended = true
    if (input.isConnected) {
      titleEl.textContent = original
      input.replaceWith(titleEl)
    }
    finish(true)
  }

  const commit = async () => {
    if (ended) return
    const value = input.value.trim()
    if (!value) {
      showToast('会话名称不能为空')
      input.focus()
      return
    }
    ended = true
    let committed = false
    try {
      if (value === original) {
        if (input.isConnected) input.replaceWith(titleEl)
        finish(true)
        committed = true
        return
      }
      const result = await window.topbar.renameSession(id, value)
      if (!result?.ok) {
        showToast(result?.error || '重命名失败')
        return
      }
      const nextTitle = result.title || value
      titleEl.textContent = nextTitle
      element.dataset.sessionTitle = nextTitle
      element.title = nextTitle
      if (input.isConnected) input.replaceWith(titleEl)
      finish(false)
      committed = true
    } catch {
      showToast('重命名失败')
    } finally {
      if (!committed) {
        ended = false
        restore()
      }
    }
  }

  input.addEventListener('keydown', (event) => {
    event.stopPropagation()
    if (event.key === 'Enter') {
      event.preventDefault()
      void commit()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      restore()
    }
  })
  input.addEventListener('blur', () => { if (!ended) void commit() })
}

function markSessionTabActive(id) {
  for (const element of sessionTabsEl.querySelectorAll('.tab')) {
    element.classList.toggle('active', element.dataset.sessionId === id)
  }
  revealActiveTab(sessionTabsEl)
}

function renderSessions(data) {
  if (renamingSessionId) {
    pendingSessionsData = data
    return
  }
  const sessions = Array.isArray(data?.sessions) ? data.sessions : []
  const currentId = String(data?.currentId ?? '')
  const currentTitle = String(data?.current ?? '')
  const nextKey = JSON.stringify([sessions.map(session => [String(session?.id ?? ''), String(session?.title ?? '')]), currentId, currentTitle])
  if (nextKey === sessionRenderKey) return
  sessionRenderKey = nextKey
  sessionTabsEl.innerHTML = sessions.map((session) => {
    const id = String(session?.id ?? '')
    const title = String(session?.title ?? '').trim() || '新会话'
    const active = id ? id === currentId : title === currentTitle
    return `<div class="tab${active ? ' active' : ''}" role="tab" tabindex="0" aria-selected="${active}" data-session-id="${escapeHtml(id)}" data-session-title="${escapeHtml(title)}" title="${escapeHtml(title)}">
      <span class="tab-title">${escapeHtml(title)}</span>
      ${id ? `<button class="tab-close" data-session-delete="${escapeHtml(id)}" data-session-title="${escapeHtml(title)}" title="删除会话" aria-label="删除会话">×</button>` : ''}
    </div>`
  }).join('')
  for (const element of sessionTabsEl.querySelectorAll('.tab')) {
    element.addEventListener('click', async (event) => {
      if (event.target.closest('input')) return
      if (element.classList.contains('active')) return
      try {
        const result = await window.topbar.switchSession(element.dataset.sessionId, element.dataset.sessionTitle)
        if (result?.ok) markSessionTabActive(element.dataset.sessionId)
        else element.title = result?.error ?? '切换会话失败'
      } catch {
        element.title = '切换会话失败'
      }
    })
    element.addEventListener('dblclick', (event) => {
      if (event.target.closest('button') || event.target.closest('input')) return
      beginSessionRename(element)
    })
    element.addEventListener('contextmenu', async (event) => {
      event.preventDefault()
      const id = element.dataset.sessionId
      if (!id) return
      try {
        const result = await window.topbar.copySessionId(id)
        showToast(result?.ok ? '已复制会话 ID' : (result?.error || '复制失败'), { anchor: 'session' })
      } catch {
        showToast('复制失败', { anchor: 'session' })
      }
    })
    element.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        const items = [...sessionTabsEl.querySelectorAll('.tab')]
        const next = items[items.indexOf(element) + (event.key === 'ArrowLeft' ? -1 : 1)]
        if (!next) return
        next.focus()
        window.topbar.switchSession(next.dataset.sessionId, next.dataset.sessionTitle).then((result) => {
          if (!result?.ok) return
          markSessionTabActive(next.dataset.sessionId)
          setTimeout(() => {
            const active = sessionTabsEl.querySelector('.tab.active')
            active?.focus()
            active?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
          }, 80)
        }).catch(() => {})
        return
      }
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        if (!element.classList.contains('active')) {
          window.topbar.switchSession(element.dataset.sessionId, element.dataset.sessionTitle).then((result) => {
            if (result?.ok) markSessionTabActive(element.dataset.sessionId)
          }).catch(() => {})
        }
      }
    })
  }
  for (const button of sessionTabsEl.querySelectorAll('[data-session-delete]')) {
    button.addEventListener('click', (event) => {
      event.stopPropagation()
      window.topbar.deleteSession(button.dataset.sessionDelete, button.dataset.sessionTitle).catch(() => {})
    })
  }
  revealActiveTab(sessionTabsEl)
}

window.topbar.onSessions(renderSessions)
window.topbar.sessions().then(renderSessions).catch(() => {})
newSessionBtn.addEventListener('click', async () => {
  if (newSessionBtn.disabled) return
  newSessionBtn.disabled = true
  try {
    const result = await window.topbar.newSession()
    if (!result?.ok) {
      showToast(result?.error || '新建会话失败')
      return
    }
    if (result.created === false) showToast('当前已是新会话')
  } catch {
    showToast('新建会话失败')
  } finally {
    newSessionBtn.disabled = false
  }
})
enableWheelScroll(sessionTabsEl)

const dshViewToggle = document.getElementById('dsh-view-toggle')
const dshViewToggleLabel = document.getElementById('dsh-view-toggle-label')
let dshViewState = { ready: false, mode: 'chat', available: false }
let aiPanelVisible = true

function updateDshViewVisibility() {
  dshViewToggle.hidden = !(aiPanelVisible && dshViewState.ready && dshViewState.available)
}

function applyDshViewState(next) {
  if (next && typeof next === 'object') {
    dshViewState = {
      ready: next.ready === true,
      mode: next.mode === 'trajectory' ? 'trajectory' : 'chat',
      available: next.available === true,
    }
  }
  const trajectory = dshViewState.mode === 'trajectory'
  dshViewToggleLabel.textContent = trajectory ? '会话' : '轨迹'
  dshViewToggle.title = trajectory ? '回到会话视图' : '查看执行轨迹'
  dshViewToggle.setAttribute('aria-label', dshViewToggle.title)
  updateDshViewVisibility()
}

dshViewToggle.addEventListener('click', async () => {
  if (dshViewToggle.disabled) return
  dshViewToggle.disabled = true
  try {
    const result = await window.topbar.toggleDshView()
    if (result?.state) applyDshViewState(result.state)
    if (!result?.ok) showToast(result?.error || '切换视图失败')
  } catch {
    showToast('切换视图失败')
  } finally {
    dshViewToggle.disabled = false
  }
})
window.topbar.onDshViewState(applyDshViewState)
window.topbar.dshViewState().then(applyDshViewState).catch(() => {})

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
function applyMetrics({ railWidth, centerWidth, aiPanelVisible: panelVisible, verticalTabs } = {}) {
  if (Number.isFinite(railWidth)) document.documentElement.style.setProperty('--rail-width', `${railWidth}px`)
  if (Number.isFinite(centerWidth)) document.documentElement.style.setProperty('--address-width', `${centerWidth}px`)
  if (typeof panelVisible === 'boolean') {
    aiPanelVisible = panelVisible
    document.body.classList.toggle('ai-panel-hidden', panelVisible === false)
    updateDshViewVisibility()
  }
  if (typeof verticalTabs === 'boolean') document.body.classList.toggle('vertical-tabs', verticalTabs)
  requestAnimationFrame(() => {
    revealActiveTab(tabsEl)
    revealActiveTab(sessionTabsEl)
  })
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
  try {
    const result = await window.topbar.navigate(value)
    if (result?.ok) {
      input.classList.remove('error')
      input.title = ''
      input.blur()
    } else {
      input.classList.add('error')
      input.title = result?.error ?? '无法打开该网址'
    }
  } catch {
    input.classList.add('error')
    input.title = '无法打开该网址'
  }
}

async function askAi() {
  const value = input.value.trim()
  if (!value) return
  input.disabled = true
  try {
    const result = await window.topbar.askAi(value)
    if (result?.ok) {
      input.value = ''
      input.classList.remove('error')
      input.title = ''
      input.blur()
    } else {
      input.classList.add('error')
      input.title = result?.error ?? '未能放入对话'
    }
  } catch {
    input.classList.add('error')
    input.title = '未能放入对话'
  } finally {
    input.disabled = false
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
    if (input.value.trim().startsWith('@')) {
      window.topbar.mention().then((result) => {
        if (result?.ok) {
          input.value = ''
          input.classList.remove('error')
        }
      }).catch(() => {})
      return
    }
    void navigate()
  }
  if (event.key === 'Escape') input.blur()
})
const commandBtn = document.getElementById('command')
commandBtn.addEventListener('click', () => {
  window.topbar.command(input.value).catch(() => { showToast('命令菜单打开失败') })
})
document.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    window.topbar.command(input.value).catch(() => { showToast('命令菜单打开失败') })
    return
  }
  if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'm') {
    event.preventDefault()
    window.topbar.openContextPanel('pages').catch(() => { showToast('打开标签选择失败') })
    return
  }
  if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'h') {
    event.preventDefault()
    window.topbar.openContextPanel('history').catch(() => { showToast('打开历史检索失败') })
    return
  }
  if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'v') {
    event.preventDefault()
    window.topbar.verifyCitations().catch(() => { showToast('出处校验失败') })
  }
})
back.addEventListener('click', () => window.topbar.back())
forward.addEventListener('click', () => window.topbar.forward())
reload.addEventListener('click', () => {
  if (state.loading) window.topbar.stop()
  else window.topbar.reload()
})
document.getElementById('win-min').addEventListener('click', () => window.topbar.minimize())
winMax.addEventListener('click', () => window.topbar.toggleMaximize())
document.getElementById('win-close').addEventListener('click', () => window.topbar.close())


