import { randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { WebContentsView } from 'electron'
import { DEFO_MARK_DATA_URL } from './defo-mark-data.js'
import { PerPageDownloadQueue } from './download-queue.js'
import { waitForDownload } from './download-waiter.js'
import { canDismissTask, isTaskStatus, normalizeTaskTodos } from './task-status.js'
import { pickHumanSeedUrl } from './view-seed.js'

const MAX_CONSOLE = 200
const MAX_NETWORK = 200
const MAX_TRAIL = 100
const MAX_AGENT_TASKS = Math.max(1, Number(process.env.DEFO_MAX_AGENT_TASKS) || 32)
const MAX_TASK_VIEWS = Math.max(1, Number(process.env.DEFO_MAX_TASK_VIEWS) || 16)
const MIN_PAGE_FONT_SIZE = 13
const PAGE_PRELOAD = join(import.meta.dirname, 'page-preload.cjs')

function nowIso() {
  return new Date().toISOString()
}

function textOfConsoleArg(arg) {
  if (arg === undefined || arg === null) return ''
  if ('value' in arg) return String(arg.value)
  if ('description' in arg) return String(arg.description)
  return String(arg.type ?? '')
}

/**
 * The Electron-main half of dsh-browser-plus's ElectronBrowserViewHost.
 * It owns real WebContentsView objects and speaks CDP through webContents.debugger.
 */
export class WorkbenchViewHost {
  constructor({ window, getCenterBounds, onTasks, onTrail, onAddress, onViewAdded, onPageVisited, trailDir }) {
    this.window = window
    this.getCenterBounds = getCenterBounds
    this.trailDir = trailDir
    this.onTasks = onTasks
    this.onTrail = onTrail
    this.onAddress = onAddress
    this.onViewAdded = onViewAdded
    this.onPageVisited = onPageVisited
    this.views = new Map()
    this.taskStates = new Map()
    this.visibleTaskKey = undefined
    this.activeViewByTask = new Map()
    this.sequence = 0
    this.humanSeq = 0
    this.defaultHumanWorkspaceId = 'default'
    this.downloadQueue = new PerPageDownloadQueue()
  }

  layout() {
    const bounds = this.getCenterBounds()
    for (const record of this.views.values()) {
      record.view.setBounds(bounds)
    }
  }

  ensureTask(key, label = '', kind = 'agent') {
    let state = this.taskStates.get(key)
    if (!state) {
      state = {
        key,
        label,
        kind,
        status: 'idle',
        control: kind === 'human' ? 'human' : 'agent',
        paused: false,
        ...(kind === 'human' ? { workspaceId: this.defaultHumanWorkspaceId || 'default' } : {}),
        updatedAt: Date.now(),
        latestAction: undefined,
        error: undefined,
        todos: [],
      }
      this.taskStates.set(key, state)
    } else {
      if (kind === 'human') state.kind = 'human'
      if (label && state.label !== label) {
        state.label = label
        state.updatedAt = Date.now()
      }
    }
    return state
  }

  taskInfo(key) {
    const state = this.ensureTask(key)
    const activeId = this.activeViewByTask.get(key)
    const record = activeId !== undefined
      ? this.views.get(activeId)
      : [...this.views.values()].find(item => item.key === key)
    return {
      key,
      label: state.label ?? '',
      kind: state.kind ?? 'agent',
      active: key === this.visibleTaskKey,
      tabs: [...this.views.values()].filter(item => item.key === key).length,
      tabsInfo: [...this.views.values()]
        .filter(item => item.key === key)
        .map(item => ({
          id: item.id,
          label: item.label || '',
          url: /^(about:blank|data:)/i.test(item.url) ? '' : item.url,
          favicon: typeof item.favicon === 'string' ? item.favicon : '',
          active: item.id === activeId,
        })),
      status: state.status,
      dismissable: canDismissTask(state.kind, state.status),
      control: state.control,
      paused: state.paused === true,
      todos: normalizeTaskTodos(state.todos),
      ...(state.kind === 'human' ? { workspaceId: state.workspaceId || 'default' } : {}),
      ...(state.kind === 'human' && state.groupId ? { groupId: state.groupId } : {}),
      ...(record?.url && !/^(about:blank|data:)/i.test(record.url) ? { url: record.url } : {}),
      ...(record?.favicon ? { favicon: record.favicon } : {}),
      ...(state.latestAction !== undefined ? { latestAction: state.latestAction } : {}),
      updatedAt: state.updatedAt,
      ...(state.error !== undefined ? { error: state.error } : {}),
    }
  }

  publishTasks() {
    const tasks = [...this.taskStates.keys()].map(key => this.taskInfo(key))
    this.onTasks?.(tasks)
  }

  showById(id) {
    const record = this.views.get(id)
    if (!record) return
    for (const [otherId, other] of this.views) {
      other.view.setVisible(otherId === id)
    }
    this.visibleTaskKey = record.key
    this.activeViewByTask.set(record.key, id)
    this.publishTasks()
    this.sendAddress()
  }

  setVisibleTask(key) {
    const id = this.activeViewByTask.get(key)
    if (id !== undefined) this.showById(id)
  }

  createView(id, key = 'default', label = '', options = {}) {
    if (!id || typeof id !== 'string') throw new Error('createView: id must be a non-empty string')
    const separator = key.indexOf('::')
    const profileKey = separator > 0 ? key.slice(0, separator) : 'default'
    const partition = `persist:workbench-${profileKey.replace(/[^A-Za-z0-9_-]/g, '-')}`
    const kind = options.kind === 'human' ? 'human' : 'agent'
    const keyViews = [...this.views.values()].filter(record => record.key === key).length
    if (keyViews >= MAX_TASK_VIEWS) {
      throw new Error(`task tab limit reached (${MAX_TASK_VIEWS}); close a tab first`)
    }
    if (kind !== 'human' && !this.taskStates.has(key)) {
      const agentTasks = [...this.taskStates.values()].filter(state => state.kind !== 'human').length
      if (agentTasks >= MAX_AGENT_TASKS) {
        throw new Error(`agent task limit reached (${MAX_AGENT_TASKS}); close an idle task first`)
      }
    }
    this.ensureTask(key, label, kind)
    const view = new WebContentsView({
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        partition,
        minimumFontSize: MIN_PAGE_FONT_SIZE,
        backgroundThrottling: false,
        ...(kind === 'human' ? { preload: PAGE_PRELOAD } : {}),
      },
    })
    view.setBackgroundColor('#ffffff')
    view.setVisible(false)
    view.setBounds(this.getCenterBounds())
    this.window.contentView.addChildView(view)
    this.onViewAdded?.()

    const record = {
      id,
      key,
      profileKey,
      kind,
      label,
      url: '',
      favicon: '',
      view,
      console: [],
      network: [],
      networkPending: new Map(),
      networkById: new Map(),
      dialog: null,
      dialogPolicy: { behavior: 'accept' },
      seedLoad: null,
    }
    this.views.set(id, record)
    this.activeViewByTask.set(key, id)
    this.attachDebugger(record)
    this.watchNavigation(record)
    if (kind !== 'human' && keyViews === 0) {
      const visible = this.views.get(this.activeViewByTask.get(this.visibleTaskKey) ?? '')
      const seedUrl = pickHumanSeedUrl([...this.views.values()], {
        preferKey: visible?.kind === 'human' ? visible.key : '',
        workspaceId: this.defaultHumanWorkspaceId || 'default',
        workspaceOf: taskKey => this.taskStates.get(taskKey)?.workspaceId,
      })
      if (seedUrl) {
        record.url = seedUrl
        record.seedLoad = view.webContents.loadURL(seedUrl).catch(() => {})
      }
    }
    if (this.visibleTaskKey === undefined || this.visibleTaskKey === key) {
      this.visibleTaskKey = key
      this.showById(id)
    } else {
      this.publishTasks()
    }
    this.sendAddress()
    return { id }
  }

  attachDebugger(record) {
    const { view } = record
    try {
      view.webContents.debugger.attach('1.3')
    } catch (error) {
      if (!String(error).includes('already attached')) {
        record.console.push({ level: 'error', text: `debugger.attach: ${String(error)}`, at: nowIso() })
      }
    }
    const debuggerApi = view.webContents.debugger
    debuggerApi.on('message', (_event, method, params) => {
      this.onDebuggerMessage(record, method, params)
    })
    for (const domain of ['Page.enable', 'Runtime.enable', 'Network.enable']) {
      debuggerApi.sendCommand(domain).catch(() => {})
    }
  }

  onDebuggerMessage(record, method, params) {
    if (method === 'Runtime.consoleAPICalled') {
      const text = (params.args ?? []).map(textOfConsoleArg).join(' ')
      record.console.push({ level: params.type ?? 'log', text, at: nowIso() })
      if (record.console.length > MAX_CONSOLE) record.console.splice(0, record.console.length - MAX_CONSOLE)
      return
    }
    if (method === 'Runtime.exceptionThrown') {
      const detail = params.exceptionDetails ?? {}
      const text = detail.exception?.description ?? detail.text ?? 'uncaught exception'
      record.console.push({ level: 'error', text: String(text), at: nowIso() })
      if (record.console.length > MAX_CONSOLE) record.console.splice(0, record.console.length - MAX_CONSOLE)
      return
    }
    if (method === 'Network.requestWillBeSent') {
      const request = params.request ?? {}
      const requestId = String(params.requestId ?? '')
      if (requestId && request.url && !params.redirectResponse) {
        record.networkPending.set(requestId, {
          method: String(request.method ?? ''),
          url: String(request.url),
          startedAt: Date.now(),
          at: nowIso(),
        })
        if (record.networkPending.size > MAX_NETWORK) {
          record.networkPending.delete(record.networkPending.keys().next().value)
        }
      }
      return
    }
    if (method === 'Network.responseReceived') {
      const response = params.response ?? {}
      const requestId = String(params.requestId ?? '')
      const pending = record.networkPending.get(requestId)
      const entry = {
        method: pending?.method ?? '',
        url: String(response.url ?? ''),
        status: typeof response.status === 'number' ? response.status : undefined,
        mime: String(response.mimeType ?? ''),
        kind: String(params.type ?? ''),
        at: pending?.at ?? nowIso(),
      }
      record.network.push(entry)
      record.networkById.set(requestId, { entry, startedAt: pending?.startedAt ?? Date.now() })
      record.networkPending.delete(requestId)
      if (record.network.length > MAX_NETWORK) record.network.splice(0, record.network.length - MAX_NETWORK)
      if (record.networkById.size > MAX_NETWORK) {
        record.networkById.delete(record.networkById.keys().next().value)
      }
      return
    }
    if (method === 'Network.loadingFinished') {
      const requestId = String(params.requestId ?? '')
      const tracked = record.networkById.get(requestId)
      if (tracked) {
        tracked.entry.ms = Math.max(0, Date.now() - tracked.startedAt)
        record.networkById.delete(requestId)
      }
      return
    }
    if (method === 'Network.loadingFailed') {
      const requestId = String(params.requestId ?? '')
      const pending = record.networkPending.get(requestId)
      if (pending) {
        record.network.push({
          method: pending.method,
          url: pending.url,
          failed: String(params.errorText ?? 'request failed'),
          kind: String(params.type ?? ''),
          at: pending.at,
          ms: Math.max(0, Date.now() - pending.startedAt),
        })
        if (record.network.length > MAX_NETWORK) record.network.splice(0, record.network.length - MAX_NETWORK)
      }
      record.networkPending.delete(requestId)
      record.networkById.delete(requestId)
      return
    }
    if (method === 'Page.javascriptDialogOpening') {
      record.dialog = {
        type: String(params.type ?? ''),
        message: String(params.message ?? ''),
        ...(typeof params.defaultPrompt === 'string' ? { prompt: params.defaultPrompt } : {}),
      }
      const policy = record.dialogPolicy ?? { behavior: 'accept' }
      record.view.webContents.debugger.sendCommand('Page.handleJavaScriptDialog', {
        accept: policy.behavior !== 'dismiss',
        ...(policy.promptText !== undefined ? { promptText: policy.promptText } : {}),
      }).catch(() => {})
    }
  }

  watchNavigation(record) {
    const contents = record.view.webContents
    contents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) {
        void contents.loadURL(url).catch(() => {})
      }
      return { action: 'deny' }
    })
    contents.on('will-navigate', (event, url) => {
      if (!/^(https?|about|data):/i.test(url)) event.preventDefault()
    })
    const updateAddress = () => {
      record.url = contents.getURL()
      this.publishTasks()
      if (this.activeRecord() === record) this.sendAddress()
    }
    contents.on('did-navigate', updateAddress)
    contents.on('did-navigate-in-page', updateAddress)
    contents.on('did-start-loading', updateAddress)
    contents.on('did-stop-loading', updateAddress)
    contents.on('did-finish-load', () => {
      if (record.kind === 'human') this.onPageVisited?.(record)
    })
    contents.on('page-favicon-updated', (_event, favicons) => {
      const icon = Array.isArray(favicons) ? String(favicons[0] ?? '') : ''
      if (icon === record.favicon) return
      record.favicon = icon
      this.publishTasks()
    })
    contents.on('page-title-updated', (_event, title) => {
      const text = String(title ?? '').trim()
      if (!text) return
      const state = this.ensureTask(record.key)
      if (state.kind === 'human' || !state.label || state.label.startsWith('session-')) {
        state.label = text
        state.updatedAt = Date.now()
        this.publishTasks()
      }
      updateAddress()
    })
    contents.on('unresponsive', () => {
      record.console.push({ level: 'error', text: 'renderer unresponsive', at: nowIso() })
      if (record.console.length > MAX_CONSOLE) record.console.shift()
    })
    contents.on('responsive', () => {
      record.console.push({ level: 'log', text: 'renderer responsive again', at: nowIso() })
      if (record.console.length > MAX_CONSOLE) record.console.shift()
    })
    contents.on('render-process-gone', (_event, details) => {
      const reason = String(details?.reason ?? 'unknown')
      record.console.push({ level: 'error', text: `render-process-gone: ${reason}`, at: nowIso() })
      if (record.console.length > MAX_CONSOLE) record.console.shift()
      if (reason === 'clean-exit') return
      const now = Date.now()
      if (record.lastCrashReloadAt && now - record.lastCrashReloadAt < 10_000) return
      record.lastCrashReloadAt = now
      setTimeout(() => {
        try { contents.reload() } catch {}
      }, 250)
    })
  }

  destroyView(id) {
    const record = this.views.get(id)
    if (!record) return
    this.views.delete(id)
    try {
      this.window.contentView.removeChildView(record.view)
    } catch {}
    try {
      if (record.view.webContents.debugger.isAttached()) record.view.webContents.debugger.detach()
    } catch {}
    try {
      record.view.webContents.close()
    } catch {}
    if (this.activeViewByTask.get(record.key) === id) {
      const next = [...this.views.values()].find(item => item.key === record.key)
      if (next) this.activeViewByTask.set(record.key, next.id)
      else this.activeViewByTask.delete(record.key)
    }
    if (this.visibleTaskKey === record.key && !this.activeViewByTask.has(record.key)) {
      const nextKey = [...this.views.values()][0]?.key
      this.visibleTaskKey = nextKey
      if (nextKey !== undefined) this.setVisibleTask(nextKey)
    }
    this.publishTasks()
    this.sendAddress()
  }

  closeHumanTask(key) {
    if (typeof key !== 'string' || key === '') return { ok: false, error: '无效的浏览标签' }
    const records = [...this.views.values()].filter(record => record.key === key && record.kind === 'human')
    if (records.length === 0 && !this.taskStates.has(key)) return { ok: false, error: '浏览标签不存在' }
    const workspaceId = this.defaultHumanWorkspaceId || 'default'
    const humanKeys = [...this.taskStates.keys()].filter((taskKey) => {
      const state = this.taskStates.get(taskKey)
      return state?.kind === 'human' && (state.workspaceId || 'default') === workspaceId
    })
    const closingIndex = humanKeys.indexOf(key)
    const wasVisible = this.visibleTaskKey === key
    for (const record of records) this.destroyView(record.id)
    this.taskStates.delete(key)
    if (wasVisible) {
      const candidates = []
      if (closingIndex > 0) candidates.push(humanKeys[closingIndex - 1])
      if (closingIndex >= 0 && closingIndex + 1 < humanKeys.length) candidates.push(humanKeys[closingIndex + 1])
      let nextHuman = candidates
        .map(candidate => [...this.views.values()].find(record => record.key === candidate && record.kind === 'human'))
        .find(Boolean)
      if (!nextHuman) {
        const id = this.createHumanTab({ workspaceId })
        nextHuman = this.views.get(id)
      }
      if (nextHuman) this.setVisibleTask(nextHuman.key)
    }
    this.publishTasks()
    this.sendAddress()
    return { ok: true }
  }

  switchTaskTab(key, viewId) {
    if (typeof key !== 'string' || typeof viewId !== 'string') return { ok: false, error: '无效的标签' }
    const record = this.views.get(viewId)
    if (!record || record.key !== key) return { ok: false, error: '标签不属于该任务' }
    this.showById(viewId)
    return { ok: true }
  }

  promoteTaskTab(key, viewId, workspaceId) {
    if (typeof key !== 'string' || key === '') return { ok: false, error: '无效的任务' }
    const views = [...this.views.values()].filter(record => record.key === key)
    const record = (viewId !== undefined ? this.views.get(viewId) : undefined)
      ?? views.find(item => item.id === this.activeViewByTask.get(key))
      ?? views[0]
    if (!record) return { ok: false, error: '任务没有可保留的页面' }
    if (!record.url || /^(about:blank|data:)/i.test(record.url)) return { ok: false, error: '当前页面还没有可保留的地址' }
    const task = this.taskInfo(key)
    const id = this.createHumanTab({
      profileKey: record.profileKey === 'default' ? undefined : record.profileKey,
      label: `结果 · ${task.label || '任务'}`,
      url: record.url,
      workspaceId,
      forceNew: true,
    })
    return { ok: true, id, url: record.url }
  }

  stopTask(key) {
    if (typeof key !== 'string' || key === '') return { ok: false, error: '无效的任务' }
    const views = [...this.views.values()].filter(record => record.key === key)
    if (views.length === 0) return { ok: false, error: '任务不存在' }
    let stopped = 0
    for (const record of views) {
      try {
        record.view.webContents.stop()
        stopped += 1
      } catch {}
    }
    this.updateTask(key, { latestAction: '已停止页面加载' })
    return { ok: true, stopped }
  }

  dismissTask(key) {
    if (typeof key !== 'string' || key === '') return { ok: false, error: '无效的任务' }
    const state = this.taskStates.get(key)
    if (!state || state.kind === 'human') return { ok: false, error: '任务不存在' }
    if (!canDismissTask(state.kind, state.status)) {
      return { ok: false, error: '任务仍在执行，暂不能关闭' }
    }
    const ids = [...this.views.entries()].filter(([, record]) => record.key === key).map(([id]) => id)
    for (const id of ids) this.destroyView(id)
    this.taskStates.delete(key)
    this.publishTasks()
    this.sendAddress()
    return { ok: true }
  }

  setHumanWorkspace(key, workspaceId) {
    const state = this.taskStates.get(key)
    if (!state || state.kind !== 'human') return { ok: false, error: '浏览标签不存在' }
    const nextWorkspaceId = String(workspaceId || 'default')
    const changed = (state.workspaceId || 'default') !== nextWorkspaceId
    state.workspaceId = nextWorkspaceId
    for (const record of this.views.values()) {
      if (record.kind === 'human' && record.key === key) {
        record.workspaceId = state.workspaceId
        // 分组按工作区隔离，标签跨工作区移动后回到未分组。
        if (changed) delete record.groupId
      }
    }
    if (changed) delete state.groupId
    this.publishTasks()
    return { ok: true, workspaceId: state.workspaceId }
  }

  setHumanGroup(key, groupId) {
    const state = this.taskStates.get(key)
    if (!state || state.kind !== 'human') return { ok: false, error: '浏览标签不存在' }
    const next = String(groupId ?? '').trim()
    if (next) state.groupId = next
    else delete state.groupId
    for (const record of this.views.values()) {
      if (record.kind === 'human' && record.key === key) {
        if (next) record.groupId = next
        else delete record.groupId
      }
    }
    state.updatedAt = Date.now()
    this.publishTasks()
    return { ok: true, groupId: state.groupId ?? '' }
  }

  getRecord(id) {
    return this.views.get(id)
  }

  activeRecord() {
    if (this.visibleTaskKey !== undefined) {
      const id = this.activeViewByTask.get(this.visibleTaskKey)
      const record = id !== undefined ? this.views.get(id) : undefined
      if (record) return record
    }
    const human = [...this.views.values()].find(record => record.kind === 'human')
    return human ?? [...this.views.values()][0]
  }

  addressState() {
    const record = this.activeRecord()
    if (!record) return { url: '', title: '', canGoBack: false, canGoForward: false, loading: false }
    const contents = record.view.webContents
    let canGoBack = false
    let canGoForward = false
    try {
      canGoBack = contents.navigationHistory.canGoBack()
      canGoForward = contents.navigationHistory.canGoForward()
    } catch {}
    const rawUrl = contents.getURL() || record.url || ''
    const url = /^(about:blank|data:)/i.test(rawUrl) ? '' : rawUrl
    return {
      url,
      title: contents.getTitle() || record.label || '',
      canGoBack,
      canGoForward,
      loading: contents.isLoading(),
    }
  }

  sendAddress() {
    this.onAddress?.(this.addressState())
  }

  normalizeAddress(value) {
    const text = String(value ?? '').trim()
    if (text === '') return undefined
    if (/^https?:\/\//i.test(text)) return text
    if (/^[a-z][a-z0-9+.-]*:/i.test(text)) return undefined
    if (/^(localhost|\d{1,3}(\.\d{1,3}){3})(:\d+)?(\/|$)/i.test(text)) return `http://${text}`
    if (/^[\w-]+(\.[\w-]+)+([/:?#]|$)/.test(text)) return `https://${text}`
    return undefined
  }

  async navigateActive(value) {
    const url = this.normalizeAddress(value)
    if (url === undefined) return { ok: false, error: '请输入有效的 http/https 网址' }
    let record = this.activeRecord()
    if (!record) {
      const id = this.createHumanTab()
      record = this.views.get(id)
    }
    if (!record) return { ok: false, error: '没有可用的浏览视图' }
    this.showById(record.id)
    try {
      await record.view.webContents.loadURL(url)
      return { ok: true, url }
    } catch (error) {
      return { ok: false, error: String(error) }
    }
  }

  createHumanTab(options = {}) {
    const profileKey = typeof options.profileKey === 'string' && options.profileKey !== '' ? options.profileKey : undefined
    const workspaceId = typeof options.workspaceId === 'string' && options.workspaceId !== ''
      ? options.workspaceId
      : (this.defaultHumanWorkspaceId || 'default')
    const label = typeof options.label === 'string' && options.label !== '' ? options.label : '我的浏览'
    const groupId = typeof options.groupId === 'string' && options.groupId !== '' ? options.groupId : ''
    const forceNew = options.forceNew === true
    if (!forceNew && profileKey !== undefined) {
      const existing = [...this.views.values()].find(record => record.kind === 'human' && record.profileKey === profileKey && (record.workspaceId || 'default') === workspaceId)
      if (existing) {
        this.showById(existing.id)
        if (typeof options.url === 'string' && options.url !== '') {
          void existing.view.webContents.loadURL(options.url).catch(() => {})
        }
        return existing.id
      }
    } else if (!forceNew && options.reuseAny !== false) {
      const existing = [...this.views.values()].find(record => record.kind === 'human' && (record.workspaceId || 'default') === workspaceId)
      if (existing) {
        this.showById(existing.id)
        return existing.id
      }
    }
    const seq = ++this.humanSeq
    const id = `human:${randomUUID()}`
    const key = profileKey === undefined ? `human-${seq}` : `${profileKey}::human-${seq}`
    this.createView(id, key, label, { kind: 'human' })
    const record = this.views.get(id)
    if (record) {
      record.workspaceId = workspaceId
      if (groupId) record.groupId = groupId
    }
    const state = this.ensureTask(key)
    state.workspaceId = workspaceId
    if (groupId) state.groupId = groupId
    if (typeof options.url === 'string' && options.url !== '') {
      if (record) record.url = options.url
      void this.views.get(id)?.view.webContents.loadURL(options.url).catch(() => {})
    } else {
      this.loadStartPage(id)
    }
    this.showById(id)
    return id
  }

  loadStartPage(id) {
    const record = this.views.get(id)
    if (!record) return
    const html = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#ffffff;color:#1f2937;font:14px/1.7 -apple-system,BlinkMacSystemFont,'Segoe UI','Microsoft YaHei',sans-serif;display:grid;place-items:center;height:100vh">
      <div style="text-align:center;max-width:520px;padding:24px">
        <img src="${DEFO_MARK_DATA_URL}" alt="" style="width:48px;height:48px;border-radius:14px;display:block;margin:0 auto 16px">
        <div style="font-size:20px;font-weight:650;margin-bottom:8px">输入网址开始浏览</div>
      </div></body>`
    record.view.webContents.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html)).catch(() => {})
  }

  back() {
    const record = this.activeRecord()
    try {
      if (record?.view.webContents.navigationHistory.canGoBack()) record.view.webContents.navigationHistory.goBack()
    } catch {}
  }

  forward() {
    const record = this.activeRecord()
    try {
      if (record?.view.webContents.navigationHistory.canGoForward()) record.view.webContents.navigationHistory.goForward()
    } catch {}
  }

  reload() {
    try { this.activeRecord()?.view.webContents.reload() } catch {}
  }

  stop() {
    try { this.activeRecord()?.view.webContents.stop() } catch {}
  }

  async waitForSeedLoad(id, timeoutMs = 5000) {
    const record = this.views.get(id)
    if (!record?.seedLoad) return
    await Promise.race([
      record.seedLoad,
      new Promise(resolve => setTimeout(resolve, timeoutMs)),
    ])
  }

  async sendCommand(id, method, params = {}) {
    const record = this.views.get(id)
    if (!record) throw new Error(`view ${id} does not exist`)
    const debuggerApi = record.view.webContents.debugger
    if (!debuggerApi.isAttached()) {
      throw new Error(`view ${id} debugger is not attached`)
    }
    return await debuggerApi.sendCommand(method, params)
  }

  async snapshotFrames(id) {
    const record = this.views.get(id)
    if (!record) throw new Error(`view ${id} does not exist`)
    const mainFrame = record.view.webContents.mainFrame
    let mainOrigin = ''
    try { mainOrigin = new URL(record.view.webContents.getURL()).origin } catch {}
    const frames = []
    const script = `(() => {
      const selectorOf = (el) => {
        if (el.id) return '#' + CSS.escape(el.id)
        if (el.name) return '[name=' + JSON.stringify(el.name) + ']'
        const parts = []
        let node = el
        while (node && node.nodeType === Node.ELEMENT_NODE) {
          let part = node.tagName.toLowerCase()
          const parent = node.parentElement
          if (parent) {
            const siblings = [...parent.children].filter(child => child.tagName === node.tagName)
            if (siblings.length > 1) part += ':nth-of-type(' + (siblings.indexOf(node) + 1) + ')'
          }
          parts.unshift(part)
          if (node === document.body) break
          node = parent
        }
        return parts.join(' > ')
      }
      const kindOf = (el) => el.tagName === 'INPUT'
        ? (el.type === 'checkbox' ? 'checkbox' : (el.type === 'submit' || el.type === 'button' ? 'button' : 'text'))
        : (el.tagName === 'TEXTAREA' ? 'textarea' : (el.tagName === 'SELECT' ? 'select' : (el.tagName === 'BUTTON' ? 'button' : (el.tagName === 'A' ? 'link' : 'other'))))
      return [...document.querySelectorAll('input,textarea,select,button,a[href],[role="button"],[role="link"],[contenteditable="true"]')]
        .filter(el => {
          const rect = el.getBoundingClientRect()
          const style = getComputedStyle(el)
          return rect.width >= 4 && rect.height >= 4 && style.visibility !== 'hidden' && style.display !== 'none'
        })
        .slice(0, 40)
        .map(el => ({
          kind: kindOf(el),
          label: (el.getAttribute('aria-label') || el.placeholder || el.textContent || el.value || el.name || el.id || '').replace(/\\s+/g, ' ').trim().slice(0, 120),
          selector: selectorOf(el),
          loc: selectorOf(el),
        }))
        .filter(el => el.label)
    })()`
    for (const frame of mainFrame.framesInSubtree) {
      if (frame === mainFrame || frame.detached) continue
      let url = ''
      try { url = frame.url } catch {}
      let frameOrigin = ''
      try { frameOrigin = new URL(url).origin } catch {}
      if (mainOrigin !== '' && frameOrigin === mainOrigin) continue
      try {
        const elements = await frame.executeJavaScript(script, true)
        if (Array.isArray(elements) && elements.length > 0) {
          frames.push({ token: frame.frameToken, url, elements })
        }
      } catch {}
    }
    return { frames }
  }

  async clickFrame(id, frameToken, selector) {
    const record = this.views.get(id)
    if (!record) throw new Error(`view ${id} does not exist`)
    const frame = record.view.webContents.mainFrame.framesInSubtree.find(item =>
      item.frameToken === frameToken && !item.detached)
    if (!frame) throw new Error('frame not found or detached')
    const result = await frame.executeJavaScript(`(() => {
      const element = document.querySelector(${JSON.stringify(String(selector ?? ''))});
      if (!element) return { ok: false, error: 'element not found' };
      element.click();
      return { ok: true };
    })()`, true)
    if (!result?.ok) throw new Error(result?.error || 'frame click failed')
    return result
  }

  async capture(id) {
    const record = this.views.get(id)
    if (!record) throw new Error(`view ${id} does not exist`)
    const image = await record.view.webContents.capturePage()
    const size = image.getSize()
    return { base64: image.toPNG().toString('base64'), width: size.width, height: size.height }
  }

  async download(id, url, target) {
    const record = this.views.get(id)
    if (!record || record.view.webContents.isDestroyed()) throw new Error(`view ${id} does not exist`)
    const parsed = new URL(String(url ?? ''))
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('download url must use HTTP(S)')
    const savePath = String(target ?? '')
    if (!savePath) throw new Error('download target is required')
    const pageId = record.view.webContents.id
    return await this.downloadQueue.run(pageId, () => this.downloadOnPage(record, parsed.toString(), savePath))
  }

  async downloadOnPage(record, url, savePath) {
    if (!record || record.view.webContents.isDestroyed()) throw new Error('download page is gone')
    const webContents = record.view.webContents
    mkdirSync(dirname(savePath), { recursive: true })
    return await waitForDownload({ session: webContents.session, webContents, url, savePath })
  }

  async printToPdf(id, options = {}) {
    const record = this.views.get(id)
    if (!record) throw new Error(`view ${id} does not exist`)
    const data = await record.view.webContents.printToPDF(options)
    return { base64: Buffer.from(data).toString('base64') }
  }

  clearDialog(id) {
    const record = this.views.get(id)
    if (!record) return null
    const dialog = record.dialog
    record.dialog = null
    return dialog
  }

  setDialogPolicy(id, policy) {
    const record = this.views.get(id)
    if (!record) throw new Error(`view ${id} does not exist`)
    record.dialogPolicy = {
      behavior: policy?.behavior === 'dismiss' ? 'dismiss' : 'accept',
      ...(typeof policy?.promptText === 'string' ? { promptText: policy.promptText } : {}),
    }
    return record.dialog
  }

  readConsole(id, clear = false) {
    const record = this.views.get(id)
    if (!record) return []
    const messages = [...record.console]
    if (clear) record.console.length = 0
    return messages
  }

  readNetwork(id, clear = false) {
    const record = this.views.get(id)
    if (!record) return []
    const requests = [...record.network]
    if (clear) {
      record.network.length = 0
      record.networkPending.clear()
      record.networkById.clear()
    }
    return requests
  }

  async clearCookies(id, filter = {}) {
    const record = this.views.get(id)
    if (!record) throw new Error(`view ${id} does not exist`)
    const session = record.view.webContents.session
    const query = filter.all === true ? {} : {
      ...(typeof filter.domain === 'string' ? { domain: filter.domain } : {}),
      ...(typeof filter.name === 'string' ? { name: filter.name } : {}),
    }
    const cookies = await session.cookies.get(query)
    const names = []
    for (const cookie of cookies) {
      const domain = cookie.domain?.startsWith('.') ? cookie.domain.slice(1) : cookie.domain
      const url = `${cookie.secure ? 'https' : 'http'}://${domain}${cookie.path ?? '/'}`
      await session.cookies.remove(url, cookie.name)
      names.push(cookie.name)
    }
    return { removed: names.length, names }
  }

  setLabel(id, label) {
    const record = this.views.get(id)
    if (!record) return
    record.label = typeof label === 'string' ? label : ''
    const state = this.ensureTask(record.key)
    state.label = record.label
    state.updatedAt = Date.now()
    this.publishTasks()
  }

  focus(id) {
    const record = this.views.get(id)
    if (!record) return
    this.window.show()
    this.window.focus()
    record.view.webContents.focus()
  }

  trace(viewId, entry) {
    const record = this.views.get(viewId)
    const taskKey = record?.key ?? 'default'
    this.onTrail?.({ viewId, taskKey, entry })
  }

  async captureTrail(viewId, entry) {
    const record = this.views.get(viewId)
    if (!record || !this.trailDir) return ''
    for (let attempt = 0; attempt < 4; attempt += 1) {
      if (this.visibleTaskKey === record.key && this.activeViewByTask.get(record.key) === record.id) {
        try {
          const image = await record.view.webContents.capturePage()
          if (!image.isEmpty()) {
            mkdirSync(this.trailDir, { recursive: true })
            const file = join(this.trailDir, `trail-${Date.now()}-${randomUUID().slice(0, 8)}.png`)
            writeFileSync(file, image.toPNG())
            return file
          }
        } catch {}
      }
      await new Promise(resolve => setTimeout(resolve, attempt === 0 ? 120 : 280))
    }
    return ''
  }

  updateTask(key, update = {}) {
    const state = this.ensureTask(key)
    if (isTaskStatus(update.status)) {
      state.status = update.status
    }
    if (update.control === 'agent' || update.control === 'human') state.control = update.control
    if (typeof update.paused === 'boolean') state.paused = update.paused
    if (typeof update.latestAction === 'string') state.latestAction = update.latestAction
    if (typeof update.error === 'string') state.error = update.error
    else if (state.status !== 'failed') state.error = undefined
    state.updatedAt = Date.now()
    this.publishTasks()
    return this.taskInfo(key)
  }

  getTask(key) {
    if (!this.taskStates.has(key) && !this.activeViewByTask.has(key)) return undefined
    return this.taskInfo(key)
  }

  listTasks() {
    return [...this.taskStates.keys()]
      .filter(key => (this.taskStates.get(key)?.kind ?? 'agent') !== 'human')
      .map(key => this.taskInfo(key))
  }

  listHumanTabs() {
    return [...this.taskStates.keys()]
      .filter(key => (this.taskStates.get(key)?.kind ?? 'agent') === 'human')
      .map(key => this.taskInfo(key))
  }

  setTaskTodos(key, todos) {
    const state = this.ensureTask(key)
    state.todos = normalizeTaskTodos(todos)
    state.updatedAt = Date.now()
    this.publishTasks()
    return this.taskInfo(key)
  }

  // 崩溃恢复只重建 Agent 任务卡与归属；浏览标签由会话标签文件恢复，
  // 这里不创建视图，也不重放任何写操作。
  restoreTaskStates(tasks = []) {
    let restored = 0
    for (const task of Array.isArray(tasks) ? tasks : []) {
      if (!task || typeof task.key !== 'string' || !task.key || task.kind === 'human') continue
      const state = this.ensureTask(task.key, String(task.label ?? ''), 'agent')
      if (isTaskStatus(task.status)) state.status = task.status
      if (task.control === 'agent' || task.control === 'human') state.control = task.control
      if (typeof task.paused === 'boolean') state.paused = task.paused
      if (typeof task.workspaceId === 'string' && task.workspaceId) state.workspaceId = task.workspaceId
      if (typeof task.latestAction === 'string') state.latestAction = task.latestAction
      if (typeof task.error === 'string') state.error = task.error
      if (Array.isArray(task.todos)) state.todos = normalizeTaskTodos(task.todos)
      if (Number.isFinite(Number(task.updatedAt)) && Number(task.updatedAt) > 0) state.updatedAt = Number(task.updatedAt)
      restored += 1
    }
    if (restored > 0) this.publishTasks()
    return restored
  }
}