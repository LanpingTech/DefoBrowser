const tasksEl = document.getElementById('tasks')
const trailEl = document.getElementById('trail')
const citationReportEl = document.getElementById('citation-report')
const resultEl = document.getElementById('result')
const resultCount = document.getElementById('result-count')
const humanSection = document.getElementById('human-section')
const humansEl = document.getElementById('humans')
const verticalTabsSection = document.getElementById('vertical-tabs-section')
const humanTabsEl = document.getElementById('human-tabs')
const humanTabCount = document.getElementById('human-tab-count')
const humanCancelAll = document.getElementById('human-cancel-all')
const loginProfilesEl = document.getElementById('login-profiles')
const newLoginBtn = document.getElementById('new-login')
const loginModal = document.getElementById('login-modal')
const loginModalTitle = document.getElementById('login-modal-title')
const loginFormSite = document.getElementById('login-form-site')
const loginFormName = document.getElementById('login-form-name')
const loginFormUrl = document.getElementById('login-form-url')
const loginFormSave = document.getElementById('login-form-save')
const loginFormCancel = document.getElementById('login-form-cancel')
const loginImportChrome = document.getElementById('login-import-chrome')
const loginImportAll = document.getElementById('login-import-all')
const extensionPreviewBtn = document.getElementById('extension-preview')
const chromeImportModal = document.getElementById('chrome-import-modal')
const chromeImportDomains = document.getElementById('chrome-import-domains')
const chromeImportCancel = document.getElementById('chrome-import-cancel')
const chromeImportConfirm = document.getElementById('chrome-import-confirm')
const passwordCount = document.getElementById('password-count')
const passwordClear = document.getElementById('password-clear')
const passwordListEl = document.getElementById('password-vault')
const passwordImportChrome = document.getElementById('password-import-chrome')
const passwordImportEdge = document.getElementById('password-import-edge')
const approvalModal = document.getElementById('approval-modal')
const approvalTitle = document.getElementById('approval-title')
const approvalMessage = document.getElementById('approval-message')
const approvalDeny = document.getElementById('approval-deny')
const approvalOnce = document.getElementById('approval-once')
const approvalAlways = document.getElementById('approval-always')
const approvalGlobal = document.getElementById('approval-global')
const toggleSelectionBtn = document.getElementById('toggle-selection')
const toggleAiPanelBtn = document.getElementById('toggle-ai-panel')
const toggleVerticalTabsBtn = document.getElementById('toggle-vertical-tabs')
const toggleDeepIndexBtn = document.getElementById('toggle-deep-index')
const toggleModelPinpointBtn = document.getElementById('toggle-model-pinpoint')
const clearDeepIndexBtn = document.getElementById('clear-deep-index')
const workspacesEl = document.getElementById('workspaces')
const workspaceCount = document.getElementById('workspace-count')
const workspaceAddBtn = document.getElementById('workspace-add')
const workspaceAssign = document.getElementById('workspace-assign')
const workspaceModal = document.getElementById('workspace-modal')
const workspaceNameInput = document.getElementById('workspace-name')
const workspaceCreateBtn = document.getElementById('workspace-create')
const workspaceCancelBtn = document.getElementById('workspace-cancel')
const workspaceRenameBtn = document.getElementById('workspace-rename')
const workspaceRemoveBtn = document.getElementById('workspace-remove')
const workspaceClearEmptyBtn = document.getElementById('workspace-clear-empty')
const workspaceModalTitle = document.getElementById('workspace-modal-title')
let workspaceEditingId = ''
const tabgroupsEl = document.getElementById('tabgroups')
const tabgroupCount = document.getElementById('tabgroup-count')
const tabgroupAddBtn = document.getElementById('tabgroup-add')
const tabgroupAutoBtn = document.getElementById('tabgroup-auto')
const tabgroupUndoBtn = document.getElementById('tabgroup-undo')
const tabgroupClearEmptyBtn = document.getElementById('tabgroup-clear-empty')
const tabgroupModal = document.getElementById('tabgroup-modal')
const tabgroupModalTitle = document.getElementById('tabgroup-modal-title')
const tabgroupNameInput = document.getElementById('tabgroup-name')
const tabgroupColorsEl = document.getElementById('tabgroup-colors')
const tabgroupSaveBtn = document.getElementById('tabgroup-save')
const tabgroupCancelBtn = document.getElementById('tabgroup-cancel')
const bookmarksEl = document.getElementById('bookmarks')
const bookmarkCount = document.getElementById('bookmark-count')
const bookmarkClear = document.getElementById('bookmark-clear')
const bookmarkImportBtn = document.getElementById('bookmark-import')
const historyImportBtn = document.getElementById('history-import')
const bookmarkMoreBtn = document.getElementById('bookmark-more')
const agentAccessStatus = document.getElementById('agent-access-status')
const agentAccessToggle = document.getElementById('agent-access-toggle')
const agentInstallSkill = document.getElementById('agent-install-skill')
const agentCopyMcp = document.getElementById('agent-copy-mcp')
const agentClearApprovals = document.getElementById('agent-clear-approvals')
const agentPolicyBtn = document.getElementById('agent-policy')
const agentAuditEl = document.getElementById('agent-audit')
const agentAuditClear = document.getElementById('agent-audit-clear')
const agentAuditSite = document.getElementById('agent-audit-site')
const agentAuditCategory = document.getElementById('agent-audit-category')
const agentAuditResult = document.getElementById('agent-audit-result')
const agentAuditExportCsv = document.getElementById('agent-audit-export-csv')
const agentAuditExportJson = document.getElementById('agent-audit-export-json')
const dataFlowSummaryEl = document.getElementById('data-flow-summary')
const dataFlowListEl = document.getElementById('data-flow-list')
const dataFlowCountEl = document.getElementById('data-flow-count')
const dataFlowExportBtn = document.getElementById('data-flow-export')
const dataFlowClearBtn = document.getElementById('data-flow-clear')
const policyModal = document.getElementById('policy-modal')
const policyDefaultsEl = document.getElementById('policy-defaults')
const policySitesEl = document.getElementById('policy-sites')
const policySiteInput = document.getElementById('policy-site-input')
const policyCategorySelect = document.getElementById('policy-category-select')
const policyLevelSelect = document.getElementById('policy-level-select')
const policyAddBtn = document.getElementById('policy-add-btn')
const policyResetBtn = document.getElementById('policy-reset')
const policyCloseBtn = document.getElementById('policy-close')
const POLICY_CATEGORY_TEXT = { read: '读取', navigate: '导航', interact: '交互', execute: '脚本', download: '下载', upload: '上传' }
const POLICY_LEVEL_TEXT = { allow: '允许', ask: '询问', block: '禁止' }
const workflowsEl = document.getElementById('workflows')
const workflowCount = document.getElementById('workflow-count')
const refreshWorkflowsBtn = document.getElementById('refresh-workflows')
const workflowImportBtn = document.getElementById('workflow-import')
const siteToolkitsEl = document.getElementById('site-toolkits')
const siteToolkitCount = document.getElementById('site-toolkit-count')
const refreshSiteToolkitsBtn = document.getElementById('refresh-site-toolkits')
const siteToolkitImportBtn = document.getElementById('site-toolkit-import')
const workflowClearUnscheduledBtn = document.getElementById('workflow-clear-unscheduled')
const scheduleModal = document.getElementById('schedule-modal')
const scheduleNameEl = document.getElementById('schedule-name')
const scheduleMode = document.getElementById('schedule-mode')
const scheduleInterval = document.getElementById('schedule-interval')
const scheduleIntervalRow = document.getElementById('schedule-interval-row')
const scheduleTime = document.getElementById('schedule-time')
const scheduleTimeRow = document.getElementById('schedule-time-row')
const scheduleSaveBtn = document.getElementById('schedule-save')
const scheduleCancelBtn = document.getElementById('schedule-cancel')
let workflowSchedules = []
let scheduleWorkflowName = ''
const runningWorkflows = new Set()
const statusText = document.getElementById('status-text')
const dot = document.getElementById('dot')
const taskCount = document.getElementById('task-count')
const taskClearFinished = document.getElementById('task-clear-finished')
const modelSelect = document.getElementById('model-select')
const modelRefreshBtn = document.getElementById('model-refresh')
const modelNote = document.getElementById('model-note')
const trailCount = document.getElementById('trail-count')
const artifactsEl = document.getElementById('artifacts')
const artifactCount = document.getElementById('artifact-count')
const artifactClear = document.getElementById('artifact-clear')
const trashEl = document.getElementById('trash')
const trashCount = document.getElementById('trash-count')
const trashClear = document.getElementById('trash-clear')
const diagSummary = document.getElementById('diag-summary')
const diagWorker = document.getElementById('diag-worker')
const diagEvents = document.getElementById('diag-events')
const diagLevel = document.getElementById('diag-level')
const diagRefresh = document.getElementById('diag-refresh')
const diagExport = document.getElementById('diag-export')
const refreshArtifactsBtn = document.getElementById('refresh-artifacts')
const downloadsEl = document.getElementById('downloads')
const downloadCount = document.getElementById('download-count')
const downloadClear = document.getElementById('download-clear')
const artifactSearch = document.getElementById('artifact-search')
const artifactKind = document.getElementById('artifact-kind')
const artifactTime = document.getElementById('artifact-time')
const artifactTag = document.getElementById('artifact-tag')
const artifactMetaModal = document.getElementById('artifact-meta-modal')
const artifactMetaTags = document.getElementById('artifact-meta-tags')
const artifactMetaNote = document.getElementById('artifact-meta-note')
const artifactMetaArchive = document.getElementById('artifact-meta-archive')
const artifactMetaCancel = document.getElementById('artifact-meta-cancel')
const artifactMetaSave = document.getElementById('artifact-meta-save')
const replayModal = document.getElementById('replay-modal')
const replayTaskSelect = document.getElementById('replay-task')
const replayShot = document.getElementById('replay-shot')
const replayEmpty = document.getElementById('replay-empty')
const replayMeta = document.getElementById('replay-meta')
const replayPrevBtn = document.getElementById('replay-prev')
const replayNextBtn = document.getElementById('replay-next')
const replayPlayBtn = document.getElementById('replay-play')
const replayCloseBtn = document.getElementById('replay-close')
const mainEl = document.querySelector('main')
const scrollHint = document.getElementById('scroll-hint')
const unifiedResultsEl = document.getElementById('unified-results')
const aiIntro = document.getElementById('ai-intro')
const aiIntroClose = document.getElementById('ai-intro-close')
const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')

function updateScrollHint() {
  if (!mainEl || !scrollHint) return
  // 折叠后可能只剩十几像素溢出；这种量级不值得弹提示，按“无需滚动”处理。
  scrollHint.hidden = mainEl.scrollHeight - mainEl.scrollTop - mainEl.clientHeight <= 24
}
scrollHint.addEventListener('click', () => {
  mainEl.scrollBy({ top: Math.max(80, Math.round(mainEl.clientHeight * 0.75)), behavior: reducedMotion?.matches ? 'auto' : 'smooth' })
})
mainEl.addEventListener('scroll', updateScrollHint)
window.addEventListener('resize', updateScrollHint)
if (typeof ResizeObserver !== 'undefined') new ResizeObserver(updateScrollHint).observe(mainEl)
new MutationObserver(updateScrollHint).observe(mainEl, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class'] })

const modalEl = document.getElementById('rail-modal')
const modalTitleEl = document.getElementById('rail-modal-title')
const modalMessageEl = document.getElementById('rail-modal-message')
const modalOk = document.getElementById('rail-modal-ok')
const modalCancel = document.getElementById('rail-modal-cancel')
const modalExtra = document.getElementById('rail-modal-extra')
const modalQueue = []
let modalActive
let modalPreviousFocus

function cleanUIText(value) {
  return String(value ?? '')
    .replace(/dsh-workbench/gi, '应用')
    .replace(/dsh/gi, '服务')
    .replace(/electron/gi, '应用')
}

function showModal({ title = '提示', message = '', okText = '确定', cancelText, danger = false, extraText, extraValue }) {
  return new Promise((resolve) => {
    modalQueue.push({ title, message, okText, cancelText, danger, extraText, extraValue, resolve })
    showNextModal()
  })
}

function showNextModal() {
  if (modalActive || modalQueue.length === 0) return
  modalActive = modalQueue.shift()
  modalTitleEl.textContent = cleanUIText(modalActive.title)
  modalMessageEl.textContent = cleanUIText(modalActive.message)
  modalOk.textContent = modalActive.okText
  modalOk.className = 'modal-btn ' + (modalActive.danger ? 'danger' : 'primary')
  modalCancel.hidden = modalActive.cancelText === undefined
  if (modalActive.cancelText !== undefined) modalCancel.textContent = modalActive.cancelText
  if (modalExtra) {
    modalExtra.hidden = !modalActive.extraText
    if (modalActive.extraText) modalExtra.textContent = modalActive.extraText
  }
  modalPreviousFocus = document.activeElement
  modalEl.hidden = false
  ;(modalActive.cancelText === undefined ? modalOk : modalCancel).focus()
}

function closeModal(value) {
  if (modalEl.hidden || !modalActive) return
  modalEl.hidden = true
  const active = modalActive
  modalActive = undefined
  modalPreviousFocus?.focus?.()
  active.resolve(value)
  showNextModal()
}

function showAlert(message, title = '提示') {
  return showModal({ title, message, okText: '知道了' })
}

function showConfirm(message, { title = '请确认', okText = '确定', danger = false } = {}) {
  return showModal({ title, message, okText, cancelText: '取消', danger })
}

async function showPlanChoice(count) {
  const value = await showModal({
    title: '发现同名方案',
    message: `有 ${count} 个方案与本机同名。覆盖会替换现有方案，改名导入会保留两份，跳过则不导入重名项。`,
    okText: '覆盖',
    cancelText: '跳过',
    extraText: '改名导入',
    extraValue: 'rename',
    danger: true,
  })
  if (value === true) return 'overwrite'
  if (value === 'rename') return 'rename'
  return 'skip'
}

async function exportPlan(payload, label) {
  const result = await window.workbench.exportPlan(payload)
  if (result?.canceled) return
  if (!result?.ok) {
    await showAlert(result?.error ?? '导出方案失败', '导出方案')
    return
  }
  flashStatus(`已导出 ${result.count} 个方案`)
  await showAlert(`已导出「${label}」到\n${result.path}`, '导出方案')
}

async function importPlans() {
  const picked = await window.workbench.pickPlanImport()
  if (picked?.canceled) return
  if (!picked?.ok) {
    await showAlert(picked?.error ?? '导入方案失败', '导入方案')
    return
  }
  const strategy = picked.conflicts > 0 ? await showPlanChoice(picked.conflicts) : 'rename'
  const result = await window.workbench.applyPlanImport({ importId: picked.importId, strategy })
  if (!result?.ok) {
    await showAlert(result?.error ?? '导入方案失败', '导入方案')
    return
  }
  await refreshWorkflows()
  await refreshSiteToolkits()
  await refreshSchedules()
  flashStatus(`导入完成：新增 ${result.imported} · 覆盖 ${result.overwritten} · 改名 ${result.renamed} · 跳过 ${result.skipped}`)
  await showAlert(`导入完成\n新增 ${result.imported} · 覆盖 ${result.overwritten} · 改名 ${result.renamed} · 跳过 ${result.skipped}`, '导入方案')
}

modalOk.addEventListener('click', () => closeModal(true))
modalCancel.addEventListener('click', () => closeModal(false))
modalExtra?.addEventListener('click', () => closeModal(modalActive?.extraValue))
modalEl.addEventListener('click', (event) => {
  if (event.target === modalEl) closeModal(false)
})
document.addEventListener('keydown', (event) => {
  if (modalEl.hidden) return
  if (event.key === 'Escape') {
    event.stopPropagation()
    closeModal(false)
  }
}, true)

function topOpenDialog() {
  const dialogs = [...document.querySelectorAll('.modal-backdrop')].filter(element => !element.hidden)
  return dialogs[dialogs.length - 1]
}

function focusableIn(dialog) {
  return [...dialog.querySelectorAll('button, input, select, textarea, [tabindex]')]
    .filter(element => !element.disabled && !element.hidden && element.tabIndex !== -1 && element.getClientRects().length > 0)
}

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Tab') return
  const dialog = topOpenDialog()
  if (!dialog) return
  const focusables = focusableIn(dialog)
  if (focusables.length === 0) return
  const first = focusables[0]
  const last = focusables[focusables.length - 1]
  const active = document.activeElement
  if (!dialog.contains(active)) {
    event.preventDefault()
    ;(event.shiftKey ? last : first).focus()
    return
  }
  if (event.shiftKey && active === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && active === last) {
    event.preventDefault()
    first.focus()
  }
}, true)

let currentTasks = []
let bookmarkItems = []
let bookmarkLimit = 80
let bookmarkSearchMode = false
let uiSettingsState = { selectionEntry: true, aiPanel: true, railVisible: true, modelPinpoint: false }
let workspaceState = { activeId: 'default', items: [] }
let tabGroupState = { workspaceId: 'default', groups: [] }
let tabGroupRenderKey = ''
const collapsedTabGroups = new Set()
let tabGroupEditingId = ''
// 与 electron/tab-groups.js 的 TAB_GROUP_COLORS 保持一致（tests/tab-groups.test.mjs 会校验）。
const TAB_GROUP_COLORS = ['#2f6fdf', '#1f9d55', '#b7791f', '#d64545', '#7c3aed', '#0e7490']
let tabGroupSelectedColor = TAB_GROUP_COLORS[0]
let trailEntries = []
let latestResult = null
const humans = new Map()
let hostStatusText = '正在启动…'
let statusFlashTimer

function setUpdatingStatus(text) {
  clearTimeout(statusFlashTimer)
  statusFlashTimer = undefined
  statusText.textContent = text
}

function flashStatus(text, ms = 4000) {
  statusText.textContent = text
  clearTimeout(statusFlashTimer)
  statusFlashTimer = setTimeout(() => {
    statusFlashTimer = undefined
    statusText.textContent = hostStatusText
  }, ms)
}

const STATUS_LABEL = {
  idle: '空闲',
  running: '执行中',
  'waiting-user': '等待人工',
  failed: '失败',
  pending: '待执行',
  queued: '排队中',
  completed: '已完成',
}

const ACTION_LABELS = {
  'waiting for human login/verification': '等待人工登录/验证',
  'human completed; resuming': '人工完成，正在恢复',
  'waiting for user': '等待用户',
  'human took control': '已人工接管',
  'agent resumed': 'Agent 已恢复',
  'open page': '打开页面',
  'execute': '执行页面操作',
  'reload page': '刷新页面',
  'go back': '后退',
  'go forward': '前进',
  'prompt-injection': '可疑指令检测',
  pinpoint: '人工指认元素',
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function timeOf(iso) {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleTimeString('zh-CN', { hour12: false })
}

function tabLabel(tab) {
  if (tab.url) {
    try {
      const url = new URL(tab.url)
      const path = `${url.pathname}${url.search}`.replace(/\/$/, '').slice(0, 28)
      return `${url.hostname}${path}`
    } catch {}
  }
  return tab.label || '页面'
}

const TODO_STATUS_TEXT = { done: '完成', current: '当前', next: '下一步', failed: '失败', pending: '待处理' }
const TODO_MARK = { done: '✓', current: '▶', next: '→', failed: '×', pending: '·' }

function taskTodosHtml(task) {
  const todos = Array.isArray(task?.todos) ? task.todos.slice(0, 12) : []
  if (todos.length === 0) return ''
  let done = 0
  let failed = 0
  let current
  let next
  for (const todo of todos) {
    if (todo.status === 'done') done += 1
    else if (todo.status === 'failed') failed += 1
    else if (todo.status === 'current' && !current) current = todo
    else if ((todo.status === 'next' || todo.status === 'pending') && !next) next = todo
  }
  const head = [`已用 ${done + failed}/${todos.length}`]
  if (current) head.push(`当前：${current.text}`)
  else if (next) head.push(`下一步：${next.text}`)
  const items = todos.map((todo, index) => {
    const status = ['done', 'current', 'next', 'failed', 'pending'].includes(todo.status) ? todo.status : 'pending'
    const step = Number(todo.step) || index + 1
    const title = `${TODO_STATUS_TEXT[status]}：${todo.text}`
    return `<button class="task-todo ${status}" data-todo-task="${escapeHtml(task.key)}" data-todo-step="${step}" data-todo-index="${index}" title="${escapeHtml(title)}"><span class="todo-mark">${TODO_MARK[status]}</span><span class="todo-text">${escapeHtml(todo.text)}</span></button>`
  }).join('')
  return `<div class="task-todos"><div class="task-todos-head" title="${escapeHtml(head.join(' · '))}">${escapeHtml(head.join(' · '))}</div>${items}</div>`
}

function renderHumanTabs(tasks) {
  const workspaceId = workspaceState.activeId || 'default'
  const tabs = (Array.isArray(tasks) ? tasks : [])
    .filter(task => task.kind === 'human' && (task.workspaceId || 'default') === workspaceId)
  if (humanTabCount) humanTabCount.textContent = String(tabs.length)
  if (!humanTabsEl) return
  if (tabs.length === 0) {
    humanTabsEl.innerHTML = '<div class="empty">暂无打开的标签</div>'
    return
  }
  humanTabsEl.innerHTML = tabs.map(task => {
    const url = String(task.url || '')
    let host = ''
    try { host = new URL(url).hostname } catch {}
    return `<div class="human-tab-row${task.active ? ' active' : ''}">
      <button class="human-tab-main" data-human-tab-key="${escapeHtml(task.key)}" title="${escapeHtml(url || task.label || '')}">
        <span class="human-tab-title">${escapeHtml(task.label || host || '页面')}</span>
        <span class="human-tab-url">${escapeHtml(host || url)}</span>
      </button>
      <button class="human-tab-close row-remove" data-human-tab-close="${escapeHtml(task.key)}" title="关闭标签" aria-label="关闭标签">×</button>
    </div>`
  }).join('')
}

humanTabsEl?.addEventListener('click', async (event) => {
  const close = event.target.closest('[data-human-tab-close]')
  if (close) {
    event.stopPropagation()
    const result = await window.workbench.closeHumanTab(close.dataset.humanTabClose)
    if (!result?.ok) await showAlert(result?.error ?? '关闭标签失败', '关闭标签')
    return
  }
  const main = event.target.closest('[data-human-tab-key]')
  if (main) window.workbench.switchTask(main.dataset.humanTabKey)
})

function renderTasks(tasks) {
  currentTasks = Array.isArray(tasks) ? tasks : []
  renderHumanTabs(currentTasks)
  const agentTasks = currentTasks.filter(task => task.kind !== 'human')
  taskCount.textContent = String(agentTasks.length)
  if (taskClearFinished) {
    taskClearFinished.hidden = !agentTasks.some(task => task.dismissable !== false)
  }
  if (agentTasks.length === 0) {
    tasksEl.innerHTML = '<div class="empty">暂无任务<button class="empty-action" data-empty-action="focus-chat">在右侧发起任务</button></div>'
    return
  }
  tasksEl.innerHTML = agentTasks.map((task) => {
    const status = task.status ?? 'idle'
    const paused = task.paused === true
    const badgeClass = paused || status === 'waiting-user' ? 'waiting-user' : status
    const badge = paused ? '已暂停' : (STATUS_LABEL[status] ?? status)
    const action = ACTION_LABELS[task.latestAction] ?? task.latestAction
    const meta = [action, task.error].filter(Boolean).join(' · ') || '等待下一步'
    const control = !paused && task.control === 'human'
      ? '<span class="task-flags"><span class="badge human">人工接管</span></span>'
      : ''
    const tabs = Array.isArray(task.tabsInfo) ? task.tabsInfo : []
    const shownTabs = tabs.slice(0, 3)
    const tabsHtml = shownTabs.length > 0
      ? `<div class="task-tabs">${shownTabs.map(tab => `<button class="task-tab${tab.active ? ' active' : ''}" data-tab-key="${escapeHtml(task.key)}" data-tab-id="${escapeHtml(tab.id)}" title="${escapeHtml(tab.url || tabLabel(tab))}">${escapeHtml(tabLabel(tab))}</button>`).join('')}${tabs.length > shownTabs.length ? `<span class="task-tab-more">+${tabs.length - shownTabs.length}</span>` : ''}</div>`
      : ''
    const todosHtml = taskTodosHtml(task)
    const canPause = ['idle', 'running', 'waiting-user', 'pending', 'queued'].includes(status)
    const actions = `<div class="task-actions">
      <button data-task-promote="${escapeHtml(task.key)}" title="把当前页面保留为我的浏览标签">保留为我的标签</button>
      ${canPause ? `<button data-task-pause="${escapeHtml(task.key)}" title="${paused ? '把控制权交回 Agent' : '暂停 Agent 并把页面交还给你'}">${paused ? '继续' : '暂停'}</button>` : ''}
      <button data-task-stop="${escapeHtml(task.key)}" title="停止当前页面的加载">停止</button>
    </div>`
    return `<div class="task-row">
      <button class="task${task.active ? ' active' : ''}" data-key="${escapeHtml(task.key)}">
        <span class="task-head">
          <span class="title">${escapeHtml(task.label || task.key)}</span>
          <span class="badge ${escapeHtml(badgeClass)}">${escapeHtml(badge)}</span>
        </span>
        <span class="meta">${escapeHtml(meta)}</span>
        ${control}
      </button>
      ${todosHtml}
      ${tabsHtml}
      ${actions}
      <button class="task-close row-remove" data-close-task="${escapeHtml(task.key)}" title="移除任务">×</button>
    </div>`
  }).join('')
  for (const button of tasksEl.querySelectorAll('.task')) {
    button.addEventListener('click', () => window.workbench.switchTask(button.dataset.key))
  }
  for (const button of tasksEl.querySelectorAll('[data-tab-id]')) {
    button.addEventListener('click', (event) => {
      event.stopPropagation()
      window.workbench.switchTaskTab(button.dataset.tabKey, button.dataset.tabId)
    })
  }
  for (const button of tasksEl.querySelectorAll('[data-task-promote]')) {
    button.addEventListener('click', async (event) => {
      event.stopPropagation()
      button.disabled = true
      const result = await window.workbench.promoteTask(button.dataset.taskPromote)
      button.disabled = false
      if (!result?.ok) await showAlert(result?.error ?? '保留页面失败', '保留为我的标签')
    })
  }
  for (const button of tasksEl.querySelectorAll('[data-task-stop]')) {
    button.addEventListener('click', async (event) => {
      event.stopPropagation()
      const result = await window.workbench.stopTask(button.dataset.taskStop)
      if (!result?.ok) await showAlert(result?.error ?? '停止失败', '停止')
    })
  }
  for (const button of tasksEl.querySelectorAll('[data-task-pause]')) {
    button.addEventListener('click', async (event) => {
      event.stopPropagation()
      const key = button.dataset.taskPause
      const task = currentTasks.find(item => item.key === key)
      if (!task) return
      button.disabled = true
      const result = await window.workbench.pauseTask(key, !task.paused)
      button.disabled = false
      if (!result?.ok) await showAlert(result?.error ?? '暂停失败', '暂停')
    })
  }
  for (const button of tasksEl.querySelectorAll('[data-close-task]')) {
    button.addEventListener('click', async (event) => {
      event.stopPropagation()
      const key = button.dataset.closeTask
      const task = currentTasks.find(item => item.key === key)
      if (!task) return
      if (task.dismissable === false) {
        await showAlert('任务仍在执行，暂不能移除。', '无法移除')
        return
      }
      if (!(await showConfirm('移除该任务记录并关闭其页面？', { title: '移除任务', okText: '移除' }))) return
      const result = await window.workbench.dismissTask(key)
      if (!result?.ok) await showAlert(result?.error ?? '移除任务失败', '移除失败')
    })
  }
  for (const button of tasksEl.querySelectorAll('[data-todo-step]')) {
    button.addEventListener('click', async (event) => {
      event.stopPropagation()
      const taskKey = button.dataset.todoTask
      const step = Number(button.dataset.todoStep)
      const task = currentTasks.find(item => item.key === taskKey)
      const todo = task?.todos?.[Number(button.dataset.todoIndex)]
      let match = trailEntries.find(item => item.taskKey === taskKey && Number(item.entry?.step) === step)
      if (!match) {
        try {
          const result = await window.workbench.trailSteps()
          const full = Array.isArray(result?.steps) ? result.steps : []
          const hit = full.find(item => item.taskKey === taskKey && Number(item.entry?.step ?? item.step) === step)
          if (hit) match = { entry: hit.entry ?? hit, taskKey }
        } catch {}
      }
      if (!match) {
        await showAlert(`步骤「${todo?.text ?? ''}」还没有可回放的轨迹。`, `步骤 #${step}`)
        return
      }
      const entry = match.entry ?? {}
      const lines = [`${entry.action ?? '动作'}${entry.ok === false ? '（失败）' : ''}`]
      if (entry.params && typeof entry.params === 'object') {
        const params = Object.entries(entry.params).slice(0, 6)
          .map(([key, value]) => `${key}=${typeof value === 'object' ? JSON.stringify(value) : String(value)}`)
        lines.push(params.join('\n') || '（无参数）')
      } else {
        lines.push('（无参数）')
      }
      if (typeof entry.screenshot === 'string' && entry.screenshot) {
        void window.workbench.openArtifact(entry.screenshot)
        lines.push('已打开步骤截图。')
      }
      await showAlert(lines.join('\n'), `步骤 #${step}`)
    })
  }
}

taskClearFinished?.addEventListener('click', async () => {
  if (!(await showConfirm('清理所有已完成/空闲的智能体任务？执行中的任务不会受影响。', { title: '清理已完成任务', okText: '清理', danger: true }))) return
  const result = await window.workbench.dismissFinishedTasks()
  if (!result?.ok) {
    await showAlert(result?.error ?? '清理失败', '清理已完成任务')
    return
  }
  flashStatus(`已清理 ${result.dismissed} 个任务`)
})

tasksEl.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-empty-action="focus-chat"]')
  if (!button) return
  button.disabled = true
  const result = await window.workbench.focusChat()
  button.disabled = false
  if (!result?.ok) await showAlert(result?.error ?? '对话面板尚未就绪', '发起任务')
})

let modelState = { ok: false, sessionId: '', current: null, catalog: { groups: [], failures: [], empty: true }, message: '' }
let modelOptions = new Map()
let modelLoading = false
let modelRetryTimer
let modelSessionId = ''

function modelSelectionText(state) {
  if (!state?.ok) return '模型服务尚未就绪'
  if (!state?.sessionId) return '打开智能体会话后可切换模型'
  if (state?.catalog?.empty) return '暂无可用模型，请先在设置中配置提供商'
  if (state?.message) return state.message
  return state?.source === 'saved' ? '已为当前会话记住选择' : ''
}

function renderModelPicker() {
  if (!modelSelect) return
  modelSelect.textContent = ''
  modelOptions = new Map()
  const groups = Array.isArray(modelState?.catalog?.groups) ? modelState.catalog.groups : []
  for (const group of groups) {
    const optgroup = document.createElement('optgroup')
    optgroup.label = group.name || group.id
    for (const model of group.models ?? []) {
      const option = document.createElement('option')
      const value = JSON.stringify([group.id, model.id])
      option.value = value
      option.textContent = model.name || model.id
      modelOptions.set(value, { provider: group.id, model: model.id })
      optgroup.append(option)
    }
    modelSelect.append(optgroup)
  }
  const current = modelState?.current
  const currentValue = current ? JSON.stringify([current.provider, current.model]) : ''
  if (currentValue && modelOptions.has(currentValue)) modelSelect.value = currentValue
  if (modelOptions.size === 0) {
    const option = document.createElement('option')
    option.value = ''
    option.textContent = modelState?.catalog?.empty ? '暂无可用模型' : '模型列表未就绪'
    modelSelect.append(option)
  }
  modelSelect.disabled = !(modelState?.ok && modelState?.sessionId && modelOptions.size > 0)
  const note = modelSelectionText(modelState)
  modelNote.textContent = note
  modelNote.hidden = !note
  if (modelRefreshBtn) modelRefreshBtn.disabled = modelLoading
}

async function refreshModelOptions(retries = 8) {
  if (!modelSelect || modelLoading) return
  modelLoading = true
  if (modelRefreshBtn) modelRefreshBtn.disabled = true
  try {
    const result = await window.workbench.modelOptions()
    modelState = result?.ok
      ? result
      : { ...modelState, ok: false, message: result?.error ?? '读取模型列表失败' }
    renderModelPicker()
    if (!result?.ok && retries > 0 && /就绪|加载|ECONN|socket/i.test(result?.error ?? '')) {
      clearTimeout(modelRetryTimer)
      modelRetryTimer = setTimeout(() => { void refreshModelOptions(retries - 1) }, 1200)
    }
  } catch (error) {
    modelState = { ...modelState, ok: false, message: String(error?.message || error) }
    renderModelPicker()
  } finally {
    modelLoading = false
    if (modelRefreshBtn) modelRefreshBtn.disabled = false
  }
}

modelSelect?.addEventListener('change', async () => {
  const picked = modelOptions.get(modelSelect.value)
  if (!picked) return
  modelSelect.disabled = true
  try {
    const result = await window.workbench.selectModel(picked)
    if (!result?.ok) {
      await showAlert(result?.error ?? '切换模型失败', '切换模型')
      await refreshModelOptions(0)
      return
    }
    modelState = result
    renderModelPicker()
    flashStatus(`已切换模型：${picked.model}`)
  } catch (error) {
    await showAlert(String(error?.message || error), '切换模型')
    await refreshModelOptions(0)
  }
})

modelRefreshBtn?.addEventListener('click', () => { void refreshModelOptions(1) })

let loginSites = []
let workflows = []
let siteToolkits = []
let loginEditing

async function refreshLoginProfiles(attempt = 0) {
  try {
    const data = await window.workbench.loginProfiles()
    if (!data?.ok) return
    loginSites = Array.isArray(data.sites) ? data.sites : []
    renderLoginProfiles()
    void refreshLoginHealth()
  } catch {
    if (attempt < 12) setTimeout(() => { void refreshLoginProfiles(attempt + 1) }, 300)
  }
}

let loginHealth = {}

async function refreshLoginHealth() {
  try {
    const data = await window.workbench.loginHealth()
    if (!data?.ok) return
    loginHealth = data.health ?? {}
    renderLoginProfiles()
  } catch {}
}

function renderLoginProfiles() {
  if (!loginProfilesEl) return
  if (loginSites.length === 0) {
    loginProfilesEl.innerHTML = '<div class="empty">暂无登录账号</div>'
    return
  }
  loginProfilesEl.innerHTML = loginSites.map(group => {
    const accounts = Array.isArray(group.accounts) ? group.accounts : []
    return `<div class="login-site">
      <div class="login-site-head">
        <span class="login-site-name">${escapeHtml(group.site)}</span>
        <button class="section-action" data-login-remove-site="${escapeHtml(group.site)}" title="删除该站点全部账号并清除登录态">删除全部账号</button>
      </div>
      ${accounts.map(account => {
        const active = account.id === group.activeId
        const health = loginHealth[account.id]
        return `<div class="login-row${active ? ' active' : ''}">
          <button class="login-main" data-login-site="${escapeHtml(group.site)}" data-login-id="${escapeHtml(account.id)}" title="设为当前账号">${escapeHtml(account.name)}</button>
          ${active ? '<span class="badge">当前</span>' : ''}
          ${health && health.cookies === 0 ? '<span class="badge warn" title="该账号分区暂无可用的 Cookie">无 Cookie</span>' : ''}
          <div class="login-actions">
            <button data-login-open data-login-site="${escapeHtml(group.site)}" data-login-id="${escapeHtml(account.id)}">登录</button>
            <button data-login-edit data-login-site="${escapeHtml(group.site)}" data-login-id="${escapeHtml(account.id)}">编辑</button>
            <button data-login-clear data-login-site="${escapeHtml(group.site)}" data-login-id="${escapeHtml(account.id)}">清除</button>
            <button class="row-remove" data-login-remove data-login-site="${escapeHtml(group.site)}" data-login-id="${escapeHtml(account.id)}" title="删除账号">×</button>
          </div>
        </div>`
      }).join('')}
    </div>`
  }).join('')
}

function openLoginEditor(account) {
  loginEditing = account ? { site: account.site, id: account.id } : undefined
  loginModalTitle.textContent = account ? '编辑登录账号' : '添加登录账号'
  loginFormSite.value = account?.site ?? (loginSites[0]?.site ?? '')
  loginFormSite.disabled = Boolean(account)
  loginFormName.value = account?.name ?? ''
  loginFormUrl.value = account?.loginUrl ?? ''
  loginImportChrome.hidden = !account
  loginModal.hidden = false
  ;(account ? loginFormName : loginFormSite).focus()
}

function closeLoginEditor() {
  loginModal.hidden = true
  loginImportChrome.hidden = true
  loginEditing = undefined
}

loginProfilesEl?.addEventListener('click', async (event) => {
  const action = event.target.closest('[data-login-open], [data-login-edit], [data-login-clear], [data-login-remove], [data-login-site]')
  if (!action) return
  const site = action.dataset.loginSite
  const id = action.dataset.loginId
  const group = loginSites.find(item => item.site === site)
  const account = group?.accounts.find(item => item.id === id)
  if (!site || !id || !account) return
  if (action.matches('[data-login-open]')) {
    const result = await window.workbench.openLoginProfile(site, id)
    if (!result?.ok) await showAlert(result?.error ?? '打开登录页失败', '打开失败')
    await refreshLoginProfiles()
    return
  }
  if (action.matches('[data-login-edit]')) {
    openLoginEditor(account)
    return
  }
  if (action.matches('[data-login-clear]')) {
    if (!(await showConfirm(`清除「${account.name}」的登录态？账号记录会保留。`, { title: '清除登录态', okText: '清除', danger: true }))) return
    const result = await window.workbench.clearLoginProfile(site, id)
    if (!result?.ok) await showAlert(result?.error ?? '清除失败', '清除失败')
    return
  }
  if (action.matches('[data-login-remove]')) {
    if (!(await showConfirm(`删除账号「${account.name}」并清除其登录态？`, { title: '删除账号', okText: '删除', danger: true }))) return
    const result = await window.workbench.removeLoginProfile(site, id)
    if (!result?.ok) {
      await showAlert(result?.error ?? '删除失败', '删除失败')
      return
    }
    loginSites = Array.isArray(result.sites) ? result.sites : []
    renderLoginProfiles()
    return
  }
  const result = await window.workbench.activateLoginProfile(site, id)
  if (!result?.ok) await showAlert(result?.error ?? '切换失败', '切换失败')
  await refreshLoginProfiles()
})

loginProfilesEl?.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-login-remove-site]')
  if (!button) return
  event.stopPropagation()
  const site = button.dataset.loginRemoveSite
  const group = loginSites.find(item => item.site === site)
  const accounts = Array.isArray(group?.accounts) ? group.accounts : []
  if (!site || accounts.length === 0) return
  if (!(await showConfirm(`删除站点「${site}」的全部 ${accounts.length} 个账号并清除登录态？其他站点不受影响。`, { title: '删除站点全部账号', okText: '删除全部', danger: true }))) return
  button.disabled = true
  let removed = 0
  let failed = 0
  for (const account of accounts) {
    const result = await window.workbench.removeLoginProfile(site, account.id)
    if (result?.ok) {
      removed += 1
      loginSites = Array.isArray(result.sites) ? result.sites : loginSites
    } else {
      failed += 1
    }
  }
  button.disabled = false
  renderLoginProfiles()
  if (failed > 0) {
    await showAlert(`已删除 ${removed} 个账号，${failed} 个删除失败。`, '删除站点全部账号')
    return
  }
  flashStatus(`已删除 ${site} 的 ${removed} 个账号`)
})

newLoginBtn?.addEventListener('click', () => openLoginEditor())
loginFormCancel?.addEventListener('click', closeLoginEditor)
loginModal?.addEventListener('click', (event) => {
  if (event.target === loginModal) closeLoginEditor()
})
document.addEventListener('keydown', (event) => {
  if (loginModal.hidden) return
  if (event.key === 'Escape') {
    event.stopPropagation()
    closeLoginEditor()
  }
}, true)
loginImportChrome?.addEventListener('click', async () => {
  if (!loginEditing) return
  loginImportChrome.disabled = true
  const result = await window.workbench.importChromeCookies(loginEditing.site, loginEditing.id)
  loginImportChrome.disabled = false
  if (!result?.ok) {
    await showAlert(result?.error ?? '导入失败', '导入 Chrome')
    return
  }
  await showAlert(`已导入 ${result.imported} 个 Cookie${result.skipped ? `，跳过 ${result.skipped} 个` : ''}`, '导入 Chrome')
})

loginImportAll?.addEventListener('click', () => {
  chromeImportDomains.value = ''
  chromeImportModal.hidden = false
  chromeImportDomains.focus()
})
extensionPreviewBtn?.addEventListener('click', async () => {
  extensionPreviewBtn.disabled = true
  try {
    const result = await window.workbench.previewExtensions()
    if (!result?.ok) {
      await showAlert(result?.error ?? '扫描扩展失败', '扫描浏览器扩展')
      return
    }
    const extensions = Array.isArray(result.extensions) ? result.extensions : []
    const loadable = extensions.filter(item => item.loadable)
    const unsupported = extensions.filter(item => !item.loadable)
    const lines = [
      `扫描 ${result.scanned ?? extensions.length} 个扩展，可加载 ${loadable.length} 个，不支持 ${unsupported.length} 个。`,
      `来源：${(result.sources ?? []).join(' / ') || '未识别浏览器'}`,
    ]
    if (loadable.length > 0) lines.push(`可加载：${loadable.slice(0, 8).map(item => item.name).join('、')}${loadable.length > 8 ? '…' : ''}`)
    if (unsupported.length > 0) lines.push(`不支持：${unsupported.slice(0, 8).map(item => `${item.name}（${item.reason}）`).join('、')}${unsupported.length > 8 ? '…' : ''}`)
    lines.push('加载后会立即在当前会话启用；重启后需要重新加载。')
    if (loadable.length > 0) {
      if (!(await showConfirm(`${lines.join('\n')}\n\n加载 ${loadable.length} 个扩展？`, { title: '加载扩展', okText: '加载' }))) return
      const loaded = await window.workbench.loadExtensions()
      if (!loaded?.ok) {
        await showAlert(loaded?.error ?? `已加载 ${loaded?.loaded?.length ?? 0} 个，失败 ${loaded?.failed?.length ?? 0} 个。`, '加载扩展')
        return
      }
      const failed = Array.isArray(loaded.failed) ? loaded.failed : []
      await showAlert(`已加载 ${loaded.loaded.length} 个扩展${loaded.skipped.length ? `，跳过 ${loaded.skipped.length} 个` : ''}${failed.length ? `，失败 ${failed.length} 个` : ''}。`, '加载扩展')
      return
    }
    await showAlert(lines.join('\n'), '扫描浏览器扩展')
  } catch (error) {
    await showAlert(String(error?.message || error), '扫描浏览器扩展')
  } finally {
    extensionPreviewBtn.disabled = false
  }
})
chromeImportCancel?.addEventListener('click', () => { chromeImportModal.hidden = true })
chromeImportModal?.addEventListener('click', (event) => {
  if (event.target === chromeImportModal) chromeImportModal.hidden = true
})
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && chromeImportModal && !chromeImportModal.hidden) {
    chromeImportModal.hidden = true
  }
}, true)
chromeImportConfirm?.addEventListener('click', async () => {
  const domains = [...new Set(chromeImportDomains.value.split(/[\s,，]+/).map(value => value.trim()).filter(Boolean))]
  chromeImportConfirm.disabled = true
  chromeImportConfirm.textContent = '导入中…'
  const result = await window.workbench.importAllChromeCookies(domains)
  chromeImportConfirm.disabled = false
  chromeImportConfirm.textContent = '导入'
  chromeImportModal.hidden = true
  if (!result?.ok) {
    await showAlert(result?.error ?? '导入失败', '导入 Chrome')
    return
  }
  await showAlert(`已导入 ${result.imported} 个 Cookie，覆盖 ${result.domains} 个站点${result.failed ? `，失败 ${result.failed} 个` : ''}${result.skipped ? `，跳过 ${result.skipped} 个` : ''}`, '导入 Chrome')
})

let passwordGroups = []
let passwordStatus = { supported: true, available: true, sources: [] }

function applyPasswordStatus() {
  const blocked = passwordStatus.supported === false || passwordStatus.available === false
  for (const button of [passwordImportChrome, passwordImportEdge]) {
    if (!button) continue
    button.disabled = blocked
    if (passwordStatus.supported === false) button.title = '仅支持在 Windows 导入 Chrome / Edge 密码'
    else if (passwordStatus.available === false) button.title = '系统加密不可用，无法写入密码库'
  }
}

async function refreshPasswords(attempt = 0) {
  try {
    const status = await window.workbench.passwordStatus()
    if (status?.ok) passwordStatus = status
    applyPasswordStatus()
    const data = await window.workbench.listPasswords()
    if (!data?.ok) {
      passwordGroups = []
      renderPasswords(data?.error ?? '读取密码库失败')
      return
    }
    passwordGroups = Array.isArray(data.groups) ? data.groups : []
    renderPasswords()
  } catch {
    if (attempt < 12) setTimeout(() => { void refreshPasswords(attempt + 1) }, 300)
  }
}

function renderPasswords(unavailable) {
  const total = passwordGroups.reduce((sum, group) => sum + (Number(group.count) || 0), 0)
  if (passwordCount) passwordCount.textContent = String(total)
  if (passwordClear) passwordClear.hidden = total === 0
  if (!passwordListEl) return
  if (passwordGroups.length === 0) {
    passwordListEl.innerHTML = `<div class="empty">${escapeHtml(unavailable || '暂无已导入的密码')}</div>`
    return
  }
  passwordListEl.innerHTML = passwordGroups.map(group => `<div class="login-site">
      <div class="login-site-name">${escapeHtml(group.site)}</div>
      ${(Array.isArray(group.entries) ? group.entries : []).map(entry => `<div class="login-row">
          <span class="password-user" title="${escapeHtml(entry.username || '（无用户名）')}">${escapeHtml(entry.username || '（无用户名）')}</span>
          <span class="password-source" title="${escapeHtml(entry.source || '')}">${escapeHtml(entry.source || '本机导入')}</span>
          <div class="login-actions"><button class="row-remove" data-password-remove="${escapeHtml(entry.id)}" title="删除密码">×</button></div>
        </div>`).join('')}
    </div>`).join('')
  for (const button of passwordListEl.querySelectorAll('[data-password-remove]')) {
    button.addEventListener('click', async () => {
      if (!(await showConfirm('删除这条已保存密码？不可恢复。', { title: '删除密码', okText: '删除', danger: true }))) return
      const result = await window.workbench.removePassword(button.dataset.passwordRemove)
      if (!result?.ok) {
        await showAlert(result?.error ?? '删除密码失败', '删除密码')
        return
      }
      await refreshPasswords()
      flashStatus('已删除密码')
    })
  }
}

async function importPasswordsFrom(browser, button) {
  if (!button) return
  const label = button.textContent
  button.disabled = true
  button.textContent = '导入中…'
  try {
    const result = await window.workbench.importPasswords([browser])
    if (!result?.ok) {
      await showAlert(result?.error ?? '导入失败', `导入 ${browser} 密码`)
      return
    }
    await refreshPasswords()
    const lines = [`新增 ${result.added} 条，更新 ${result.updated} 条，密码库共 ${result.total} 条。`]
    if (result.skipped) lines.push(`跳过 ${result.skipped} 条。`)
    if (result.skippedDetail?.v20) lines.push(`其中 ${result.skippedDetail.v20} 条为 v20（App-Bound）加密，暂不支持解密。`)
    if (result.skippedDetail?.unreadable) lines.push(`${result.skippedDetail.unreadable} 个配置文件读取失败，请完全退出 ${browser} 后重试。`)
    if (result.added === 0 && result.updated === 0) lines.push('没有可导入的密码；如果浏览器仍在运行，请完全退出后重试。')
    await showAlert(lines.join('\n'), `导入 ${browser} 密码`)
  } catch (error) {
    await showAlert(String(error?.message || error), `导入 ${browser} 密码`)
  } finally {
    button.disabled = false
    button.textContent = label
    applyPasswordStatus()
  }
}

passwordImportChrome?.addEventListener('click', () => { void importPasswordsFrom('Chrome', passwordImportChrome) })
passwordImportEdge?.addEventListener('click', () => { void importPasswordsFrom('Edge', passwordImportEdge) })
passwordClear?.addEventListener('click', async () => {
  if (!(await showConfirm('清空密码库？所有已导入密码将被删除且不可恢复。', { title: '清空密码库', okText: '清空', danger: true }))) return
  const result = await window.workbench.clearPasswords()
  if (!result?.ok) {
    await showAlert(result?.error ?? '清空密码库失败', '清空密码库')
    return
  }
  await refreshPasswords()
  flashStatus(`已清空 ${result.removed} 条密码`)
})

loginFormSave?.addEventListener('click', async () => {
  const payload = {
    site: loginFormSite.value.trim(),
    name: loginFormName.value.trim(),
    loginUrl: loginFormUrl.value.trim(),
  }
  const result = loginEditing
    ? await window.workbench.updateLoginProfile({ ...payload, id: loginEditing.id })
    : await window.workbench.addLoginProfile(payload)
  if (!result?.ok) {
    await showAlert(result?.error ?? '保存失败', '保存失败')
    return
  }
  loginSites = Array.isArray(result.sites) ? result.sites : []
  closeLoginEditor()
  renderLoginProfiles()
})

let pendingApprovalId = ''
let approvalTimer
const approvalQueue = []
// 先于主进程 130 秒兜底触发，避免界面超时形同虚设。
const APPROVAL_TIMEOUT_MS = 120_000

function clearApprovalTimer() {
  if (!approvalTimer) return
  clearTimeout(approvalTimer)
  approvalTimer = undefined
}

function closeApproval(allow, always = false, global = false) {
  if (!pendingApprovalId) return
  const id = pendingApprovalId
  pendingApprovalId = ''
  clearApprovalTimer()
  approvalModal.hidden = true
  window.workbench.respondAgentApproval(id, { allow, always, global })
  showNextApproval()
}

function showAgentApproval(request) {
  if (!request?.id) return
  approvalQueue.push({ ...request, receivedAt: Date.now() })
  showNextApproval()
}

function showNextApproval() {
  if (pendingApprovalId) return
  const now = Date.now()
  while (approvalQueue.length > 0 && now - Number(approvalQueue[0].receivedAt || 0) > APPROVAL_TIMEOUT_MS) {
    const dropped = approvalQueue.shift()
    try { window.workbench.respondAgentApproval(dropped.id, { allow: false }) } catch {}
  }
  if (approvalQueue.length === 0) return
  const request = approvalQueue.shift()
  pendingApprovalId = request.id
  clearApprovalTimer()
  approvalTimer = setTimeout(() => {
    if (pendingApprovalId === request.id) closeApproval(false)
  }, APPROVAL_TIMEOUT_MS)
  const categories = Array.isArray(request.categories) ? request.categories : (request.category ? [request.category] : [])
  const risk = categories.map(category => POLICY_CATEGORY_TEXT[category] ?? category).join('、')
  const hard = request.hardConfirm === true
  approvalTitle.textContent = hard ? '确认敏感操作？' : '允许智能体操作？'
  approvalMessage.textContent = `站点：${request.site || '未知站点'}\n风险：${risk || '网页操作'}（需确认）\n操作：${request.summary || request.tool || '网页操作'}\n空间：${request.space || '默认'}${hard ? `\n\n${request.reason || '敏感操作'}；本次必须逐次确认，不能始终允许。` : ''}`
  approvalAlways.hidden = hard
  approvalAlways.disabled = hard
  approvalGlobal.hidden = hard
  approvalGlobal.disabled = hard
  approvalModal.hidden = false
  approvalOnce.focus()
}

approvalDeny?.addEventListener('click', () => closeApproval(false))
approvalOnce?.addEventListener('click', () => closeApproval(true, false, false))
approvalAlways?.addEventListener('click', () => closeApproval(true, true, false))
approvalGlobal?.addEventListener('click', () => closeApproval(true, false, true))
approvalModal?.addEventListener('click', (event) => {
  if (event.target === approvalModal) closeApproval(false)
})
document.addEventListener('keydown', (event) => {
  if (!approvalModal || approvalModal.hidden) return
  if (event.key === 'Escape') {
    event.stopPropagation()
    closeApproval(false)
  }
}, true)
window.workbench.onAgentApproval(showAgentApproval)
window.workbench.onAgentApprovalCancel?.(({ id } = {}) => {
  const index = approvalQueue.findIndex(item => item.id === id)
  if (index >= 0) approvalQueue.splice(index, 1)
  if (pendingApprovalId === id) {
    pendingApprovalId = ''
    clearApprovalTimer()
    approvalModal.hidden = true
    showNextApproval()
  }
})

function scheduleNextText(value) {
  const date = new Date(Number(value) || 0)
  if (!Number.isFinite(date.getTime()) || date.getTime() <= 0) return ''
  const now = new Date()
  const sameDay = date.toDateString() === now.toDateString()
  return sameDay
    ? date.toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit' })
    : date.toLocaleString('zh-CN', { hour12: false, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

function scheduleSummary(schedule) {
  if (!schedule?.enabled) return ''
  const base = schedule.mode === 'daily' ? `每天 ${schedule.time}` : `每 ${schedule.intervalMinutes} 分钟`
  const next = scheduleNextText(schedule.nextRunAt)
  return next ? `${base} · 下次 ${next}` : base
}

function updateScheduleRows() {
  if (!scheduleMode) return
  scheduleIntervalRow.hidden = scheduleMode.value !== 'interval'
  scheduleTimeRow.hidden = scheduleMode.value !== 'daily'
}

function openScheduleEditor(name) {
  const workflow = workflows.find(item => item.name === name)
  if (!workflow || !scheduleModal) return
  scheduleWorkflowName = name
  const schedule = workflowSchedules.find(item => item.name === name)
  scheduleNameEl.textContent = `妙招：${name}`
  scheduleMode.value = schedule?.enabled ? schedule.mode : 'off'
  scheduleInterval.value = String(schedule?.intervalMinutes ?? 60)
  scheduleTime.value = schedule?.time ?? '09:00'
  updateScheduleRows()
  scheduleModal.hidden = false
  scheduleMode.focus()
}

async function refreshSchedules() {
  try {
    const result = await window.workbench.workflowSchedules()
    if (!result?.ok) return
    workflowSchedules = Array.isArray(result.schedules) ? result.schedules : []
    renderWorkflows()
  } catch {}
}

function unscheduledWorkflows() {
  const scheduled = new Set(workflowSchedules.filter(entry => entry.enabled).map(entry => entry.name))
  return workflows.filter(item => !scheduled.has(item.name) && !runningWorkflows.has(item.name))
}

function updateWorkflowClearButton() {
  if (!workflowClearUnscheduledBtn) return
  const count = unscheduledWorkflows().length
  workflowClearUnscheduledBtn.hidden = count === 0
  workflowClearUnscheduledBtn.textContent = `清理未定时的妙招（${count}）`
}

function renderWorkflows(error = '') {
  if (!workflowsEl) return
  setText(workflowCount, String(workflows.length))
  updateWorkflowClearButton()
  if (workflows.length === 0) {
    workflowsEl.innerHTML = error ? `<div class="empty">${escapeHtml(error)}</div>` : '<div class="empty">暂无妙招<button class="empty-action" data-empty-action="workflow-hint">把当前流程存为妙招</button></div>'
    return
  }
  workflowsEl.innerHTML = workflows.map(item => {
    const schedule = workflowSchedules.find(entry => entry.name === item.name && entry.enabled)
    const summary = scheduleSummary(schedule)
    const meta = [item.site, `${item.steps ?? 0} 步`, summary ? '' : timeOf(item.updatedAt)].filter(Boolean).join(' · ')
    return `<div class="workflow-row">
      <div class="workflow-main">
        <div class="workflow-title">${escapeHtml(item.name || '未命名妙招')}</div>
        <div class="workflow-meta">${summary ? `<span class="workflow-schedule-note">${escapeHtml(summary)}</span> · ` : ''}${escapeHtml(meta)}</div>
      </div>
      <div class="workflow-actions">
        <button data-workflow-run="${escapeHtml(item.name)}">运行</button>
        <button data-workflow-schedule="${escapeHtml(item.name)}" title="设置定时">定时</button>
        <button data-workflow-toolkit="${escapeHtml(item.name)}" title="存为站点工具包">工具包</button>
        <button data-workflow-export="${escapeHtml(item.name)}" title="导出为方案文件">导出</button>
        <button class="row-remove" data-workflow-delete="${escapeHtml(item.name)}" title="删除妙招">×</button>
      </div>
    </div>`
  }).join('')
  for (const button of workflowsEl.querySelectorAll('[data-workflow-run]')) {
    button.addEventListener('click', async () => {
      const name = button.dataset.workflowRun
      button.disabled = true
      runningWorkflows.add(name)
      updateWorkflowClearButton()
      flashStatus(`正在运行妙招：${name}`)
      try {
        const result = await window.workbench.runWorkflow(name)
        if (!result?.ok) {
          await showAlert(result?.error ?? '妙招运行失败', '妙招')
          return
        }
        flashStatus(`妙招已完成：${result.steps ?? 0} 步`)
      } finally {
        runningWorkflows.delete(name)
        updateWorkflowClearButton()
        button.disabled = false
      }
    })
  }
  for (const button of workflowsEl.querySelectorAll('[data-workflow-toolkit]')) {
    button.addEventListener('click', async () => {
      const name = button.dataset.workflowToolkit
      button.disabled = true
      try {
        const result = await window.workbench.saveWorkflowAsToolkit(name)
        if (!result?.ok) {
          await showAlert(result?.error ?? '保存站点工具包失败', '站点工具包')
          return
        }
        siteToolkits = Array.isArray(result.items) ? result.items : siteToolkits
        renderSiteToolkits()
        flashStatus(`已保存站点工具包：${result.item?.site ?? name}`)
      } finally {
        button.disabled = false
      }
    })
  }
  for (const button of workflowsEl.querySelectorAll('[data-workflow-export]')) {
    button.addEventListener('click', () => { void exportPlan({ type: 'workflow', name: button.dataset.workflowExport }, button.dataset.workflowExport) })
  }
  for (const button of workflowsEl.querySelectorAll('[data-workflow-delete]')) {
    button.addEventListener('click', async () => {
      const name = button.dataset.workflowDelete
      if (!(await showConfirm(`删除妙招「${name}」？会移入回收站，30 天内可恢复。`, { title: '删除妙招', okText: '删除', danger: true }))) return
      const result = await window.workbench.deleteWorkflow(name)
      if (!result?.ok) {
        await showAlert(result?.error ?? '删除失败', '妙招')
        return
      }
      await refreshWorkflows()
      await refreshSchedules()
    })
  }
  for (const button of workflowsEl.querySelectorAll('[data-workflow-schedule]')) {
    button.addEventListener('click', () => openScheduleEditor(button.dataset.workflowSchedule))
  }
}

function renderSiteToolkits(error = '') {
  if (!siteToolkitsEl) return
  setText(siteToolkitCount, String(siteToolkits.length))
  if (siteToolkits.length === 0) {
    siteToolkitsEl.innerHTML = error ? `<div class="empty">${escapeHtml(error)}</div>` : '<div class="empty">暂无站点工具包</div>'
    return
  }
  siteToolkitsEl.innerHTML = siteToolkits.map(item => `<div class="workflow-row">
    <div class="workflow-main">
      <div class="workflow-title">${escapeHtml(item.name || '未命名工具包')}</div>
      <div class="workflow-meta">${escapeHtml(item.site || '')} · ${Number(item.steps?.length) || 0} 步 · v${Number(item.version) || 1}${item.enabled === false ? ' · 已停用' : ''}</div>
    </div>
    <div class="workflow-actions">
      ${item.enabled === false ? '' : `<button data-site-toolkit-run="${escapeHtml(item.id)}" title="按工具包步骤执行一次">运行</button>`}
      <button data-site-toolkit-toggle="${escapeHtml(item.id)}" data-enabled="${item.enabled === false ? 'false' : 'true'}">${item.enabled === false ? '启用' : '停用'}</button>
      <button data-site-toolkit-export="${escapeHtml(item.id)}" title="导出为方案文件">导出</button>
      <button class="row-remove" data-site-toolkit-remove="${escapeHtml(item.id)}" title="删除站点工具包">×</button>
    </div>
  </div>`).join('')
  for (const button of siteToolkitsEl.querySelectorAll('[data-site-toolkit-run]')) {
    button.addEventListener('click', async () => {
      const item = siteToolkits.find(entry => entry.id === button.dataset.siteToolkitRun)
      if (!item) return
      button.disabled = true
      const original = button.textContent
      button.textContent = '运行中…'
      const result = await window.workbench.runSiteToolkit(item.id, {})
      button.disabled = false
      button.textContent = original
      if (!result?.ok) {
        await showAlert(result?.error ?? '运行站点工具包失败', '站点工具包')
        return
      }
      await showAlert(`「${item.name}」已执行 ${Number(result.steps) || 0} 步`, '站点工具包')
    })
  }
  for (const button of siteToolkitsEl.querySelectorAll('[data-site-toolkit-toggle]')) {
    button.addEventListener('click', async () => {
      button.disabled = true
      const result = await window.workbench.toggleSiteToolkit(button.dataset.siteToolkitToggle, button.dataset.enabled !== 'true')
      button.disabled = false
      if (!result?.ok) {
        await showAlert(result?.error ?? '更新站点工具包失败', '站点工具包')
        return
      }
      siteToolkits = Array.isArray(result.items) ? result.items : siteToolkits
      renderSiteToolkits()
    })
  }
  for (const button of siteToolkitsEl.querySelectorAll('[data-site-toolkit-export]')) {
    button.addEventListener('click', () => { void exportPlan({ type: 'toolkit', id: button.dataset.siteToolkitExport }, button.dataset.siteToolkitExport) })
  }
  for (const button of siteToolkitsEl.querySelectorAll('[data-site-toolkit-remove]')) {
    button.addEventListener('click', async () => {
      const item = siteToolkits.find(entry => entry.id === button.dataset.siteToolkitRemove)
      if (!item) return
      if (!(await showConfirm(`删除「${item.name}」站点工具包？会移入回收站，30 天内可恢复。`, { title: '删除站点工具包', okText: '删除', danger: true }))) return
      button.disabled = true
      const result = await window.workbench.removeSiteToolkit(item.id)
      if (!result?.ok) {
        button.disabled = false
        await showAlert(result?.error ?? '删除失败', '站点工具包')
        return
      }
      siteToolkits = Array.isArray(result.items) ? result.items : siteToolkits
      renderSiteToolkits()
    })
  }
}

async function refreshSiteToolkits(attempt = 0) {
  try {
    const result = await window.workbench.siteToolkits()
    if (!result?.ok) throw new Error(result?.error || '读取站点工具包失败')
    siteToolkits = Array.isArray(result.items) ? result.items : []
    renderSiteToolkits()
  } catch {
    if (attempt < 6) setTimeout(() => { void refreshSiteToolkits(attempt + 1) }, 300)
    else renderSiteToolkits('读取站点工具包失败')
  }
}

refreshSiteToolkitsBtn?.addEventListener('click', () => { void refreshSiteToolkits() })

scheduleMode?.addEventListener('change', updateScheduleRows)
scheduleCancelBtn?.addEventListener('click', () => { scheduleModal.hidden = true })
scheduleModal?.addEventListener('click', (event) => {
  if (event.target === scheduleModal) scheduleModal.hidden = true
})
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && scheduleModal && !scheduleModal.hidden) {
    scheduleModal.hidden = true
  }
}, true)
scheduleSaveBtn?.addEventListener('click', async () => {
  if (!scheduleWorkflowName) return
  scheduleSaveBtn.disabled = true
  const result = await window.workbench.setWorkflowSchedule({
    name: scheduleWorkflowName,
    mode: scheduleMode.value,
    enabled: scheduleMode.value !== 'off',
    intervalMinutes: Number(scheduleInterval.value),
    time: scheduleTime.value,
  })
  scheduleSaveBtn.disabled = false
  if (!result?.ok) {
    await showAlert(result?.error ?? '保存定时失败', '妙招定时')
    return
  }
  workflowSchedules = Array.isArray(result.schedules) ? result.schedules : []
  scheduleModal.hidden = true
  renderWorkflows()
})
window.workbench.onWorkflowSchedules((state) => {
  workflowSchedules = Array.isArray(state?.schedules) ? state.schedules : []
  renderWorkflows()
})
window.workbench.onWorkflowScheduled((event) => {
  flashStatus(event?.ok ? `定时妙招完成：${event.name}` : `定时妙招失败：${event.name}`)
  void refreshWorkflows()
  void refreshSchedules()
})

async function refreshWorkflows(attempt = 0) {
  try {
    const result = await window.workbench.listWorkflows()
    if (!result?.ok) {
      renderWorkflows(result?.error ?? '读取妙招失败')
      return
    }
    workflows = Array.isArray(result.workflows) ? result.workflows : []
    renderWorkflows()
  } catch {
    if (attempt < 12) setTimeout(() => { void refreshWorkflows(attempt + 1) }, 300)
  }
}

workflowClearUnscheduledBtn?.addEventListener('click', async () => {
  const targets = unscheduledWorkflows()
  if (targets.length === 0) return
  const names = targets.slice(0, 12).map(item => item.name).join('\n') + (targets.length > 12 ? '\n…' : '')
  if (!(await showConfirm(`删除 ${targets.length} 个未定时的妙招？\n${names}`, { title: '清理未定时的妙招', okText: '清理', danger: true }))) return
  workflowClearUnscheduledBtn.disabled = true
  let removed = 0
  let failed = 0
  for (const item of targets) {
    const result = await window.workbench.deleteWorkflow(item.name)
    if (result?.ok) removed += 1
    else failed += 1
  }
  workflowClearUnscheduledBtn.disabled = false
  await refreshWorkflows()
  await refreshSchedules()
  if (failed > 0) {
    await showAlert(`已删除 ${removed} 个，${failed} 个删除失败。`, '清理未定时的妙招')
    return
  }
  flashStatus(`已清理 ${removed} 个未定时妙招`)
})

workflowsEl?.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-empty-action="workflow-hint"]')
  if (!button) return
  button.disabled = true
  const result = await window.workbench.workflowSaveHint()
  button.disabled = false
  if (!result?.ok) await showAlert(result?.error ?? '打开对话失败', '妙招')
})

refreshWorkflowsBtn?.addEventListener('click', () => {
  void refreshWorkflows()
  void refreshSchedules()
})
workflowImportBtn?.addEventListener('click', () => { void importPlans() })
siteToolkitImportBtn?.addEventListener('click', () => { void importPlans() })

let agentAccess = { enabled: false, audit: [] }
const auditFilters = { site: '', category: '', result: '' }

function auditResultOf(entry) {
  const policy = String(entry?.policy ?? '')
  if (policy === 'block' || policy === 'ask-denied') return 'blocked'
  if (entry?.ok === false) return 'failed'
  if (policy === 'ask') return 'asked'
  return 'allowed'
}

function filteredAuditEntries(entries) {
  return (Array.isArray(entries) ? entries : []).filter(entry => {
    if (auditFilters.site && String(entry?.site ?? '').trim() !== auditFilters.site) return false
    if (auditFilters.category && !String(entry?.category ?? '').split(',').map(value => value.trim()).includes(auditFilters.category)) return false
    if (auditFilters.result && auditResultOf(entry) !== auditFilters.result) return false
    return true
  })
}

function renderAuditFilters(entries) {
  const sites = [...new Set((Array.isArray(entries) ? entries : [])
    .map(entry => String(entry?.site ?? '').trim())
    .filter(Boolean))].sort()
  if (auditFilters.site && !sites.includes(auditFilters.site)) auditFilters.site = ''
  if (agentAuditSite) {
    agentAuditSite.innerHTML = '<option value="">全部站点</option>' + sites
      .map(site => `<option value="${escapeHtml(site)}">${escapeHtml(site)}</option>`)
      .join('')
    agentAuditSite.value = auditFilters.site
  }
  if (agentAuditCategory) agentAuditCategory.value = auditFilters.category
  if (agentAuditResult) agentAuditResult.value = auditFilters.result
}

function renderAgentAccess() {
  if (agentAccessStatus) {
    const patchMissing = agentAccess.patchApplied === false
    agentAccessStatus.textContent = patchMissing ? '补丁未生效' : agentAccess.enabled ? '已开启' : '已暂停'
    agentAccessStatus.title = patchMissing ? '跨域 iframe 补丁未生效，请重新执行 npm install' : ''
  }
  if (agentAccessToggle) agentAccessToggle.textContent = agentAccess.enabled ? '暂停接入' : '恢复接入'
  if (!agentAuditEl) return
  const all = Array.isArray(agentAccess.audit) ? agentAccess.audit : []
  renderAuditFilters(all)
  const entries = filteredAuditEntries(all).slice().reverse()
  if (agentAuditClear) agentAuditClear.hidden = all.length === 0
  if (agentAuditExportCsv) agentAuditExportCsv.disabled = entries.length === 0
  if (agentAuditExportJson) agentAuditExportJson.disabled = entries.length === 0
  if (entries.length === 0) {
    agentAuditEl.innerHTML = all.length === 0
      ? '<div class="empty">暂无外部调用<button class="empty-action" data-empty-action="copy-mcp">复制 MCP 配置</button></div>'
      : '<div class="empty">没有符合筛选的调用</div>'
    return
  }
  agentAuditEl.innerHTML = entries.map(entry => {
    const at = new Date(entry.at || Date.now()).toLocaleTimeString('zh-CN', { hour12: false })
    const categories = String(entry.category ?? '').split(',').filter(Boolean)
    const policy = entry.policy === 'block' ? '已阻止'
      : entry.policy === 'ask-allowed' ? '已确认'
        : entry.policy === 'ask-denied' ? '已拒绝'
          : entry.policy === 'ask' ? '需确认'
            : entry.policy === 'allow' ? '允许' : ''
    const risk = [categories.map(category => POLICY_CATEGORY_TEXT[category] ?? category).join('/'), policy].filter(Boolean).join(' · ')
    const injection = Number(entry.injectionCount) > 0
      ? `可疑指令 ${entry.injectionCount} 处${Array.isArray(entry.injectionCategories) && entry.injectionCategories.length ? `（${entry.injectionCategories.join('、')}）` : ''}`
      : ''
    const site = entry.site ? `${entry.site} · ` : ''
    const pinpoint = entry.pinpoint ? `${entry.pinpoint.source === 'model' ? '模型指认' : '人工指认'}${entry.pinpoint.label ? `：${entry.pinpoint.label}` : ''}` : ''
    const pinpointFail = entry.pinpointFailure ? '定位失败需人工' : ''
    const retry = Number(entry.retry?.attempts) > 1 ? `重试 ${entry.retry.attempts} 次` : ''
    const imported = entry.imported ? '来自导入方案' : ''
    return `<div class="agent-audit-row">
      <span class="at">${escapeHtml(at)}</span>
      <span class="${entry.ok ? 'ok' : 'bad'}">${entry.ok ? '成功' : '失败'}</span>
      <span class="space">${escapeHtml(entry.space || 'default')}</span>
      <span class="tool">${escapeHtml(site + String(entry.tool || ''))}${risk ? ` · ${escapeHtml(risk)}` : ''}${injection ? ` · ${escapeHtml(injection)}` : ''}${pinpoint ? ` · ${escapeHtml(pinpoint)}` : ''}${pinpointFail ? ` · ${escapeHtml(pinpointFail)}` : ''}${retry ? ` · ${escapeHtml(retry)}` : ''}${imported ? ` · ${escapeHtml(imported)}` : ''}</span>
    </div>`
  }).join('')
}

async function refreshAgentAccess(attempt = 0) {
  try {
    const result = await window.workbench.agentAccess()
    if (!result?.ok) return
    agentAccess = result
    renderAgentAccess()
  } catch {
    if (attempt < 12) setTimeout(() => { void refreshAgentAccess(attempt + 1) }, 300)
  }
}

agentAuditEl.addEventListener('click', (event) => {
  const button = event.target.closest('[data-empty-action="copy-mcp"]')
  if (button) agentCopyMcp?.click()
})

agentAuditClear?.addEventListener('click', async () => {
  if (!(await showConfirm('清空本次运行的外部调用记录？不会影响审批和策略。', { title: '清空调用记录', okText: '清空', danger: true }))) return
  const result = await window.workbench.clearAgentAudit()
  if (!result?.ok) {
    await showAlert(result?.error ?? '清空调用记录失败', '清空调用记录')
    return
  }
  agentAccess = { ...agentAccess, audit: [] }
  renderAgentAccess()
  flashStatus(`已清空 ${result.removed} 条调用记录`)
})

for (const [element, key] of [
  [agentAuditSite, 'site'],
  [agentAuditCategory, 'category'],
  [agentAuditResult, 'result'],
]) {
  element?.addEventListener('change', () => {
    auditFilters[key] = element.value
    renderAgentAccess()
  })
}

async function exportAgentAudit(format) {
  const result = await window.workbench.exportAgentAudit({ format, filters: { ...auditFilters } })
  if (result?.canceled) return
  if (!result?.ok) {
    await showAlert(result?.error ?? '导出调用记录失败', '导出调用记录')
    return
  }
  await showAlert(`已导出 ${result.count} 条调用记录到\n${result.path}`, '导出调用记录')
}

agentAuditExportCsv?.addEventListener('click', () => { void exportAgentAudit('csv') })
agentAuditExportJson?.addEventListener('click', () => { void exportAgentAudit('json') })

// —— 数据去向 ——
let dataFlowRecords = []
let dataFlowSummary = { total: 0, local: 0, remote: 0, promptTokens: 0, answerTokens: 0, providers: [] }

function dataFlowTime(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
}

function renderDataFlow() {
  if (dataFlowCountEl) dataFlowCountEl.textContent = String(dataFlowSummary.total ?? dataFlowRecords.length)
  if (dataFlowSummaryEl) {
    const total = Number(dataFlowSummary.total) || 0
    if (total === 0) {
      dataFlowSummaryEl.textContent = '还没有发起过对话'
    } else {
      const local = Number(dataFlowSummary.local) || 0
      const remote = Number(dataFlowSummary.remote) || 0
      const tokens = (Number(dataFlowSummary.promptTokens) || 0) + (Number(dataFlowSummary.answerTokens) || 0)
      dataFlowSummaryEl.innerHTML = `共 <b>${total}</b> 次提问 · 本机 <b>${local}</b> 次 · 远端 <b>${remote}</b> 次 · 约 <b>${tokens}</b> token`
    }
  }
  if (!dataFlowListEl) return
  if (dataFlowRecords.length === 0) {
    dataFlowListEl.innerHTML = '<div class="empty">暂无记录</div>'
    return
  }
  dataFlowListEl.innerHTML = dataFlowRecords.slice(0, 20).map(entry => {
    const at = dataFlowTime(entry.at)
    const tag = entry.local ? '本机' : '远端'
    const tokens = (Number(entry.promptTokens) || 0) + (Number(entry.answerTokens) || 0)
    const sources = Array.isArray(entry.sources) ? entry.sources : []
    const sourceText = sources.length === 0
      ? '未附带来源'
      : sources.map(item => item.title || item.url || '').filter(Boolean).join('、')
    return `<div class="data-flow-row">
      <div class="data-flow-head">
        <span class="data-flow-model">${escapeHtml(entry.model || '未知模型')}</span>
        <span class="data-flow-tag${entry.local ? ' local' : ''}">${tag}</span>
        ${at ? `<span class="data-flow-meta">${escapeHtml(at)}</span>` : ''}
      </div>
      <div class="data-flow-meta">${escapeHtml(entry.provider || '')} · 约 ${tokens} token</div>
      <div class="data-flow-sources">${escapeHtml(sourceText)}</div>
    </div>`
  }).join('')
}

async function refreshDataFlow(attempt = 0) {
  try {
    const result = await window.workbench.dataFlow({ limit: 50 })
    if (!result?.ok) throw new Error(result?.error || '读取数据去向失败')
    dataFlowRecords = Array.isArray(result.records) ? result.records : []
    dataFlowSummary = result.summary ?? dataFlowSummary
    renderDataFlow()
  } catch {
    if (attempt < 4) setTimeout(() => { void refreshDataFlow(attempt + 1) }, 400)
  }
}

dataFlowExportBtn?.addEventListener('click', async () => {
  const result = await window.workbench.exportDataFlow({ format: 'json' })
  if (!result?.ok) {
    if (!result?.canceled) await showAlert(result?.error ?? '导出失败', '导出数据去向')
    return
  }
  flashStatus(`已导出到 ${result.path}`)
})

dataFlowClearBtn?.addEventListener('click', async () => {
  if (!(await showConfirm('清空数据去向记录？不会影响对话和模型配置。', { title: '清空数据去向', okText: '清空', danger: true }))) return
  const result = await window.workbench.clearDataFlow()
  if (!result?.ok) {
    await showAlert(result?.error ?? '清空失败', '清空数据去向')
    return
  }
  dataFlowRecords = []
  dataFlowSummary = result.summary ?? dataFlowSummary
  renderDataFlow()
  flashStatus(`已清空 ${result.removed} 条记录`)
})

window.workbench.onDataFlow((entry) => {
  if (!entry || typeof entry !== 'object') return
  dataFlowRecords = [entry, ...dataFlowRecords.filter(item => item.at !== entry.at)].slice(0, 50)
  dataFlowSummary = {
    total: (Number(dataFlowSummary.total) || 0) + 1,
    local: (Number(dataFlowSummary.local) || 0) + (entry.local ? 1 : 0),
    remote: (Number(dataFlowSummary.remote) || 0) + (entry.local ? 0 : 1),
    promptTokens: (Number(dataFlowSummary.promptTokens) || 0) + (Number(entry.promptTokens) || 0),
    answerTokens: (Number(dataFlowSummary.answerTokens) || 0) + (Number(entry.answerTokens) || 0),
    providers: dataFlowSummary.providers ?? [],
  }
  renderDataFlow()
})

agentAccessToggle?.addEventListener('click', async () => {
  const result = await window.workbench.toggleAgentAccess()
  if (!result?.ok) {
    await showAlert(result?.error ?? '操作失败', '智能体接入')
    return
  }
  agentAccess = result
  renderAgentAccess()
})
agentInstallSkill?.addEventListener('click', async () => {
  const result = await window.workbench.installAgentSkill()
  if (!result?.ok) {
    await showAlert(result?.error ?? '安装失败', '智能体接入')
    return
  }
  agentAccess = result
  renderAgentAccess()
  await showAlert(result.updated ? '技能已更新' : '技能已安装', '智能体接入')
})
agentCopyMcp?.addEventListener('click', async () => {
  const result = await window.workbench.copyAgentMcp()
  if (!result?.ok) {
    await showAlert(result?.error ?? '复制失败', '智能体接入')
    return
  }
  await showAlert('MCP 命令已复制', '智能体接入')
})
let policyState = null

function policyLevelOptions(selected) {
  const levels = policyState?.levels ?? ['allow', 'ask', 'block']
  return levels.map(level => `<option value="${level}"${level === selected ? ' selected' : ''}>${POLICY_LEVEL_TEXT[level] ?? level}</option>`).join('')
}

function renderPolicy() {
  if (!policyState?.policy) return
  const { policy, categories } = policyState
  policyDefaultsEl.innerHTML = categories.map(category => `<div class="policy-row">
    <span>${escapeHtml(policyState.labels?.[category] ?? POLICY_CATEGORY_TEXT[category] ?? category)}</span>
    <select data-policy-default="${escapeHtml(category)}">${policyLevelOptions(policy.defaults?.[category])}</select>
  </div>`).join('')
  const sites = Object.entries(policy.sites ?? {}).sort(([a], [b]) => a.localeCompare(b))
  if (sites.length === 0) {
    policySitesEl.innerHTML = '<div class="policy-empty">暂无站点覆盖</div>'
  } else {
    policySitesEl.innerHTML = sites.map(([site, levels]) => `<div class="policy-site">
      <div class="policy-site-head"><span class="name">${escapeHtml(site)}</span><button class="row-remove" data-policy-remove="${escapeHtml(site)}" title="移除该站点的策略覆盖" aria-label="移除该站点的策略覆盖">×</button></div>
      <div class="policy-chips">${Object.entries(levels).map(([category, level]) => `<button class="policy-chip level-${escapeHtml(level)}" data-policy-site="${escapeHtml(site)}" data-policy-category="${escapeHtml(category)}" title="点击切换级别">${escapeHtml(POLICY_CATEGORY_TEXT[category] ?? category)} · ${escapeHtml(POLICY_LEVEL_TEXT[level] ?? level)}</button>`).join('')}</div>
    </div>`).join('')
  }
  policyCategorySelect.innerHTML = categories.map(category => `<option value="${escapeHtml(category)}">${escapeHtml(POLICY_CATEGORY_TEXT[category] ?? category)}</option>`).join('')
  policyLevelSelect.innerHTML = policyLevelOptions(policyLevelSelect.value || 'ask')
}

async function loadPolicy(open = false) {
  const result = await window.workbench.agentPolicy()
  if (!result?.ok) {
    if (open) await showAlert(result?.error ?? '读取策略失败', '站点权限')
    return
  }
  policyState = result
  renderPolicy()
  if (open) {
    policyModal.hidden = false
    policySiteInput.focus()
  }
}

async function savePolicy(site, category, level) {
  const result = await window.workbench.setAgentPolicy({ site, category, level })
  if (!result?.ok) {
    await showAlert(result?.error ?? '保存策略失败', '站点权限')
    return
  }
  policyState = result
  renderPolicy()
}

agentPolicyBtn?.addEventListener('click', () => { void loadPolicy(true) })
policyCloseBtn?.addEventListener('click', () => { policyModal.hidden = true })
policyModal?.addEventListener('click', (event) => {
  if (event.target === policyModal) policyModal.hidden = true
})
policyDefaultsEl.addEventListener('change', (event) => {
  const select = event.target.closest('[data-policy-default]')
  if (select) void savePolicy('', select.dataset.policyDefault, select.value)
})
policySitesEl.addEventListener('click', (event) => {
  const remove = event.target.closest('[data-policy-remove]')
  if (remove) {
    void (async () => {
      const result = await window.workbench.removeAgentPolicy(remove.dataset.policyRemove)
      if (!result?.ok) {
        await showAlert(result?.error ?? '移除失败', '站点权限')
        return
      }
      policyState = result
      renderPolicy()
    })()
    return
  }
  const chip = event.target.closest('[data-policy-site][data-policy-category]')
  if (!chip) return
  const order = ['allow', 'ask', 'block']
  const current = chip.className.match(/level-(\w+)/)?.[1] ?? 'ask'
  const next = order[(order.indexOf(current) + 1) % order.length]
  void savePolicy(chip.dataset.policySite, chip.dataset.policyCategory, next)
})
policyAddBtn?.addEventListener('click', () => {
  const site = policySiteInput.value.trim()
  if (!site) {
    void showAlert('请输入站点域名', '站点权限')
    return
  }
  void (async () => {
    await savePolicy(site, policyCategorySelect.value, policyLevelSelect.value)
    policySiteInput.value = ''
  })()
})
policyResetBtn?.addEventListener('click', () => {
  void (async () => {
    if (!(await showConfirm('恢复默认策略并清除所有站点覆盖？', { title: '恢复默认', okText: '恢复', danger: true }))) return
    const result = await window.workbench.resetAgentPolicy()
    if (!result?.ok) {
      await showAlert(result?.error ?? '恢复失败', '站点权限')
      return
    }
    policyState = result
    renderPolicy()
  })()
})
agentClearApprovals?.addEventListener('click', async () => {
  if (!(await showConfirm('清除所有站点覆盖？默认策略保留，下载/上传仍按默认级别询问。', { title: '清除站点授权', okText: '清除', danger: true }))) return
  const result = await window.workbench.clearAgentApprovals()
  if (!result?.ok) {
    await showAlert(result?.error ?? '清除失败', '智能体接入')
    return
  }
  if (result.policy) {
    policyState = result
    renderPolicy()
  }
  await showAlert('站点授权已清除', '智能体接入')
})
window.workbench.onAgentAudit((entry) => {
  agentAccess.audit = [...(agentAccess.audit ?? []), entry].slice(-30)
  renderAgentAccess()
})

const settingsBtn = document.getElementById('settings-btn')
const settingsMenu = document.getElementById('settings-menu')
function closeSettings() {
  settingsMenu.hidden = true
  settingsBtn.classList.remove('open')
}
settingsBtn.addEventListener('click', (event) => {
  event.stopPropagation()
  const open = settingsMenu.hidden
  settingsMenu.hidden = !open
  settingsBtn.classList.toggle('open', open)
})
document.addEventListener('click', (event) => {
  if (!event.target.closest('.settings-wrap')) closeSettings()
})
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeSettings()
})
for (const button of document.querySelectorAll('[data-dsh-menu]')) {
  button.addEventListener('click', async () => {
    closeSettings()
    const result = await window.workbench.dshMenu(button.dataset.dshMenu)
    if (!result?.ok) await showAlert(result?.error ?? '打开面板失败', '打开失败')
  })
}
for (const button of document.querySelectorAll('[data-more-action]')) {
  button.addEventListener('click', async () => {
    closeSettings()
    const action = button.dataset.moreAction
    if (action === 'models') {
      const result = await window.workbench.openModelSettings()
      if (!result?.ok) await showAlert(result?.error ?? '打开模型设置失败', '打开失败')
      return
    }
    if (action === 'about') {
      const info = await window.workbench.about()
      if (!info?.ok) {
        await showAlert(info?.error ?? '读取版本失败', '关于')
        return
      }
      await showAlert(`Defo智能浏览器
版本 ${info.version ?? '未知'}
${info.developer ?? '览平科技工作室'}开发`, '关于')
      return
    }
    if (action === 'check-update') {
      const result = await window.workbench.checkUpdate()
      if (!result?.ok) {
        await showAlert(result?.error ?? '检查更新失败', '检查更新')
        return
      }
      if (result.hasUpdate) {
        const notes = result.notes ? `
${result.notes}` : ''
        if (!result.url) {
          await showAlert(`发现新版本 ${result.latest}
当前版本 ${result.current}${notes}
更新地址缺失`, '检查更新')
          return
        }
        const confirmed = await showConfirm(`发现新版本 ${result.latest}
当前版本 ${result.current}${notes}
是否下载并安装？`, { title: '检查更新', okText: '下载并安装' })
        if (!confirmed) return
        setUpdatingStatus('正在下载更新…')
        const installed = await window.workbench.installUpdate({ url: result.url, version: result.latest, sha256: result.sha256, nonce: result.nonce })
        if (installed?.canceled) {
          setUpdatingStatus(hostStatusText)
          return
        }
        if (!installed?.ok) {
          setUpdatingStatus(hostStatusText)
          await showAlert(installed?.error ?? '下载更新失败', '检查更新')
        }
      } else {
        await showAlert(`当前版本 ${result.current}
已是最新版本${result.local ? '（本地构建）' : ''}`, '检查更新')
      }
      return
    }
    const result = await window.workbench.dshMore(action)
    if (!result?.ok) await showAlert(result?.error ?? '操作失败', '操作失败')
  })
}

try {
  if (localStorage.getItem('workbench.aiIntro.v1') !== 'done') aiIntro.hidden = false
} catch {}
aiIntroClose?.addEventListener('click', () => {
  aiIntro.hidden = true
  try { localStorage.setItem('workbench.aiIntro.v1', 'done') } catch {}
})

const searchInput = document.getElementById('rail-search-input')
const searchClear = document.getElementById('rail-search-clear')
const searchCount = document.getElementById('rail-search-count')
const searchEmpty = document.getElementById('search-empty')
let searchQuery = ''
let searchComposing = false

const SEARCH_ITEM_SELECTOR = [
  '#tasks .task-row',
  '#login-profiles .login-row',
  '#workspaces .workspace-row',
  '#tabgroups .tabgroup',
  '#bookmarks .bookmark-row',
  '#agent-access .agent-access-actions',
  '#agent-audit .agent-audit-row',
  '#workflows .workflow-row',
  '#result .result-card',
  '#trail .trail-item',
  '#humans .human-request',
].join(',')

function searchTextOf(item) {
  let text = item.textContent || ''
  if (item.classList.contains('login-row')) {
    text = (item.closest('.login-site')?.querySelector('.login-site-name')?.textContent || '') + ' ' + text
  }
  return text.toLocaleLowerCase()
}

function setText(element, value) {
  if (element && element.textContent !== value) element.textContent = value
}

function applySearch() {
  const bookmarkQuery = searchQuery.trim() !== ''
  if (bookmarkQuery !== bookmarkSearchMode) {
    bookmarkSearchMode = bookmarkQuery
    renderBookmarks()
  }
  const query = searchQuery.trim().toLocaleLowerCase()
  const searching = query !== ''
  mainEl.classList.toggle('searching', searching)
  if (searchClear) searchClear.hidden = !searching
  if (searchCount) searchCount.hidden = !searching
  let total = 0
  for (const section of mainEl.querySelectorAll(':scope > section[data-section]')) {
    const items = [...section.querySelectorAll(SEARCH_ITEM_SELECTOR)]
    let visible = 0
    for (const item of items) {
      if (!searching) {
        item.classList.remove('search-hidden')
        continue
      }
      const match = searchTextOf(item).includes(query)
      item.classList.toggle('search-hidden', !match)
      if (match) visible += 1
    }
    for (const empty of section.querySelectorAll('.empty')) {
      empty.classList.toggle('search-hidden', searching)
    }
    if (section.dataset.section === 'login') {
      for (const group of section.querySelectorAll('.login-site')) {
        const rows = [...group.querySelectorAll('.login-row')]
        group.classList.toggle('search-hidden', searching && rows.length > 0 && rows.every(row => row.classList.contains('search-hidden')))
      }
    }
    section.classList.toggle('has-match', searching && visible > 0)
    if (searching) {
      section.classList.toggle('search-hidden', visible === 0 || section.hidden)
      total += visible
    } else {
      section.classList.remove('search-hidden')
    }
  }
  if (searching) {
    setText(taskCount, String(mainEl.querySelectorAll('#tasks .task-row:not(.search-hidden)').length))
    setText(trailCount, String(mainEl.querySelectorAll('#trail .trail-item:not(.search-hidden)').length))
    setText(workflowCount, String(mainEl.querySelectorAll('#workflows .workflow-row:not(.search-hidden)').length))
    const resultCard = mainEl.querySelector('#result .result-card')
    const resultVisible = Boolean(resultCard && !resultCard.classList.contains('search-hidden'))
    setText(resultCount, resultVisible ? String(resultCard.querySelectorAll('tbody tr').length) : '0')
  } else {
    setText(taskCount, String(currentTasks.filter(task => task.kind !== 'human').length))
    setText(trailCount, String(trailEntries.length))
    setText(workflowCount, String(workflows.length))
    setText(resultCount, latestResult ? String(Array.isArray(latestResult.rows) ? latestResult.rows.length : 0) : '0')
  }
  if (searchCount) setText(searchCount, `${total} 项`)
  if (searchEmpty) searchEmpty.hidden = !searching || total > 0
  updateScrollHint()
}

let unifiedSearchTimer
let unifiedSearchSeq = 0
let unifiedItems = []
let unifiedActiveIndex = -1
let unifiedSearchQuery = ''

function hideUnifiedResults() {
  if (!unifiedResultsEl) return
  unifiedResultsEl.hidden = true
  unifiedResultsEl.innerHTML = ''
  unifiedItems = []
  unifiedActiveIndex = -1
}

function highlightMatch(text, query) {
  const source = String(text ?? '')
  const needle = String(query ?? '').trim()
  if (!needle) return escapeHtml(source)
  const lower = source.toLocaleLowerCase()
  const target = needle.toLocaleLowerCase()
  let cursor = 0
  let html = ''
  while (cursor < source.length) {
    const index = lower.indexOf(target, cursor)
    if (index < 0) break
    html += escapeHtml(source.slice(cursor, index))
    html += `<mark>${escapeHtml(source.slice(index, index + target.length))}</mark>`
    cursor = index + target.length
  }
  return html + escapeHtml(source.slice(cursor))
}

function setUnifiedActive(index) {
  if (unifiedItems.length === 0) return
  const next = Math.max(0, Math.min(unifiedItems.length - 1, index))
  unifiedActiveIndex = next
  unifiedItems.forEach((item, itemIndex) => item.classList.toggle('active', itemIndex === next))
  unifiedItems[next].scrollIntoView({ block: 'nearest' })
}

function renderUnifiedResults(result) {
  if (!unifiedResultsEl) return
  const bookmarks = Array.isArray(result?.bookmarks) ? result.bookmarks : []
  const history = Array.isArray(result?.history) ? result.history : []
  const sessions = Array.isArray(result?.sessions) ? result.sessions : []
  if (bookmarks.length + history.length + sessions.length === 0) {
    unifiedResultsEl.innerHTML = '<div class="unified-empty">没有匹配的书签、历史或会话</div>'
    unifiedResultsEl.hidden = false
    unifiedItems = []
    unifiedActiveIndex = -1
    return
  }
  const group = (title, items, render) => items.length > 0
    ? `<div class="unified-group-title">${title}</div>${items.map(render).join('')}`
    : ''
  unifiedResultsEl.innerHTML = [
    group('书签', bookmarks, item => `<button class="unified-item" data-unified-item data-unified-bookmark="${escapeHtml(item.id)}"><span>${highlightMatch(item.title || item.url, unifiedSearchQuery)}</span><span class="meta">${highlightMatch(item.url || '', unifiedSearchQuery)}</span></button>`),
    group('历史', history, item => `<button class="unified-item" data-unified-item data-unified-history="${escapeHtml(item.id)}"><span>${highlightMatch(item.title || item.url, unifiedSearchQuery)}</span><span class="meta">${highlightMatch(item.url || '', unifiedSearchQuery)}</span></button>`),
    group('会话', sessions, item => `<button class="unified-item" data-unified-item data-unified-session="${escapeHtml(item.id)}" data-unified-session-title="${escapeHtml(item.title || '')}"><span>${highlightMatch(item.title || '未命名会话', unifiedSearchQuery)}</span><span class="meta">智能体会话</span></button>`),
  ].join('')
  unifiedResultsEl.hidden = false
  unifiedItems = [...unifiedResultsEl.querySelectorAll('[data-unified-item]')]
  unifiedActiveIndex = -1
  if (unifiedItems.length > 0) setUnifiedActive(0)
}

function scheduleUnifiedSearch(query) {
  clearTimeout(unifiedSearchTimer)
  unifiedSearchQuery = String(query ?? '').trim()
  if (unifiedSearchQuery.length < 2) {
    hideUnifiedResults()
    return
  }
  const seq = ++unifiedSearchSeq
  unifiedSearchTimer = setTimeout(async () => {
    try {
      const result = await window.workbench.unifiedSearch(unifiedSearchQuery)
      if (seq !== unifiedSearchSeq || !searchQuery.trim()) return
      if (!result?.ok) {
        hideUnifiedResults()
        return
      }
      renderUnifiedResults(result)
    } catch {
      if (seq === unifiedSearchSeq) hideUnifiedResults()
    }
  }, 180)
}

unifiedResultsEl?.addEventListener('click', async (event) => {
  const bookmark = event.target.closest('[data-unified-bookmark]')
  if (bookmark) {
    hideUnifiedResults()
    const result = await window.workbench.openBookmark(bookmark.dataset.unifiedBookmark)
    if (!result?.ok) await showAlert(result?.error ?? '打开书签失败', '书签')
    return
  }
  const history = event.target.closest('[data-unified-history]')
  if (history) {
    hideUnifiedResults()
    const result = await window.workbench.openHistory(history.dataset.unifiedHistory)
    if (!result?.ok) await showAlert(result?.error ?? '打开历史失败', '历史')
    return
  }
  const session = event.target.closest('[data-unified-session]')
  if (session) {
    hideUnifiedResults()
    const result = await window.workbench.switchDshSession(session.dataset.unifiedSession, session.dataset.unifiedSessionTitle)
    if (!result?.ok) await showAlert(result?.error ?? '切换会话失败', '会话')
  }
})

function setSearchQuery(value) {
  searchQuery = String(value ?? '')
  applySearch()
  scheduleUnifiedSearch(searchQuery)
}

searchInput?.addEventListener('compositionstart', () => { searchComposing = true })
searchInput?.addEventListener('compositionend', (event) => {
  searchComposing = false
  setSearchQuery(event.target.value)
})
searchInput?.addEventListener('input', (event) => {
  if (searchComposing) return
  setSearchQuery(event.target.value)
})
searchInput?.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    if (unifiedResultsEl?.hidden) return
    if (unifiedItems.length === 0) return
    event.preventDefault()
    if (unifiedActiveIndex < 0) setUnifiedActive(event.key === 'ArrowDown' ? 0 : unifiedItems.length - 1)
    else setUnifiedActive(unifiedActiveIndex + (event.key === 'ArrowDown' ? 1 : -1))
    return
  }
  if (event.key === 'Enter' && !unifiedResultsEl?.hidden && unifiedItems.length > 0) {
    event.preventDefault()
    if (unifiedActiveIndex >= 0) unifiedItems[unifiedActiveIndex].click()
    return
  }
  if (event.key !== 'Escape') return
  event.stopPropagation()
  if (unifiedResultsEl && !unifiedResultsEl.hidden) {
    hideUnifiedResults()
    return
  }
  if (searchInput.value) {
    searchInput.value = ''
    setSearchQuery('')
  } else {
    searchInput.blur()
  }
})
searchClear?.addEventListener('click', () => {
  if (!searchInput) return
  searchInput.value = ''
  setSearchQuery('')
  searchInput.focus()
})
document.addEventListener('keydown', (event) => {
  if (!(event.ctrlKey || event.metaKey) || String(event.key).toLocaleLowerCase() !== 'f') return
  if (!searchInput || !modalEl.hidden) return
  event.preventDefault()
  searchInput.focus()
  searchInput.select()
})
let searchRefreshScheduled = false
new MutationObserver(() => {
  if (!searchQuery || searchRefreshScheduled) return
  searchRefreshScheduled = true
  requestAnimationFrame(() => {
    searchRefreshScheduled = false
    if (searchQuery) applySearch()
  })
}).observe(mainEl, { childList: true, subtree: true })

const SECTION_STATE_KEY = 'workbench.sectionState.v1'
const sectionState = (() => {
  try { return JSON.parse(localStorage.getItem(SECTION_STATE_KEY)) ?? {} } catch { return {} }
})()
for (const section of document.querySelectorAll('section[data-section]')) {
  const id = section.dataset.section
  if (sectionState[id] === false) section.classList.add('collapsed')
  const head = section.querySelector('.section-head')
  head?.addEventListener('click', (event) => {
    if (event.target.closest('button')) return
    if (searchQuery) return
    section.classList.toggle('collapsed')
    sectionState[id] = !section.classList.contains('collapsed')
    try { localStorage.setItem(SECTION_STATE_KEY, JSON.stringify(sectionState)) } catch {}
    updateScrollHint()
    requestAnimationFrame(updateScrollHint)
  })
}

function renderHumans() {
  if (humanCancelAll) humanCancelAll.hidden = humans.size === 0
  if (humans.size === 0) {
    humanSection.hidden = true
    humansEl.innerHTML = ''
    return
  }
  humanSection.hidden = false
  humansEl.innerHTML = [...humans.values()].map(request => {
    const rawUrl = String(request.url ?? '')
    const displayUrl = rawUrl.length > 120 ? rawUrl.slice(0, 120) + '…' : rawUrl
    return `<div class="human-request">
    <div class="human-title">${escapeHtml(request.displayName ?? request.adapterId ?? '业务页面')} 需要人工</div>
    <div class="human-reason">${escapeHtml(request.reason ?? '请在中间视图完成登录或验证。')}</div>
    <div class="human-url">${escapeHtml(displayUrl)}</div>
    <div class="human-actions">
      <button data-action="takeover" data-task="${escapeHtml(request.taskKey ?? '')}">接管页面</button>
      <button class="primary" data-action="done" data-id="${escapeHtml(request.id)}">我已完成，继续</button>
      <button data-action="cancel" data-id="${escapeHtml(request.id)}">忽略</button>
    </div>
  </div>`
  }).join('')
}

humansEl.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-action]')
  if (!button) return
  if (button.dataset.action === 'takeover') {
    window.workbench.takeover(button.dataset.task)
    return
  }
  if (button.dataset.action === 'done') {
    window.workbench.humanDone(button.dataset.id)
    humans.delete(button.dataset.id)
    renderHumans()
    return
  }
  if (button.dataset.action === 'cancel') {
    button.disabled = true
    const result = await window.workbench.humanCancel(button.dataset.id)
    button.disabled = false
    if (!result?.ok) {
      await showAlert(result?.error ?? '忽略失败', '人工介入')
      humanSection.hidden = humans.size === 0
      renderHumans()
      return
    }
    humans.delete(button.dataset.id)
    renderHumans()
    flashStatus('已忽略该人工请求')
  }
})

humanCancelAll?.addEventListener('click', async () => {
  const requests = [...humans.values()]
  if (requests.length === 0) return
  if (!(await showConfirm(`忽略全部 ${requests.length} 个待处理人工请求？智能体会收到取消，而不是继续。`, { title: '全部忽略', okText: '全部忽略', danger: true }))) return
  let canceled = 0
  for (const request of requests) {
    const result = await window.workbench.humanCancel(request.id)
    if (result?.ok) {
      humans.delete(request.id)
      canceled += 1
    }
  }
  renderHumans()
  flashStatus(`已忽略 ${canceled} 个请求`)
})

function attachResultActions() {
  const clear = resultEl.querySelector('button[data-clear-result]')
  clear?.addEventListener('click', async () => {
    const result = await window.workbench.clearResult()
    if (!result?.ok) {
      await showAlert(result?.error ?? '清空结果失败', '清空失败')
      return
    }
    latestResult = null
    renderResult()
  })
  for (const button of resultEl.querySelectorAll('button[data-format]')) {
    button.addEventListener('click', async () => {
      button.disabled = true
      try {
        const outcome = await window.workbench.exportResult(button.dataset.format)
        if (outcome?.ok) flashStatus('已导出：' + outcome.path, 5000)
        else if (!outcome?.canceled) await showAlert(outcome?.error ?? '导出失败', '导出失败')
      } catch (error) {
        await showAlert(String(error), '导出失败')
      } finally {
        button.disabled = false
      }
    })
  }
}

function cellText(value) {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value.length > 160 ? value.slice(0, 160) + '…' : value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  try {
    const text = JSON.stringify(value)
    return text.length > 160 ? text.slice(0, 160) + '…' : text
  } catch {
    return String(value)
  }
}

function renderResult() {
  if (!latestResult) {
    resultEl.innerHTML = '<div class="empty">暂无结果</div>'
    resultCount.textContent = '0'
    return
  }
  const rows = Array.isArray(latestResult.rows) ? latestResult.rows : []
  const columns = Array.isArray(latestResult.columns) && latestResult.columns.length > 0
    ? latestResult.columns
    : Object.keys(rows[0] ?? {}).map(key => ({ key, label: key }))
  resultCount.textContent = String(rows.length)
  const header = columns.map(column => `<th title="${escapeHtml(column.label ?? column.key)}">${escapeHtml(column.label ?? column.key)}</th>`).join('')
  const body = rows.map(row => '<tr>' + columns.map(column => {
    const value = cellText(row?.[column.key])
    return `<td title="${escapeHtml(value)}">${escapeHtml(value)}</td>`
  }).join('') + '</tr>').join('')
  resultEl.innerHTML = `<div class="result-card">
    <div class="result-title">${escapeHtml(latestResult.title ?? latestResult.adapterId ?? '结果')}</div>
    <div class="result-meta">${escapeHtml(latestResult.adapterId ?? '')} · ${rows.length} 行 · ${escapeHtml(timeOf(latestResult.capturedAt))}</div>
    <div class="result-scroll"><table class="result-table"><thead><tr>${header}</tr></thead><tbody>${body}</tbody></table></div>
    <div class="result-actions">
      <button data-format="csv">导出 CSV</button>
      <button data-format="xlsx">导出 Excel</button>
      <button data-clear-result="1">清空</button>
    </div>
  </div>`
  attachResultActions()
}

function renderCitationReport(report) {
  if (!citationReportEl) return
  if (!report?.headline) {
    citationReportEl.hidden = true
    citationReportEl.innerHTML = ''
    return
  }
  const level = report.level === 'warning' ? 'warning' : report.level === 'notice' ? 'notice' : ''
  citationReportEl.className = `citation-report${level ? ` ${level}` : ''}`
  citationReportEl.innerHTML = `<div class="citation-headline">出处检查：${escapeHtml(report.headline)}</div>${report.detail ? `<div class="citation-detail">未标注示例：${escapeHtml(report.detail)}</div>` : ''}<div class="citation-actions"><button id="citation-open">查看完整报告</button></div>`
  citationReportEl.hidden = false
  document.getElementById('citation-open')?.addEventListener('click', async () => {
    const result = await window.workbench.verifyCitations()
    if (!result?.ok) await showAlert(result?.error ?? '出处校验失败', '出处校验')
  })
}

function renderTrail() {
  trailCount.textContent = String(trailEntries.length)
  const clearTrail = document.getElementById('clear-trail')
  if (clearTrail) clearTrail.hidden = trailEntries.length === 0
  const exportTrail = document.getElementById('export-trail')
  if (exportTrail) exportTrail.hidden = trailEntries.length === 0
  if (trailEntries.length === 0) {
    trailEl.innerHTML = '<div class="empty">暂无轨迹</div>'
    return
  }
  trailEl.innerHTML = trailEntries.map((item, index) => {
    const entry = item.entry ?? {}
    const action = entry.action ?? '动作'
    const step = Number(entry.step) || index + 1
    const ok = entry.ok === false ? '（失败）' : ''
    const params = entry.params && typeof entry.params === 'object'
      ? Object.entries(entry.params).slice(0, 2).map(([key, value]) => `${key}=${String(value)}`).join(' ')
      : ''
    const thumbnail = typeof entry.thumbnail === 'string' && entry.thumbnail.startsWith('data:image/') ? entry.thumbnail : ''
    return `<div class="trail-item${thumbnail ? ' has-shot' : ''}">
      <div class="trail-text"><b>#${step} ${escapeHtml(action)}</b>${escapeHtml(ok)} ${escapeHtml(params)}<span class="time">${escapeHtml(timeOf(entry.at))}</span></div>
      ${thumbnail ? `<img class="trail-shot" data-shot-index="${index}" src="${escapeHtml(thumbnail)}" alt="步骤截图">` : ''}
    </div>`
  }).join('')
  for (const image of trailEl.querySelectorAll('.trail-shot')) {
    image.addEventListener('click', () => {
      const entry = trailEntries[Number(image.dataset.shotIndex)]?.entry
      if (typeof entry?.screenshot === 'string' && entry.screenshot) {
        void window.workbench.openArtifact(entry.screenshot)
      }
    })
  }
}

// 主进程删掉步骤截图时会同步去掉对应轨迹条目，这里重新拉一次保持一致。
async function refreshTrail() {
  const result = await window.workbench.trailSteps()
  if (!result?.ok) return
  const steps = Array.isArray(result.steps) ? result.steps : []
  trailEntries = steps.slice().reverse().map(step => ({ ...step, entry: step }))
  renderTrail()
}

document.getElementById('export-trail')?.addEventListener('click', async () => {
  const result = await window.workbench.exportTrail()
  if (!result?.ok) {
    if (!result?.canceled) await showAlert(result?.error ?? '导出失败', '导出轨迹')
    return
  }
  await showAlert(`已导出到\n${result.path}`, '导出轨迹')
})

let artifactItems = []
let trashItems = []
let diagnosticsReport = null
let artifactRefreshTimer
const artifactFilters = { query: '', kind: '', time: '', tag: '' }
let artifactMetaPath = ''
let artifactMetaPreviousFocus

function artifactSize(bytes) {
  const value = Number(bytes) || 0
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
  return `${(value / 1024 / 1024).toFixed(1)} MB`
}

function artifactMatches(item) {
  const meta = item.meta ?? {}
  const query = artifactFilters.query.toLowerCase()
  if (query) {
    const haystack = [item.name, meta.note, meta.archive].filter(Boolean).join(' ').toLowerCase()
    if (!haystack.includes(query)) return false
  }
  if (artifactFilters.kind && item.kind !== artifactFilters.kind) return false
  if (artifactFilters.tag && !(meta.tags ?? []).includes(artifactFilters.tag)) return false
  if (artifactFilters.time) {
    const at = new Date(item.at).getTime()
    const now = Date.now()
    const days = artifactFilters.time === 'today' ? 1 : artifactFilters.time === '7d' ? 7 : 30
    if (!Number.isFinite(at) || at < now - days * 86400000) return false
  }
  return true
}

function renderArtifactTagOptions() {
  if (!artifactTag) return
  const tags = [...new Set(artifactItems.flatMap(item => item.meta?.tags ?? []))].sort()
  if (artifactFilters.tag && !tags.includes(artifactFilters.tag)) artifactFilters.tag = ''
  artifactTag.innerHTML = '<option value="">全部标签</option>' + tags
    .map(tag => `<option value="${escapeHtml(tag)}">${escapeHtml(tag)}</option>`)
    .join('')
  artifactTag.value = artifactFilters.tag
}

let downloadItems = []

function downloadStateLabel(item) {
  if (item.state === 'completed') return '已完成'
  if (item.state === 'cancelled') return '已取消'
  if (item.state === 'interrupted') return '失败'
  if (item.paused) return '已暂停'
  return '下载中'
}

function renderDownloads() {
  if (!downloadsEl) return
  setText(downloadCount, String(downloadItems.length))
  if (downloadClear) downloadClear.hidden = downloadItems.length === 0
  if (downloadItems.length === 0) {
    downloadsEl.innerHTML = '<div class="empty">暂无下载</div>'
    return
  }
  downloadsEl.innerHTML = downloadItems.map(item => {
    const state = downloadStateLabel(item)
    const size = item.totalBytes > 0
      ? `${artifactSize(item.receivedBytes)} / ${artifactSize(item.totalBytes)}`
      : artifactSize(item.receivedBytes)
    const percent = item.totalBytes > 0
      ? Math.min(100, Math.round((Number(item.receivedBytes) || 0) / item.totalBytes * 100))
      : 0
    const rowClass = item.state === 'completed' ? 'done' : (item.state === 'cancelled' || item.state === 'interrupted' ? 'failed' : '')
    const actions = item.canOpen
      ? `<button class="download-action" data-download-open="${escapeHtml(item.id)}">打开</button><button class="download-action" data-download-show="${escapeHtml(item.id)}">文件夹</button>`
      : ''
    return `<div class="download-row ${rowClass}" data-download-id="${escapeHtml(item.id)}">
      <div class="download-main">
        <div class="download-name">${escapeHtml(item.filename || '下载文件')}</div>
        <div class="download-meta">${escapeHtml([state, size, item.tabLabel].filter(Boolean).join(' · '))}</div>
        <div class="download-bar"><span style="width:${percent}%"></span></div>
        ${actions ? `<div class="download-actions">${actions}</div>` : ''}
      </div>
      <button class="row-remove download-remove" data-download-remove="${escapeHtml(item.id)}" title="移除下载记录">×</button>
    </div>`
  }).join('')
}

async function refreshDownloads() {
  try {
    const result = await window.workbench.downloads()
    if (!result?.ok) return
    downloadItems = Array.isArray(result.items) ? result.items : []
    renderDownloads()
  } catch {}
}

downloadsEl?.addEventListener('click', async (event) => {
  const openButton = event.target.closest('[data-download-open]')
  if (openButton) {
    const result = await window.workbench.openDownload(openButton.dataset.downloadOpen)
    if (!result?.ok) await showAlert(result?.error ?? '打开下载文件失败', '本次下载')
    return
  }
  const showButton = event.target.closest('[data-download-show]')
  if (showButton) {
    const result = await window.workbench.showDownload(showButton.dataset.downloadShow)
    if (!result?.ok) await showAlert(result?.error ?? '定位下载文件失败', '本次下载')
    return
  }
  const removeButton = event.target.closest('[data-download-remove]')
  if (!removeButton) return
  const result = await window.workbench.removeDownload(removeButton.dataset.downloadRemove)
  if (!result?.ok) {
    await showAlert(result?.error ?? '移除下载记录失败', '本次下载')
    return
  }
  downloadItems = Array.isArray(result.items) ? result.items : downloadItems
  renderDownloads()
})

downloadClear?.addEventListener('click', async () => {
  if (!(await showConfirm('清空本次下载记录？只清列表，不删除磁盘文件。', { title: '清空下载记录', okText: '清空', danger: true }))) return
  const result = await window.workbench.clearDownloads()
  if (!result?.ok) {
    await showAlert(result?.error ?? '清空下载记录失败', '本次下载')
    return
  }
  downloadItems = Array.isArray(result.items) ? result.items : []
  renderDownloads()
})

window.workbench.onDownloads?.((items) => {
  downloadItems = Array.isArray(items) ? items : []
  renderDownloads()
})

function renderArtifacts() {
  if (!artifactsEl) return
  renderArtifactTagOptions()
  const visibleItems = artifactItems.filter(artifactMatches)
  setText(artifactCount, String(visibleItems.length))
  if (artifactClear) artifactClear.hidden = artifactItems.length === 0
  if (artifactItems.length === 0) {
    artifactsEl.innerHTML = '<div class="empty">暂无产物<button class="empty-action" data-empty-action="artifacts-dir">打开产物目录</button></div>'
    return
  }
  if (visibleItems.length === 0) {
    artifactsEl.innerHTML = '<div class="empty">没有符合筛选的产物</div>'
    return
  }
  artifactsEl.innerHTML = visibleItems.slice(0, 60).map((item, index) => {
    // 预览地址由主进程给，图片解码在渲染进程里完成，不占主进程。
    const preview = typeof item.previewUrl === 'string' && item.previewUrl.startsWith('defo-local://')
      ? item.previewUrl
      : ''
    const ext = String(item.ext || 'file').toUpperCase().slice(0, 4)
    const meta = item.meta ?? {}
    const tags = Array.isArray(meta.tags) ? meta.tags : []
    return `<div class="artifact-row" data-artifact-index="${index}">
      ${preview ? `<img class="artifact-thumb" src="${escapeHtml(preview)}" alt="" loading="lazy">` : `<span class="artifact-icon">${escapeHtml(ext)}</span>`}
      <div class="artifact-main">
        <div class="artifact-name">${escapeHtml(item.name || '')}</div>
        <div class="artifact-meta">${escapeHtml([item.kind, artifactSize(item.bytes), timeOf(item.at)].filter(Boolean).join(' · '))}</div>
        ${meta.note ? `<div class="artifact-meta">备注：${escapeHtml(meta.note)}</div>` : ''}
        ${meta.archive ? `<div class="artifact-meta">归档：${escapeHtml(meta.archive)}</div>` : ''}
        ${tags.length > 0 ? `<div class="artifact-tags">${tags.map(tag => `<span class="artifact-tag">${escapeHtml(tag)}</span>`).join('')}</div>` : ''}
        <button class="download-action artifact-action" data-artifact-meta="${index}" title="编辑标签与备注">标签</button>
      </div>
      <button class="artifact-remove row-remove" data-artifact-remove="${index}" title="删除${escapeHtml(item.kind || '产物')}">×</button>
    </div>`
  }).join('')
  for (const row of artifactsEl.querySelectorAll('[data-artifact-index]')) {
    row.addEventListener('click', () => {
      const item = visibleItems[Number(row.dataset.artifactIndex)]
      if (item?.path) void window.workbench.openArtifact(item.path)
    })
  }
  for (const button of artifactsEl.querySelectorAll('[data-artifact-meta]')) {
    button.addEventListener('click', (event) => {
      event.stopPropagation()
      const item = visibleItems[Number(button.dataset.artifactMeta)]
      if (item) openArtifactMeta(item)
    })
  }
  for (const button of artifactsEl.querySelectorAll('[data-artifact-remove]')) {
    button.addEventListener('click', async (event) => {
      event.stopPropagation()
      const item = visibleItems[Number(button.dataset.artifactRemove)]
      if (!item) return
      const kind = item.kind || '产物'
      if (!(await showConfirm(`删除${kind}「${item.name}」？会移入回收站，30 天内可恢复。`, { title: `删除${kind}`, okText: '删除', danger: true }))) return
      const result = await window.workbench.removeArtifact(item.path)
      if (!result?.ok) {
        await showAlert(result?.error ?? '删除失败', `删除${kind}`)
        return
      }
      await refreshArtifacts()
      await refreshTrail()
      flashStatus(`已删除${kind}`)
    })
  }
}

function openArtifactMeta(item) {
  artifactMetaPath = item.path
  artifactMetaPreviousFocus = document.activeElement
  artifactMetaTags.value = (item.meta?.tags ?? []).join(', ')
  artifactMetaNote.value = item.meta?.note ?? ''
  artifactMetaArchive.value = item.meta?.archive ?? ''
  artifactMetaModal.hidden = false
  artifactMetaTags.focus()
}

function closeArtifactMeta() {
  artifactMetaModal.hidden = true
  artifactMetaPath = ''
  artifactMetaPreviousFocus?.focus?.()
}

artifactMetaCancel?.addEventListener('click', closeArtifactMeta)
artifactMetaModal?.addEventListener('click', (event) => {
  if (event.target === artifactMetaModal) closeArtifactMeta()
})
artifactMetaSave?.addEventListener('click', async () => {
  if (!artifactMetaPath) return
  const result = await window.workbench.setArtifactMeta(artifactMetaPath, {
    tags: artifactMetaTags.value,
    note: artifactMetaNote.value,
    archive: artifactMetaArchive.value,
  })
  if (!result?.ok) {
    await showAlert(result?.error ?? '保存产物标签失败', '产物标签')
    return
  }
  closeArtifactMeta()
  await refreshArtifacts()
  flashStatus('已保存产物标签')
})
document.addEventListener('keydown', (event) => {
  if (artifactMetaModal?.hidden) return
  if (event.key === 'Escape') {
    event.preventDefault()
    closeArtifactMeta()
  }
}, true)

for (const [element, key] of [
  [artifactSearch, 'query'],
  [artifactKind, 'kind'],
  [artifactTime, 'time'],
  [artifactTag, 'tag'],
]) {
  element?.addEventListener('input', () => {
    artifactFilters[key] = element.value
    renderArtifacts()
  })
  element?.addEventListener('change', () => {
    artifactFilters[key] = element.value
    renderArtifacts()
  })
}

async function refreshArtifacts() {
  try {
    const result = await window.workbench.artifacts()
    if (!result?.ok) return
    artifactItems = Array.isArray(result.artifacts) ? result.artifacts : []
    renderArtifacts()
  } catch {}
}

const TRASH_TYPE_LABELS = {
  artifact: '产物',
  bookmark: '书签',
  workspace: '工作区',
  workflow: '妙招',
  toolkit: '工具包',
}

function renderTrash() {
  if (!trashEl) return
  setText(trashCount, String(trashItems.length))
  if (trashClear) trashClear.hidden = trashItems.length === 0
  if (trashItems.length === 0) {
    trashEl.innerHTML = '<div class="empty">回收站为空</div>'
    return
  }
  trashEl.innerHTML = trashItems.slice(0, 80).map((item, index) => `
    <div class="artifact-row" data-trash-index="${index}">
      <span class="artifact-icon">${escapeHtml(TRASH_TYPE_LABELS[item.type] || '条目')}</span>
      <div class="artifact-main">
        <div class="artifact-name">${escapeHtml(item.name || '未命名')}</div>
        <div class="artifact-meta">${escapeHtml([TRASH_TYPE_LABELS[item.type] || item.type, new Date(item.at).toLocaleString('zh-CN', { hour12: false })].join(' · '))}</div>
      </div>
      <button class="download-action artifact-action" data-trash-restore="${escapeHtml(item.id)}" title="恢复">恢复</button>
    </div>
  `).join('')
  for (const button of trashEl.querySelectorAll('[data-trash-restore]')) {
    button.addEventListener('click', async () => {
      const id = button.dataset.trashRestore
      button.disabled = true
      const result = await window.workbench.restoreTrash(id)
      button.disabled = false
      if (!result?.ok) {
        await showAlert(result?.error ?? '恢复失败', '回收站')
        return
      }
      await refreshTrash()
      flashStatus('已从回收站恢复')
    })
  }
}

async function refreshTrash() {
  try {
    const result = await window.workbench.trashList()
    if (!result?.ok) return
    trashItems = Array.isArray(result.items) ? result.items : []
    renderTrash()
  } catch {}
}

trashClear?.addEventListener('click', async () => {
  if (!(await showConfirm('清空回收站？里面的内容将永久删除。', { title: '清空回收站', okText: '清空', danger: true }))) return
  const result = await window.workbench.clearTrash()
  if (!result?.ok) {
    await showAlert(result?.error ?? '清空回收站失败', '回收站')
    return
  }
  await refreshTrash()
  flashStatus(`已清空回收站（${result.removed ?? 0} 项）`)
})

function formatBytes(value) {
  const bytes = Number(value) || 0
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${bytes} B`
}

function renderDiagnostics() {
  if (!diagEvents || !diagSummary) return
  const report = diagnosticsReport
  if (!report) {
    diagSummary.textContent = '读取中…'
    diagEvents.innerHTML = '<div class="empty">暂无诊断事件</div>'
    return
  }
  const worker = report.worker ?? {}
  if (diagWorker) diagWorker.textContent = worker.running ? '运行中' : '已降级'
  const memory = report.memory ?? {}
  const indexes = Array.isArray(report.indexes) ? report.indexes : []
  diagSummary.innerHTML = [
    `检索 ${worker.running ? 'worker 正常' : '回退主进程'} · 最近 ${worker.lastMs ?? 0} ms`,
    `内存 ${formatBytes(memory.rss)}（堆 ${formatBytes(memory.heapUsed)}）`,
    ...indexes.map(item => `${escapeHtml(item.name)} ${formatBytes(item.bytes)}`),
  ].map(text => `<span>${text}</span>`).join('')
  const wanted = String(diagLevel?.value ?? '')
  const consoleEvents = (Array.isArray(report.console) ? report.console : []).map(entry => ({
    at: entry.at,
    level: String(entry.level || 'log'),
    text: `[console:${entry.level || 'log'}] ${entry.text || ''}`,
  }))
  const networkEvents = (Array.isArray(report.network) ? report.network : []).map(entry => ({
    at: entry.at,
    level: entry.status >= 500 ? 'error' : entry.status >= 400 ? 'warning' : 'log',
    text: `${entry.method || 'GET'} ${entry.status || 0} ${entry.url || ''}`,
  }))
  const lines = [...consoleEvents, ...networkEvents]
    .filter(item => !wanted || item.level === wanted)
    .sort((a, b) => String(a.at).localeCompare(String(b.at)))
    .slice(-100)
  if (lines.length === 0) {
    diagEvents.innerHTML = '<div class="empty">没有符合筛选的事件</div>'
    return
  }
  diagEvents.innerHTML = lines.map((item) => {
    const level = item.level === 'error' ? 'error' : item.level === 'warning' ? 'warning' : ''
    return `<div class="diag-line ${level}">
      <div class="head">${escapeHtml([item.at, item.level].filter(Boolean).join(' · '))}</div>
      <div class="text">${escapeHtml(item.text)}</div>
    </div>`
  }).join('')
}

async function refreshDiagnostics() {
  try {
    const result = await window.workbench.diagnostics()
    if (!result?.ok) {
      diagSummary.textContent = result?.error || '诊断读取失败'
      return
    }
    diagnosticsReport = result.report
    renderDiagnostics()
  } catch {
    diagSummary.textContent = '诊断读取失败'
  }
}

diagRefresh?.addEventListener('click', () => { void refreshDiagnostics() })
diagLevel?.addEventListener('change', renderDiagnostics)
diagExport?.addEventListener('click', async () => {
  diagExport.disabled = true
  const result = await window.workbench.exportDiagnostics()
  diagExport.disabled = false
  if (!result?.ok) {
    if (!result?.canceled) await showAlert(result?.error ?? '导出诊断报告失败', '诊断')
    return
  }
  flashStatus('已导出脱敏诊断报告')
})

function scheduleArtifactRefresh() {
  clearTimeout(artifactRefreshTimer)
  artifactRefreshTimer = setTimeout(() => { void refreshArtifacts() }, 800)
}

refreshArtifactsBtn?.addEventListener('click', () => { void refreshArtifacts() })
artifactsEl?.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-empty-action="artifacts-dir"]')
  if (!button) return
  button.disabled = true
  const result = await window.workbench.openArtifactsDir()
  button.disabled = false
  if (!result?.ok) await showAlert(result?.error ?? '打开产物目录失败', '产物')
})
artifactClear?.addEventListener('click', async () => {
  const confirmText = '清空本分区里的全部文件？包括下载产物和步骤截图，会移入回收站，30 天内可恢复。'
  if (!(await showConfirm(confirmText, { title: '清空产物', okText: '清空', danger: true }))) return
  artifactClear.disabled = true
  const previousText = artifactClear.textContent
  artifactClear.textContent = '清空中…'
  const result = await window.workbench.clearArtifacts()
  artifactClear.disabled = false
  artifactClear.textContent = previousText
  await refreshArtifacts()
  await refreshTrail()
  if (!result?.ok) {
    await showAlert(result?.error ?? '清空产物失败', '清空产物')
    return
  }
  flashStatus(`已清空 ${result.removed} 个文件（下载 ${result.downloads ?? 0} · 截图 ${result.screenshots ?? 0}）`)
})

let replayGroups = []
let replayIndex = 0
let replayTimer = null

function replayCurrentGroup() {
  return replayGroups[Number(replayTaskSelect.value) || 0]
}

function stopReplayPlayback() {
  if (replayTimer) clearInterval(replayTimer)
  replayTimer = null
  if (replayPlayBtn) replayPlayBtn.textContent = reducedMotion?.matches ? '已减少动态' : '播放'
}

function renderReplay() {
  const group = replayCurrentGroup()
  if (!group) return
  const step = group.steps[replayIndex]
  if (!step) return
  const thumbnail = typeof step.thumbnail === 'string' && step.thumbnail.startsWith('data:image/') ? step.thumbnail : ''
  if (thumbnail) {
    replayShot.src = thumbnail
    replayShot.hidden = false
    replayEmpty.hidden = true
  } else {
    replayShot.hidden = true
    replayShot.removeAttribute('src')
    replayEmpty.hidden = false
  }
  const params = step.params && typeof step.params === 'object'
    ? Object.entries(step.params).slice(0, 4).map(([key, value]) => `${key}=${String(value)}`).join(' ')
    : ''
  replayMeta.textContent = `第 ${replayIndex + 1}/${group.steps.length} 步 · ${step.action || '动作'}${step.ok === false ? '（失败）' : ''}\n${params}\n${timeOf(step.at)}`
  replayPrevBtn.disabled = replayIndex <= 0
  replayNextBtn.disabled = replayIndex >= group.steps.length - 1
}

async function openReplay() {
  const result = await window.workbench.trailSteps()
  if (!result?.ok) {
    await showAlert(result?.error ?? '读取回放失败', '任务回放')
    return
  }
  const steps = Array.isArray(result.steps) ? result.steps : []
  const groups = new Map()
  for (const step of steps) {
    const key = step.taskKey || 'default'
    if (!groups.has(key)) groups.set(key, { key, label: step.taskLabel || key, steps: [] })
    groups.get(key).steps.push(step)
  }
  replayGroups = [...groups.values()].sort((a, b) => {
    const atA = a.steps[a.steps.length - 1]?.at ?? ''
    const atB = b.steps[b.steps.length - 1]?.at ?? ''
    return String(atB).localeCompare(String(atA))
  })
  if (replayGroups.length === 0) {
    await showAlert('暂无可回放步骤', '任务回放')
    return
  }
  replayTaskSelect.innerHTML = replayGroups.map((group, index) => `<option value="${index}">${escapeHtml(group.label)} · ${group.steps.length} 步</option>`).join('')
  replayIndex = 0
  stopReplayPlayback()
  renderReplay()
  replayModal.hidden = false
  replayTaskSelect.focus()
  if (replayPlayBtn) {
    const reduced = reducedMotion?.matches === true
    replayPlayBtn.disabled = reduced
    replayPlayBtn.title = reduced ? '系统已开启减少动态效果，请使用上一步/下一步' : ''
    if (reduced) replayPlayBtn.textContent = '已减少动态'
    else replayPlayBtn.textContent = '播放'
  }
}

document.getElementById('replay-trail')?.addEventListener('click', () => { void openReplay() })
replayCloseBtn?.addEventListener('click', () => { stopReplayPlayback(); replayModal.hidden = true })
replayModal?.addEventListener('click', (event) => {
  if (event.target === replayModal) {
    stopReplayPlayback()
    replayModal.hidden = true
  }
})
replayTaskSelect?.addEventListener('change', () => {
  stopReplayPlayback()
  replayIndex = 0
  renderReplay()
})
replayPrevBtn?.addEventListener('click', () => {
  stopReplayPlayback()
  if (replayIndex > 0) {
    replayIndex -= 1
    renderReplay()
  }
})
replayNextBtn?.addEventListener('click', () => {
  stopReplayPlayback()
  const group = replayCurrentGroup()
  if (group && replayIndex < group.steps.length - 1) {
    replayIndex += 1
    renderReplay()
  }
})
replayPlayBtn?.addEventListener('click', () => {
  if (reducedMotion?.matches) return
  if (replayTimer) {
    stopReplayPlayback()
    return
  }
  const group = replayCurrentGroup()
  if (!group || group.steps.length === 0) return
  if (replayIndex >= group.steps.length - 1) replayIndex = 0
  replayPlayBtn.textContent = '暂停'
  replayTimer = setInterval(() => {
    const current = replayCurrentGroup()
    if (!current || replayIndex >= current.steps.length - 1) {
      stopReplayPlayback()
      return
    }
    replayIndex += 1
    renderReplay()
  }, 1200)
})
replayShot?.addEventListener('click', () => {
  const group = replayCurrentGroup()
  const step = group?.steps?.[replayIndex]
  if (step?.screenshot) void window.workbench.openArtifact(step.screenshot)
})
reducedMotion?.addEventListener?.('change', (event) => {
  if (!event.matches) return
  stopReplayPlayback()
  if (replayPlayBtn) {
    replayPlayBtn.disabled = true
    replayPlayBtn.title = '系统已开启减少动态效果，请使用上一步/下一步'
    replayPlayBtn.textContent = '已减少动态'
  }
})
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && replayModal && !replayModal.hidden) {
    stopReplayPlayback()
    replayModal.hidden = true
  }
}, true)

window.workbench.onTasks((tasks) => {
  renderTasks(tasks)
})
window.workbench.onDshSessions((state) => {
  const id = String(state?.currentId || '')
  if (id === modelSessionId) return
  modelSessionId = id
  void refreshModelOptions(1)
})
window.workbench.onResult((result) => {
  latestResult = result
  renderResult()
})
window.workbench.onCitationReport((report) => {
  renderCitationReport(report)
})
window.workbench.onHuman((request) => {
  if (!request?.id) return
  humanSection.hidden = false
  humanSection.classList.remove('collapsed')
  humans.set(request.id, request)
  renderHumans()
})
window.workbench.onHumanResolved(({ id }) => {
  humans.delete(id)
  renderHumans()
})
document.getElementById('clear-trail')?.addEventListener('click', async () => {
  if (!(await showConfirm('清空操作轨迹及其截图文件？重启后不会恢复。', { title: '清空操作轨迹', okText: '清空', danger: true }))) return
  const result = await window.workbench.clearTrail()
  if (!result?.ok) {
    await showAlert(result?.error ?? '清空操作轨迹失败', '清空操作轨迹')
    return
  }
  trailEntries = []
  renderTrail()
  void refreshArtifacts()
  flashStatus(`已清空 ${result.entries} 条轨迹、${result.files} 个截图`)
})
window.workbench.onTrail((item) => {
  trailEntries.unshift(item)
  if (trailEntries.length > 40) trailEntries.length = 40
  renderTrail()
  scheduleArtifactRefresh()
})
window.workbench.onUpdateProgress((progress) => {
  if (progress?.phase === 'downloading') {
    setUpdatingStatus(progress.percent === undefined ? '正在下载更新…' : `正在下载更新 ${progress.percent}%`)
  } else if (progress?.phase === 'installing') {
    setUpdatingStatus('正在启动安装程序…')
  } else if (progress?.phase === 'error') {
    statusText.textContent = hostStatusText
  }
})
window.workbench.onStatus((status) => {
  const phase = status?.phase ?? 'starting'
  hostStatusText = status?.text ?? phase
  if (statusFlashTimer === undefined) statusText.textContent = hostStatusText
  dot.className = 'dot' + (phase === 'ready' ? ' ok' : phase === 'error' ? ' bad' : '')
})

renderTasks([])
renderResult()
renderHumans()
renderTrail()
void refreshModelOptions(8)
updateScrollHint()
function bookmarkHost(url) {
  try { return new URL(String(url ?? '')).hostname } catch { return '' }
}

function renderBookmarks() {
  if (!bookmarksEl) return
  const query = String(typeof searchQuery === 'string' ? searchQuery : '').trim()
  const visibleItems = query ? bookmarkItems : bookmarkItems.slice(0, bookmarkLimit)
  bookmarkCount.textContent = String(bookmarkItems.length)
  if (bookmarkClear) bookmarkClear.hidden = bookmarkItems.length === 0
  if (bookmarkItems.length === 0) {
    bookmarksEl.innerHTML = '<div class="empty">暂无书签，可点击“导入书签”从 Chrome / Edge / Firefox 读取。</div>'
    if (bookmarkMoreBtn) bookmarkMoreBtn.hidden = true
    return
  }
  bookmarksEl.innerHTML = visibleItems.map((item) => {
    const folder = String(item.folder || '').trim()
    const host = bookmarkHost(item.url)
    const meta = [folder, host].filter(Boolean).join(' · ')
    return `<div class="login-row bookmark-row">
      <button class="bookmark-main" data-bookmark-open="${escapeHtml(item.id)}" title="${escapeHtml(item.url)}">
        <span class="bookmark-title">${escapeHtml(item.title || item.url)}</span>
        <span class="bookmark-meta">${escapeHtml(meta)}</span>
      </button>
      <div class="login-actions"><button class="row-remove" data-bookmark-remove="${escapeHtml(item.id)}" title="移除书签">×</button></div>
    </div>`
  }).join('')
  if (bookmarkMoreBtn) {
    const remaining = Math.max(0, bookmarkItems.length - visibleItems.length)
    bookmarkMoreBtn.hidden = Boolean(query) || remaining === 0
    bookmarkMoreBtn.textContent = `显示更多（剩余 ${remaining}）`
  }
  for (const button of bookmarksEl.querySelectorAll('[data-bookmark-open]')) {
    button.addEventListener('click', async () => {
      const result = await window.workbench.openBookmark(button.dataset.bookmarkOpen)
      if (!result?.ok) await showAlert(result?.error ?? '打开书签失败', '书签')
    })
  }
  for (const button of bookmarksEl.querySelectorAll('[data-bookmark-remove]')) {
    button.addEventListener('click', async () => {
      if (!(await showConfirm('移除这个书签？', { title: '移除书签', okText: '移除' }))) return
      const result = await window.workbench.removeBookmark(button.dataset.bookmarkRemove)
      if (!result?.ok) await showAlert(result?.error ?? '移除书签失败', '书签')
      await loadBookmarks()
    })
  }
}

bookmarkClear?.addEventListener('click', async () => {
  if (!(await showConfirm('清空全部书签？会移入回收站，30 天内可恢复；导入按钮仍可继续使用。', { title: '清空书签', okText: '清空', danger: true }))) return
  const result = await window.workbench.clearBookmarks()
  if (!result?.ok) {
    await showAlert(result?.error ?? '清空书签失败', '清空书签')
    return
  }
  await loadBookmarks()
  flashStatus(`已清空 ${result.removed} 个书签`)
})

async function loadBookmarks(attempt = 0) {
  try {
    const result = await window.workbench.listBookmarks()
    if (!result?.ok) throw new Error(result?.error || '读取书签失败')
    bookmarkItems = Array.isArray(result.bookmarks) ? result.bookmarks : []
    renderBookmarks()
  } catch {
    if (attempt < 6) setTimeout(() => { void loadBookmarks(attempt + 1) }, 300)
  }
}

bookmarkImportBtn?.addEventListener('click', async () => {
  bookmarkImportBtn.disabled = true
  try {
    const result = await window.workbench.importBookmarks()
    if (!result?.ok) {
      await showAlert(result?.error ?? '导入书签失败', '导入书签')
      return
    }
    bookmarkLimit = 80
    await loadBookmarks()
    await showAlert(`已导入 ${result.imported} 个书签，跳过 ${result.skipped} 个。`, '导入书签')
  } catch {
    await showAlert('导入书签失败', '导入书签')
  } finally {
    bookmarkImportBtn.disabled = false
  }
})

historyImportBtn?.addEventListener('click', async () => {
  historyImportBtn.disabled = true
  try {
    const result = await window.workbench.importHistory()
    if (!result?.ok) {
      await showAlert(result?.error ?? '导入历史失败', '导入历史')
      return
    }
    await showAlert(`已导入 ${result.imported} 条浏览历史。`, '导入历史')
  } catch {
    await showAlert('导入历史失败', '导入历史')
  } finally {
    historyImportBtn.disabled = false
  }
})

function renderWorkspaces() {
  if (!workspacesEl) return
  const items = Array.isArray(workspaceState.items) ? workspaceState.items : []
  const activeWorkspace = items.find(item => item.id === workspaceState.activeId)
  const isDefaultWorkspace = workspaceState.activeId === 'default'
  if (workspaceCount) workspaceCount.textContent = activeWorkspace?.name || '默认'
  if (workspaceRenameBtn) {
    workspaceRenameBtn.disabled = isDefaultWorkspace
    workspaceRenameBtn.title = isDefaultWorkspace ? '默认工作区不能重命名' : '重命名当前工作区'
  }
  if (workspaceRemoveBtn) {
    workspaceRemoveBtn.disabled = isDefaultWorkspace
    workspaceRemoveBtn.title = isDefaultWorkspace ? '默认工作区不能删除' : '删除当前工作区，标签会移入默认工作区'
  }
  const emptyCount = items.filter(item => item.id !== 'default' && (Number(item.count) || 0) === 0).length
  if (workspaceClearEmptyBtn) {
    workspaceClearEmptyBtn.hidden = emptyCount === 0
    workspaceClearEmptyBtn.textContent = `清理空工作区（${emptyCount}）`
  }
  workspacesEl.innerHTML = items.map(item => `
    <div class="workspace-row${item.id === workspaceState.activeId ? ' active' : ''}">
      <button class="workspace-main" data-workspace-switch="${escapeHtml(item.id)}" title="切换到该工作区">
        <span class="workspace-name">${escapeHtml(item.name)}</span>
        <span class="workspace-tabs">${Number(item.count) || 0} 个标签</span>
      </button>
      ${item.id === 'default' ? '' : `<button class="workspace-remove row-remove" data-workspace-remove="${escapeHtml(item.id)}" title="删除工作区，标签会移入默认工作区" aria-label="删除工作区">×</button>`}
    </div>`).join('')
  if (workspaceAssign) {
    workspaceAssign.innerHTML = '<option value="">把当前标签移入…</option>' + items
      .filter(item => item.id !== workspaceState.activeId)
      .map(item => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`).join('')
    workspaceAssign.value = ''
  }
  for (const button of workspacesEl.querySelectorAll('[data-workspace-switch]')) {
    button.addEventListener('click', async () => {
      const result = await window.workbench.switchWorkspace(button.dataset.workspaceSwitch)
      if (!result?.ok) {
        await showAlert(result?.error ?? '切换工作区失败', '工作区')
        return
      }
      workspaceState = { activeId: result.activeId, items: result.items ?? [] }
      renderWorkspaces()
      renderHumanTabs(currentTasks)
    })
  }
  for (const button of workspacesEl.querySelectorAll('[data-workspace-remove]')) {
    button.addEventListener('click', async (event) => {
      event.stopPropagation()
      const id = button.dataset.workspaceRemove
      const item = (workspaceState.items ?? []).find(entry => entry.id === id)
      if (!item) return
      if (!(await showConfirm(`删除工作区「${item.name}」？其中的标签会移到默认工作区；工作区会移入回收站，30 天内可恢复。`, { title: '删除工作区', okText: '删除', danger: true }))) return
      button.disabled = true
      const result = await window.workbench.removeWorkspace(id)
      if (!result?.ok) {
        button.disabled = false
        await showAlert(result?.error ?? '删除工作区失败', '删除工作区')
        return
      }
      workspaceState = { activeId: result.activeId, items: result.items ?? [] }
      renderWorkspaces()
      renderHumanTabs(currentTasks)
    })
  }
  renderHumanTabs(currentTasks)
}

async function clearEmptyWorkspaces() {
  const items = Array.isArray(workspaceState.items) ? workspaceState.items : []
  const empty = items.filter(item => item.id !== 'default' && (Number(item.count) || 0) === 0)
  if (empty.length === 0) return
  const names = empty.slice(0, 8).map(item => item.name).join('、') + (empty.length > 8 ? '…' : '')
  if (!(await showConfirm(`删除 ${empty.length} 个空工作区？\n${names}`, { title: '清理空工作区', okText: '清理', danger: true }))) return
  if (workspaceClearEmptyBtn) workspaceClearEmptyBtn.disabled = true
  const result = await window.workbench.clearEmptyWorkspaces()
  if (workspaceClearEmptyBtn) workspaceClearEmptyBtn.disabled = false
  if (!result?.ok) {
    await showAlert(result?.error ?? '清理空工作区失败', '清理空工作区')
    return
  }
  workspaceState = { activeId: result.activeId, items: result.items ?? [] }
  renderWorkspaces()
  if (result.failed > 0) {
    await showAlert(`已清理 ${result.removed} 个空工作区，${result.failed} 个失败。`, '清理空工作区')
    return
  }
  flashStatus(`已清理 ${result.removed} 个空工作区`)
}

workspaceClearEmptyBtn?.addEventListener('click', () => { void clearEmptyWorkspaces() })

async function loadWorkspaces(attempt = 0) {
  try {
    const result = await window.workbench.workspaces()
    if (!result?.ok) throw new Error(result?.error || '读取工作区失败')
    workspaceState = { activeId: result.activeId || 'default', items: result.items ?? [] }
    renderWorkspaces()
  } catch {
    if (attempt < 6) setTimeout(() => { void loadWorkspaces(attempt + 1) }, 300)
  }
}

function closeWorkspaceModal() {
  if (!workspaceModal) return
  workspaceModal.hidden = true
  workspaceEditingId = ''
  if (workspaceNameInput) workspaceNameInput.value = ''
}

function openWorkspaceModal(mode = 'create', item = undefined) {
  if (!workspaceModal) return
  workspaceEditingId = mode === 'rename' ? String(item?.id ?? '') : ''
  if (workspaceModalTitle) workspaceModalTitle.textContent = mode === 'rename' ? '重命名工作区' : '新建工作区'
  if (workspaceCreateBtn) workspaceCreateBtn.textContent = mode === 'rename' ? '保存' : '创建'
  if (workspaceNameInput) workspaceNameInput.value = mode === 'rename' ? String(item?.name ?? '') : ''
  workspaceModal.hidden = false
  workspaceNameInput?.focus()
  workspaceNameInput?.select?.()
}

workspaceAddBtn?.addEventListener('click', () => openWorkspaceModal('create'))
workspaceRenameBtn?.addEventListener('click', () => {
  const active = (workspaceState.items ?? []).find(item => item.id === workspaceState.activeId)
  if (active) openWorkspaceModal('rename', active)
})
workspaceRemoveBtn?.addEventListener('click', async () => {
  if (workspaceState.activeId === 'default') {
    await showAlert('默认工作区不能删除', '删除工作区')
    return
  }
  const active = (workspaceState.items ?? []).find(item => item.id === workspaceState.activeId)
  if (!active) return
  if (!(await showConfirm(`删除工作区「${active.name}」？其中的标签会移到默认工作区；工作区会移入回收站，30 天内可恢复。`, { title: '删除工作区', okText: '删除', danger: true }))) return
  workspaceRemoveBtn.disabled = true
  try {
    const result = await window.workbench.removeWorkspace(active.id)
    if (!result?.ok) {
      await showAlert(result?.error ?? '删除工作区失败', '删除工作区')
      return
    }
    workspaceState = { activeId: result.activeId, items: result.items ?? [] }
  } finally {
    renderWorkspaces()
  }
})

workspaceCancelBtn?.addEventListener('click', closeWorkspaceModal)
workspaceModal?.addEventListener('click', (event) => {
  if (event.target === workspaceModal) closeWorkspaceModal()
})
workspaceNameInput?.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault()
    workspaceCreateBtn?.click()
  }
})
workspaceCreateBtn?.addEventListener('click', async () => {
  const name = String(workspaceNameInput?.value ?? '').trim()
  if (!name) {
    await showAlert('工作区名称不能为空', '新建工作区')
    return
  }
  workspaceCreateBtn.disabled = true
  try {
    const result = workspaceEditingId
      ? await window.workbench.renameWorkspace(workspaceEditingId, name)
      : await window.workbench.createWorkspace(name)
    if (!result?.ok) {
      await showAlert(result?.error ?? (workspaceEditingId ? '重命名工作区失败' : '新建工作区失败'), '工作区')
      return
    }
    workspaceState = { activeId: result.activeId, items: result.items ?? [] }
    renderWorkspaces()
    closeWorkspaceModal()
  } finally {
    workspaceCreateBtn.disabled = false
  }
})

workspaceAssign?.addEventListener('change', async () => {
  const id = workspaceAssign.value
  if (!id) return
  workspaceAssign.disabled = true
  try {
    const result = await window.workbench.assignWorkspace(id)
    if (!result?.ok) {
      await showAlert(result?.error ?? '移动标签失败', '工作区')
      return
    }
    workspaceState = { activeId: result.activeId, items: result.items ?? [] }
    renderWorkspaces()
  } finally {
    workspaceAssign.disabled = false
  }
})

window.workbench.onWorkspaces?.((state) => {
  workspaceState = { activeId: state?.activeId || 'default', items: state?.items ?? [] }
  renderWorkspaces()
})

function tabGroupTabLabel(tab) {
  if (tab?.url) return tabLabel(tab)
  return String(tab?.label || '页面')
}

function renderTabGroups() {
  if (!tabgroupsEl) return
  const groups = Array.isArray(tabGroupState.groups) ? tabGroupState.groups : []
  setText(tabgroupCount, String(groups.length))
  const emptyCount = groups.filter(group => (Array.isArray(group.tabs) ? group.tabs.length : 0) === 0).length
  if (tabgroupClearEmptyBtn) {
    tabgroupClearEmptyBtn.hidden = emptyCount === 0
    tabgroupClearEmptyBtn.textContent = `清理空分组（${emptyCount}）`
  }
  if (groups.length === 0) {
    tabgroupsEl.innerHTML = '<div class="empty">暂无分组</div>'
    return
  }
  tabgroupsEl.innerHTML = groups.map(group => {
    const collapsed = collapsedTabGroups.has(group.id)
    const tabs = Array.isArray(group.tabs) ? group.tabs : []
    const tabsHtml = tabs.length > 0
      ? tabs.map(tab => `<button class="task-tab${tab.active ? ' active' : ''}" data-tabgroup-tab="${escapeHtml(tab.key)}" title="${escapeHtml(tab.url || tab.label || '')}">${escapeHtml(tabGroupTabLabel(tab))}</button>`).join('')
      : '<span class="tabgroup-empty">暂无标签，可在标签右键菜单移入</span>'
    return `<div class="tabgroup${collapsed ? ' collapsed' : ''}" data-tabgroup-row="${escapeHtml(group.id)}">
      <button class="tabgroup-row" data-tabgroup-toggle="${escapeHtml(group.id)}" title="${escapeHtml(group.name)}">
        <i class="chevron"></i>
        <span class="tabgroup-color" style="background:${escapeHtml(group.color)}"></span>
        <span class="tabgroup-name">${escapeHtml(group.name)}</span>
        <span class="tabgroup-count">${tabs.length}</span>
      </button>
      <div class="tabgroup-body">
        <div class="tabgroup-tabs">${tabsHtml}</div>
        <div class="tabgroup-actions">
          <button data-tabgroup-assign="${escapeHtml(group.id)}" title="把当前标签移入该分组">移入当前标签</button>
          <button data-tabgroup-rename="${escapeHtml(group.id)}" title="重命名分组">重命名</button>
          <button class="row-remove" data-tabgroup-remove="${escapeHtml(group.id)}" title="删除分组，组内标签回到未分组" aria-label="删除分组">×</button>
        </div>
      </div>
    </div>`
  }).join('')
  for (const button of tabgroupsEl.querySelectorAll('[data-tabgroup-toggle]')) {
    button.addEventListener('click', () => {
      const id = button.dataset.tabgroupToggle
      if (collapsedTabGroups.has(id)) collapsedTabGroups.delete(id)
      else collapsedTabGroups.add(id)
      renderTabGroups()
    })
  }
  for (const button of tabgroupsEl.querySelectorAll('[data-tabgroup-tab]')) {
    button.addEventListener('click', () => window.workbench.switchTask(button.dataset.tabgroupTab))
  }
  for (const button of tabgroupsEl.querySelectorAll('[data-tabgroup-assign]')) {
    button.addEventListener('click', async () => {
      button.disabled = true
      try {
        const result = await window.workbench.assignTabGroup(button.dataset.tabgroupAssign)
        if (!result?.ok) {
          await showAlert(result?.error ?? '移入分组失败', '标签分组')
          return
        }
        applyTabGroupsState(result)
      } finally {
        button.disabled = false
      }
    })
  }
  for (const button of tabgroupsEl.querySelectorAll('[data-tabgroup-rename]')) {
    button.addEventListener('click', () => {
      const group = (tabGroupState.groups ?? []).find(item => item.id === button.dataset.tabgroupRename)
      if (group) openTabGroupModal(group)
    })
  }
  for (const button of tabgroupsEl.querySelectorAll('[data-tabgroup-remove]')) {
    button.addEventListener('click', async () => {
      const group = (tabGroupState.groups ?? []).find(item => item.id === button.dataset.tabgroupRemove)
      if (!group) return
      if (!(await showConfirm(`删除分组「${group.name}」？组内标签会回到未分组。`, { title: '删除分组', okText: '删除', danger: true }))) return
      button.disabled = true
      try {
        const result = await window.workbench.removeTabGroup(group.id)
        if (!result?.ok) {
          await showAlert(result?.error ?? '删除分组失败', '标签分组')
          return
        }
        collapsedTabGroups.delete(group.id)
        applyTabGroupsState(result)
      } finally {
        button.disabled = false
      }
    })
  }
}

function applyTabGroupsState(next) {
  if (!next || typeof next !== 'object') return
  const nextState = {
    workspaceId: String(next.workspaceId || 'default'),
    groups: Array.isArray(next.groups) ? next.groups : [],
  }
  const key = JSON.stringify([nextState.workspaceId, nextState.groups])
  if (key === tabGroupRenderKey) return
  tabGroupRenderKey = key
  tabGroupState = nextState
  renderTabGroups()
}

async function loadTabGroups(attempt = 0) {
  try {
    const result = await window.workbench.tabGroups?.()
    if (!result?.ok) throw new Error(result?.error || '读取分组失败')
    applyTabGroupsState(result)
  } catch {
    if (attempt < 6) setTimeout(() => { void loadTabGroups(attempt + 1) }, 300)
  }
}

function renderTabGroupColors() {
  if (!tabgroupColorsEl) return
  tabgroupColorsEl.innerHTML = TAB_GROUP_COLORS.map(color =>
    `<button class="tabgroup-swatch${color === tabGroupSelectedColor ? ' selected' : ''}" data-tabgroup-color="${escapeHtml(color)}" style="background:${escapeHtml(color)}" title="${escapeHtml(color)}" aria-label="颜色 ${escapeHtml(color)}"></button>`
  ).join('')
  for (const button of tabgroupColorsEl.querySelectorAll('[data-tabgroup-color]')) {
    button.addEventListener('click', () => {
      tabGroupSelectedColor = button.dataset.tabgroupColor
      renderTabGroupColors()
    })
  }
}

function openTabGroupModal(group = undefined) {
  if (!tabgroupModal) return
  tabGroupEditingId = group ? String(group.id) : ''
  tabGroupSelectedColor = TAB_GROUP_COLORS.includes(group?.color)
    ? group.color
    : TAB_GROUP_COLORS[(tabGroupState.groups?.length ?? 0) % TAB_GROUP_COLORS.length]
  if (tabgroupModalTitle) tabgroupModalTitle.textContent = group ? '重命名分组' : '新建分组'
  if (tabgroupSaveBtn) tabgroupSaveBtn.textContent = group ? '保存' : '创建'
  if (tabgroupNameInput) tabgroupNameInput.value = group?.name ?? ''
  renderTabGroupColors()
  tabgroupModal.hidden = false
  tabgroupNameInput?.focus()
  tabgroupNameInput?.select?.()
}

function closeTabGroupModal() {
  if (!tabgroupModal) return
  tabgroupModal.hidden = true
  tabGroupEditingId = ''
  if (tabgroupNameInput) tabgroupNameInput.value = ''
}

tabgroupAddBtn?.addEventListener('click', () => openTabGroupModal())
tabgroupClearEmptyBtn?.addEventListener('click', async () => {
  const groups = Array.isArray(tabGroupState.groups) ? tabGroupState.groups : []
  const empty = groups.filter(group => (Array.isArray(group.tabs) ? group.tabs.length : 0) === 0)
  if (empty.length === 0) return
  const names = empty.slice(0, 8).map(group => group.name).join('、') + (empty.length > 8 ? '…' : '')
  if (!(await showConfirm(`删除 ${empty.length} 个空分组？\n${names}`, { title: '清理空分组', okText: '清理', danger: true }))) return
  tabgroupClearEmptyBtn.disabled = true
  let removed = 0
  let failed = 0
  let lastState
  for (const group of empty) {
    const result = await window.workbench.removeTabGroup(group.id)
    if (result?.ok) {
      removed += 1
      lastState = result
      collapsedTabGroups.delete(group.id)
    } else {
      failed += 1
    }
  }
  tabgroupClearEmptyBtn.disabled = false
  if (lastState) applyTabGroupsState(lastState)
  if (failed > 0) {
    await showAlert(`已清理 ${removed} 个空分组，${failed} 个失败。`, '清理空分组')
    return
  }
  flashStatus(`已清理 ${removed} 个空分组`)
})

tabgroupAutoBtn?.addEventListener('click', async () => {
  tabgroupAutoBtn.disabled = true
  try {
    const preview = await window.workbench.previewTabOrganizer()
    if (!preview?.ok) {
      await showAlert(preview?.error ?? '生成分组建议失败', '智能分组')
      return
    }
    const suggestions = Array.isArray(preview.suggestions) ? preview.suggestions : []
    if (suggestions.length === 0) {
      await showAlert('没有找到可自动分组的内容。至少需要两个同站点或同主题的标签。', '智能分组')
      return
    }
    const lines = suggestions.map(item => `${item.name}（${item.tabKeys.length} 个标签）`).join('、')
    const ungrouped = Number(preview.ungrouped?.length) || 0
    if (!(await showConfirm(`将创建 ${suggestions.length} 个分组：\n${lines}${ungrouped ? `\n\n${ungrouped} 个标签保持未分组。` : ''}\n\n不会关闭任何标签。`, { title: '智能分组', okText: '应用分组' }))) return
    const result = await window.workbench.applyTabOrganizer()
    if (!result?.ok) {
      await showAlert(result?.error ?? '应用分组失败', '智能分组')
      return
    }
    applyTabGroupsState(result)
    if (tabgroupUndoBtn) tabgroupUndoBtn.hidden = false
    if (result.failed?.length > 0) {
      await showAlert(`已创建 ${result.created} 个分组，${result.assigned} 个标签归组，${result.failed.length} 个失败。`, '智能分组')
      return
    }
    flashStatus(`已创建 ${result.created} 个分组，${result.assigned} 个标签归组`)
  } catch (error) {
    await showAlert(String(error?.message || error), '智能分组')
  } finally {
    tabgroupAutoBtn.disabled = false
  }
})
tabgroupUndoBtn?.addEventListener('click', async () => {
  tabgroupUndoBtn.disabled = true
  try {
    const result = await window.workbench.undoTabOrganizer()
    if (!result?.ok) {
      await showAlert(result?.error ?? '撤销分组失败', '撤销上次分组')
      return
    }
    applyTabGroupsState(result)
    tabgroupUndoBtn.hidden = true
    flashStatus('已撤销上次智能分组')
  } finally {
    tabgroupUndoBtn.disabled = false
  }
})
tabgroupCancelBtn?.addEventListener('click', closeTabGroupModal)
tabgroupModal?.addEventListener('click', (event) => {
  if (event.target === tabgroupModal) closeTabGroupModal()
})
tabgroupNameInput?.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault()
    tabgroupSaveBtn?.click()
  }
})
tabgroupSaveBtn?.addEventListener('click', async () => {
  const name = String(tabgroupNameInput?.value ?? '').trim()
  if (!name) {
    await showAlert('分组名称不能为空', tabGroupEditingId ? '重命名分组' : '新建分组')
    return
  }
  tabgroupSaveBtn.disabled = true
  try {
    const result = tabGroupEditingId
      ? await window.workbench.renameTabGroup(tabGroupEditingId, name, tabGroupSelectedColor)
      : await window.workbench.createTabGroup(name, tabGroupSelectedColor)
    if (!result?.ok) {
      await showAlert(result?.error ?? (tabGroupEditingId ? '重命名分组失败' : '新建分组失败'), '标签分组')
      return
    }
    applyTabGroupsState(result)
    closeTabGroupModal()
  } finally {
    tabgroupSaveBtn.disabled = false
  }
})

window.workbench.onTabGroups?.((state) => {
  applyTabGroupsState(state)
})

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && workspaceModal && !workspaceModal.hidden) {
    event.stopPropagation()
    closeWorkspaceModal()
    return
  }
  if (event.key === 'Escape' && tabgroupModal && !tabgroupModal.hidden) {
    event.stopPropagation()
    closeTabGroupModal()
  }
}, true)

function applyUiSettingsLabels() {
  if (toggleSelectionBtn) toggleSelectionBtn.textContent = `划词问 AI：${uiSettingsState.selectionEntry === false ? '关' : '开'}`
  if (toggleAiPanelBtn) toggleAiPanelBtn.textContent = `AI 面板：${uiSettingsState.aiPanel === false ? '隐藏' : '显示'}`
  if (toggleVerticalTabsBtn) toggleVerticalTabsBtn.textContent = `垂直标签：${uiSettingsState.verticalTabs === true ? '开' : '关'}`
  if (toggleDeepIndexBtn) toggleDeepIndexBtn.textContent = `深度索引：${uiSettingsState.deepIndex === true ? '开' : '关'}`
  if (toggleModelPinpointBtn) toggleModelPinpointBtn.textContent = `模型指认：${uiSettingsState.modelPinpoint === true ? '开' : '关'}`
  if (verticalTabsSection) verticalTabsSection.hidden = uiSettingsState.verticalTabs !== true
}

async function loadUiSettings(attempt = 0) {
  try {
    const result = await window.workbench.uiSettings()
    if (!result?.ok) throw new Error(result?.error || '读取设置失败')
    uiSettingsState = { ...uiSettingsState, ...(result.settings ?? {}) }
    applyUiSettingsLabels()
  } catch {
    if (attempt < 6) setTimeout(() => { void loadUiSettings(attempt + 1) }, 300)
  }
}

async function toggleUiSetting(key) {
  const value = uiSettingsState[key] !== true
  try {
    const result = await window.workbench.setUiSetting(key, value)
    if (!result?.ok) {
      await showAlert(result?.error ?? '设置失败', '设置')
      return
    }
    uiSettingsState = { ...uiSettingsState, ...(result.settings ?? {}) }
    applyUiSettingsLabels()
  } catch {
    await showAlert('设置失败', '设置')
  }
}

toggleSelectionBtn?.addEventListener('click', () => { void toggleUiSetting('selectionEntry') })
toggleAiPanelBtn?.addEventListener('click', () => { void toggleUiSetting('aiPanel') })
toggleVerticalTabsBtn?.addEventListener('click', () => { void toggleUiSetting('verticalTabs') })
toggleDeepIndexBtn?.addEventListener('click', () => { void toggleUiSetting('deepIndex') })
toggleModelPinpointBtn?.addEventListener('click', () => { void toggleUiSetting('modelPinpoint') })
clearDeepIndexBtn?.addEventListener('click', async () => {
  const result = await window.workbench.clearDeepIndex()
  if (!result?.ok) {
    await showAlert(result?.error ?? '清空正文索引失败', '深度索引')
    return
  }
  flashStatus(`已清除 ${result.removed ?? 0} 条正文`)
})
window.workbench.onUiSettings?.((settings) => {
  uiSettingsState = { ...uiSettingsState, ...(settings ?? {}) }
  applyUiSettingsLabels()
})

bookmarkMoreBtn?.addEventListener('click', () => {
  bookmarkLimit += 80
  renderBookmarks()
})

// 主进程任何一处改了数据都会推一个主题过来，左栏按主题重绘，
// 保证「加完 / 删完 / 清完」之后列表不会停留在旧状态。
window.workbench.onRailRefresh?.((topic) => {
  const handlers = {
    artifacts: () => { void refreshArtifacts(); void refreshTrail() },
    bookmarks: () => { void loadBookmarks() },
    'data-flow': () => { void refreshDataFlow() },
    diagnostics: () => { void refreshDiagnostics() },
    downloads: () => { void refreshDownloads() },
    login: () => { void refreshLoginProfiles(); void refreshLoginHealth() },
    passwords: () => { void refreshPasswords() },
    policy: () => { void loadPolicy() },
    'site-toolkits': () => { void refreshSiteToolkits() },
    'tab-groups': () => { void loadTabGroups() },
    trail: () => { void refreshTrail() },
    trash: () => { void refreshTrash() },
    workflows: () => { void refreshWorkflows() },
    workspaces: () => { void loadWorkspaces() },
  }
  const handler = handlers[topic]
  if (handler) handler()
})

void loadWorkspaces()
void loadTabGroups()
void loadUiSettings()
void loadBookmarks()
void refreshLoginProfiles()
void refreshPasswords()
void refreshAgentAccess()
void refreshDataFlow()
void refreshWorkflows()
void refreshSiteToolkits()
void refreshSchedules()
void refreshArtifacts()
void refreshTrash()
void refreshDiagnostics()
void refreshDownloads()