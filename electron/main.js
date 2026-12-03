import { app, BaseWindow, BrowserWindow, ClipboardItem, Menu, WebContentsView, clipboard, dialog, ipcMain, nativeImage, screen, session, shell } from 'electron'
import { spawn } from 'node:child_process'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { cpSync, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, extname, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { WorkbenchViewHost } from './view-host.js'
import { startBridge } from './bridge-server.js'
import { startAgentServer } from './agent-server.js'
import { LoginProfileStore } from './login-profiles.js'
import { writeCsv, writeXlsx } from './export.js'
import {
  POLICY_CATEGORIES,
  POLICY_LABELS,
  POLICY_LEVELS,
  clearSitePolicies,
  decidePolicy,
  defaultPolicy,
  removeSitePolicy,
  serializePolicy,
  setPolicyLevel,
  normalizePolicy,
} from './agent-policy.js'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
let APP_VERSION = '0.0.0'
try { APP_VERSION = String(JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version || APP_VERSION) } catch {}
try {
  const legacyUserData = app.getPath('userData')
  app.setName('Defo智能浏览器')
  app.setPath('userData', legacyUserData)
} catch {}
const hasSingleInstanceLock = app.requestSingleInstanceLock()
if (!hasSingleInstanceLock) app.quit()
const RAIL_WIDTH = 360
const RIGHT_WIDTH = 460
const MIN_RAIL_WIDTH = 300
const MIN_RIGHT_WIDTH = 300
const MIN_CENTER_WIDTH = 360
const SPLITTER_WIDTH = 8
const TOPBAR_HEIGHT = 80
const RAIL_TOP = 40
const DSH_HOME = process.env.DSH_HOME || join(homedir(), '.dsh')
const PROFILE = 'workbench'
const PROFILE_DIR = join(DSH_HOME, 'profiles', PROFILE)
const DSH_BIN = join(ROOT, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js')
const PATCH = join(ROOT, 'patch', 'workbench.cordis.yml')
const ADAPTERS_DIR = join(ROOT, 'adapters')
const LOG_DIR = join(ROOT, 'logs')
const LOG_FILE = join(LOG_DIR, 'dsh.log')
const TRAIL_DIR = join(app.getPath('userData'), 'trail')
const AGENT_DOWNLOAD_ROOT = join(app.getPath('downloads'), 'Defo Browser')
const LOGIN_PROFILES_FILE = process.env.DEFO_LOGIN_PROFILES || join(app.getPath('userData'), 'login-profiles.json')
const AGENT_ENDPOINT_FILE = process.env.DEFO_AGENT_ENDPOINT || join(app.getPath('userData'), 'agent-endpoint.json')
const AGENT_APPROVALS_FILE = process.env.DEFO_AGENT_APPROVALS || join(app.getPath('userData'), 'agent-approvals.json')
const AGENT_WORKFLOW_DIR = join(dirname(AGENT_ENDPOINT_FILE), 'workflows')
const WORKFLOW_SCHEDULES_FILE = join(app.getPath('userData'), 'workflow-schedules.json')
const SESSION_TABS_FILE = join(app.getPath('userData'), 'session-tabs.json')
const SELECTOR_CACHE_DIR = join(app.getPath('userData'), 'selector-cache')
const CHECKPOINT_DIR = join(app.getPath('userData'), 'agent-checkpoints')
const loginProfiles = new LoginProfileStore(LOGIN_PROFILES_FILE)
const HUMAN_DIR = join(app.getPath('userData'), 'human')
const BUNDLED_SKILL_DIR = join(ROOT, 'skills', 'defo-browser')
const RAIL_HTML = join(ROOT, 'electron', 'rail.html')
const RAIL_PRELOAD = join(ROOT, 'electron', 'rail-preload.cjs')
const TOPBAR_HTML = join(ROOT, 'electron', 'topbar.html')
const TOPBAR_PRELOAD = join(ROOT, 'electron', 'topbar-preload.cjs')
const APP_ICON = join(ROOT, 'assets', 'defo.ico')
const SPLITTER_HTML = join(ROOT, 'electron', 'splitter.html')
const SPLITTER_PRELOAD = join(ROOT, 'electron', 'splitter-preload.cjs')
const CONFIRM_HTML = join(ROOT, 'electron', 'confirm.html')
const CONFIRM_PRELOAD = join(ROOT, 'electron', 'confirm-preload.cjs')
const LAYOUT_FILE = join(app.getPath('userData'), 'layout.json')
const MODEL_SETTINGS_HTML = join(ROOT, 'electron', 'model-settings.html')
const MODEL_SETTINGS_PRELOAD = join(ROOT, 'electron', 'model-settings-preload.cjs')
const PI_AI_NS = 'llm-pi-ai'
const MODEL_PROTOCOLS = ['openai-completions', 'openai-responses', 'anthropic-messages', 'google-generative-ai']
const MODEL_ROUTE_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/

if (process.env.WORKBENCH_DEBUG_CDP === '1') {
  app.commandLine.appendSwitch('remote-debugging-port', '9333')
}

let win
let railView
let rightView
let topbarView
let browserBounds = { x: RAIL_WIDTH, y: TOPBAR_HEIGHT, width: 800, height: 720 }
let viewHost
let bridge
let agentServer
const agentAudit = []
const agentApprovals = new Map()
const trailHistory = []
const TRAIL_SHOT_ACTIONS = new Set([
  'navigate',
  'reload',
  'click',
  'clickRef',
  'doubleClick',
  'fill',
  'type',
  'pressKey',
  'download',
  'uploadFile',
])

function loadExtraSessionTabs() {
  try {
    const value = JSON.parse(readFileSync(SESSION_TABS_FILE, 'utf8'))
    for (const item of Array.isArray(value?.tabs) ? value.tabs : []) {
      const id = String(item?.id ?? '')
      if (!/^session-[A-Za-z0-9-]+$/.test(id)) continue
      const title = String(item?.title ?? '').trim() || '新会话'
      extraSessionTabs.set(id, { id, title })
    }
  } catch {}
}

function saveExtraSessionTabs() {
  try {
    mkdirSync(dirname(SESSION_TABS_FILE), { recursive: true })
    writeFileSync(SESSION_TABS_FILE, `${JSON.stringify({ version: 1, tabs: [...extraSessionTabs.values()] }, null, 2)}\n`)
  } catch {}
}

function loadAgentPolicy() {
  try {
    return normalizePolicy(JSON.parse(readFileSync(AGENT_APPROVALS_FILE, 'utf8')))
  } catch {
    return defaultPolicy()
  }
}

function saveAgentPolicy(policy) {
  try {
    mkdirSync(dirname(AGENT_APPROVALS_FILE), { recursive: true })
    writeFileSync(AGENT_APPROVALS_FILE, serializePolicy(policy))
  } catch {}
}

function agentPolicyState() {
  return {
    ok: true,
    policy: loadAgentPolicy(),
    categories: POLICY_CATEGORIES,
    levels: POLICY_LEVELS,
    labels: POLICY_LABELS,
    defaults: defaultPolicy().defaults,
  }
}

function workflowFileName(name) {
  return `${String(name ?? 'workflow').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, '-').slice(0, 80) || 'workflow'}.json`
}

function listAgentWorkflows() {
  let files = []
  try { files = readdirSync(AGENT_WORKFLOW_DIR).filter(file => file.endsWith('.json')) } catch {}
  const items = []
  for (const file of files) {
    try {
      const value = JSON.parse(readFileSync(join(AGENT_WORKFLOW_DIR, file), 'utf8'))
      if (!value || !Array.isArray(value.steps)) continue
      items.push({
        name: value.name,
        site: value.site ?? '',
        steps: value.steps.length,
        updatedAt: value.updatedAt ?? '',
      })
    } catch {}
  }
  return items.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
}

function normalizeWorkflowSchedule(value) {
  const name = String(value?.name ?? '').trim().slice(0, 80)
  if (!name) return null
  const mode = value?.mode === 'interval' || value?.mode === 'daily' ? value.mode : 'off'
  const intervalMinutes = Math.max(5, Math.min(10080, Math.round(Number(value?.intervalMinutes) || 60)))
  const time = /^\d{2}:\d{2}$/.test(String(value?.time ?? '')) ? String(value.time) : '09:00'
  return {
    name,
    mode,
    intervalMinutes,
    time,
    enabled: value?.enabled === true && mode !== 'off',
    lastRunAt: typeof value?.lastRunAt === 'string' ? value.lastRunAt : '',
    nextRunAt: Number(value?.nextRunAt) || 0,
  }
}

function computeNextWorkflowRun(schedule, from = Date.now()) {
  if (!schedule || schedule.enabled !== true) return 0
  if (schedule.mode === 'interval') return from + schedule.intervalMinutes * 60_000
  if (schedule.mode === 'daily') {
    const [hours, minutes] = schedule.time.split(':').map(Number)
    const next = new Date(from)
    next.setHours(hours, minutes, 0, 0)
    if (next.getTime() <= from) next.setDate(next.getDate() + 1)
    return next.getTime()
  }
  return 0
}

function loadWorkflowSchedules() {
  try {
    const value = JSON.parse(readFileSync(WORKFLOW_SCHEDULES_FILE, 'utf8'))
    return (Array.isArray(value?.schedules) ? value.schedules : []).map(normalizeWorkflowSchedule).filter(Boolean)
  } catch {
    return []
  }
}

function initializeWorkflowSchedules() {
  const schedules = loadWorkflowSchedules()
  const now = Date.now()
  let changed = false
  for (const schedule of schedules) {
    if (schedule.enabled && (!schedule.nextRunAt || schedule.nextRunAt <= now)) {
      schedule.nextRunAt = computeNextWorkflowRun(schedule, now)
      changed = true
    }
  }
  if (changed) saveWorkflowSchedules(schedules)
}

function saveWorkflowSchedules(schedules) {
  try {
    mkdirSync(dirname(WORKFLOW_SCHEDULES_FILE), { recursive: true })
    writeFileSync(WORKFLOW_SCHEDULES_FILE, `${JSON.stringify({ version: 1, schedules }, null, 2)}\n`)
  } catch {}
}

function workflowScheduleState() {
  return { ok: true, schedules: loadWorkflowSchedules() }
}

function notifyWorkflowSchedules() {
  if (railView && !railView.webContents.isDestroyed()) {
    railView.webContents.send('workbench:workflow-schedules', workflowScheduleState())
  }
}

function upsertWorkflowSchedule(payload) {
  const name = String(payload?.name ?? '').trim().slice(0, 80)
  const workflows = listAgentWorkflows()
  if (!name || !workflows.some(item => item.name === name)) return { ok: false, error: '妙招不存在' }
  const schedules = loadWorkflowSchedules()
  const existing = schedules.find(item => item.name === name)
  const next = normalizeWorkflowSchedule({
    ...existing,
    ...payload,
    name,
    enabled: payload?.mode !== 'off' && payload?.enabled !== false,
  })
  if (!next) return { ok: false, error: '无效的定时设置' }
  next.lastRunAt = existing?.lastRunAt ?? ''
  next.nextRunAt = next.enabled ? computeNextWorkflowRun(next) : 0
  const index = schedules.findIndex(item => item.name === name)
  if (index >= 0) schedules[index] = next
  else schedules.push(next)
  saveWorkflowSchedules(schedules)
  notifyWorkflowSchedules()
  return { ok: true, schedules }
}

let workflowScheduleTimer
let workflowScheduleBusy = false
const runningScheduledWorkflows = new Set()

async function tickWorkflowSchedules() {
  if (workflowScheduleBusy) return
  workflowScheduleBusy = true
  try {
    if (!agentServer) return
    const now = Date.now()
    const due = loadWorkflowSchedules().filter(schedule => schedule.enabled
      && schedule.nextRunAt > 0
      && schedule.nextRunAt <= now
      && !runningScheduledWorkflows.has(schedule.name))
    for (const schedule of due) {
      runningScheduledWorkflows.add(schedule.name)
      void (async () => {
        let ok = false
        let error = ''
        try {
          await agentServer.runWorkflow(schedule.name)
          ok = true
        } catch (failure) {
          error = String(failure?.message || failure)
        } finally {
          runningScheduledWorkflows.delete(schedule.name)
          const schedules = loadWorkflowSchedules()
          const entry = schedules.find(item => item.name === schedule.name)
          if (entry) {
            entry.lastRunAt = new Date().toISOString()
            entry.nextRunAt = computeNextWorkflowRun(entry)
            saveWorkflowSchedules(schedules)
          }
          if (railView && !railView.webContents.isDestroyed()) {
            railView.webContents.send('workbench:workflow-scheduled', {
              name: schedule.name,
              ok,
              ...(error ? { error } : {}),
              at: new Date().toISOString(),
            })
          }
          notifyWorkflowSchedules()
        }
      })()
    }
  } finally {
    workflowScheduleBusy = false
  }
}

function startWorkflowScheduler() {
  if (workflowScheduleTimer) return
  initializeWorkflowSchedules()
  workflowScheduleTimer = setInterval(() => { void tickWorkflowSchedules() }, 30_000)
  workflowScheduleTimer.unref?.()
}

function requestAgentApproval(info) {
  const site = String(info?.site ?? '').trim().toLowerCase()
  const category = String(info?.category ?? '')
  const categories = [...new Set((Array.isArray(info?.categories) ? info.categories : [category]).filter(value => POLICY_CATEGORIES.includes(value)))]
  if (!railView || railView.webContents.isDestroyed()) return Promise.resolve(false)
  const id = randomUUID()
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      agentApprovals.delete(id)
      resolve(false)
    }, 120_000)
    agentApprovals.set(id, {
      site,
      category,
      categories,
      resolve: (allow, always) => {
        clearTimeout(timer)
        if (allow && always && site && categories.length > 0) {
          let policy = loadAgentPolicy()
          for (const value of categories) policy = setPolicyLevel(policy, site, value, 'allow')
          saveAgentPolicy(policy)
        }
        resolve(allow)
      },
    })
    railView.webContents.send('workbench:agent-approval', {
      id,
      site: site || '未知站点',
      tool: String(info?.tool ?? ''),
      space: String(info?.space ?? ''),
      summary: String(info?.summary ?? ''),
      category,
      categories: Array.isArray(info?.categories) ? info.categories : (category ? [category] : []),
      categoryLabel: POLICY_LABELS[category] ?? '',
      level: 'ask',
    })
  })
}

let dshChild
let dshRetryCount = 0
let dshStderrTail = ''
let logStream
let shuttingDown = false
let lastResult = null
let dshSessionsTimer
let dshWebUrl
let dshCookiesCleared = false
let modelSettingsWindow
let splitterLeftView
let splitterRightView
let splitterDrag
let currentSession = { id: '', title: '' }
let dshSessionsSnapshot = { sessions: [], currentId: '', current: '' }
const extraSessionTabs = new Map()
let confirmView
let confirmReady
let confirmPending
let sessionTitleOverride = null
let railWidth = RAIL_WIDTH
let rightWidth = RIGHT_WIDTH
const pendingHumans = new Map()

function cleanUIText(value) {
  return String(value ?? '')
    .replace(/dsh-workbench/gi, '应用')
    .replace(/dsh/gi, '服务')
    .replace(/electron/gi, '应用')
}

function sendStatus(phase, text, detail = '') {
  const payload = { phase, text: cleanUIText(text), detail: cleanUIText(detail) }
  if (railView && !railView.webContents.isDestroyed()) {
    railView.webContents.send('workbench:status', payload)
  }
  if (process.env.WORKBENCH_VERBOSE === '1') console.log(`[workbench] ${phase}: ${text}`)
}

function sendTasks(tasks) {
  if (railView && !railView.webContents.isDestroyed()) {
    railView.webContents.send('workbench:tasks', tasks)
  }
  if (topbarView && !topbarView.webContents.isDestroyed()) {
    topbarView.webContents.send('workbench:topbar-tabs', (Array.isArray(tasks) ? tasks : []).filter(task => task.kind === 'human'))
  }
}

function sendTrail(item) {
  if (!railView || railView.webContents.isDestroyed()) return
  const entry = item?.entry
  if (!entry) return
  if (entry.action === 'execute'
    && typeof entry.params?.script === 'string'
    && entry.params.script.includes('/*defo-internal*/')) return
  const deliver = (capture = {}) => {
    const next = {
      ...entry,
      ...(capture.thumbnail ? { thumbnail: capture.thumbnail } : {}),
      ...(capture.screenshot ? { screenshot: capture.screenshot } : {}),
    }
    const taskLabel = viewHost?.getTask(item.taskKey)?.label || item.taskKey || ''
    trailHistory.push({ ...next, viewId: item.viewId ?? '', taskKey: item.taskKey ?? '', taskLabel })
    if (trailHistory.length > 200) trailHistory.splice(0, trailHistory.length - 200)
    if (railView && !railView.webContents.isDestroyed()) {
      railView.webContents.send('workbench:trail', { ...item, taskLabel, entry: next })
    }
  }
  if (!viewHost || !item.viewId || !TRAIL_SHOT_ACTIONS.has(String(entry.action ?? ''))) {
    deliver()
    return
  }
  void viewHost.captureTrail(item.viewId, entry).then((file) => {
    if (!file) return deliver()
    let thumbnail = ''
    try {
      const image = nativeImage.createFromPath(file)
      if (!image.isEmpty()) thumbnail = image.resize({ width: 220 }).toDataURL()
    } catch {}
    deliver({ thumbnail, screenshot: file })
  }).catch(() => deliver())
}

function trailDisplayTime(value) {
  const date = new Date(value ?? Date.now())
  return Number.isNaN(date.getTime())
    ? String(value ?? '')
    : date.toLocaleString('zh-CN', { hour12: false })
}

function trailParamsText(params) {
  if (!params || typeof params !== 'object') return ''
  return Object.entries(params).slice(0, 6).map(([key, value]) => `${key}=${String(value)}`).join(' ')
}

function listArtifacts() {
  const sources = [
    { dir: join(AGENT_DOWNLOAD_ROOT, 'artifacts'), kind: '产物' },
    { dir: TRAIL_DIR, kind: '步骤截图' },
  ]
  const items = []
  for (const source of sources) {
    let entries = []
    try { entries = readdirSync(source.dir, { withFileTypes: true }) } catch { continue }
    for (const entry of entries) {
      if (!entry.isFile()) continue
      const file = join(source.dir, entry.name)
      let info
      try { info = statSync(file) } catch { continue }
      const ext = extname(entry.name).slice(1).toLowerCase()
      items.push({
        name: entry.name,
        path: file,
        ext,
        kind: source.kind,
        bytes: info.size,
        at: info.mtime.toISOString(),
      })
    }
  }
  const latest = items.sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 120)
  for (const item of latest) {
    if (!['png', 'jpg', 'jpeg', 'webp'].includes(item.ext)) continue
    try {
      const image = nativeImage.createFromPath(item.path)
      if (!image.isEmpty()) item.thumbnail = image.resize({ width: 240 }).toDataURL()
    } catch {}
  }
  return latest
}

function isAllowedArtifactPath(filePath) {
  const target = resolve(String(filePath ?? ''))
  if (!target) return false
  return [resolve(TRAIL_DIR), resolve(AGENT_DOWNLOAD_ROOT)].some((root) => {
    const rel = relative(root, target)
    return rel !== '' && !rel.startsWith('..') && !rel.includes(':')
  })
}

function escapeTrailHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[character]))
}

function buildTrailHtml(entries) {
  const rows = entries.slice().reverse().map((entry) => {
    const ok = entry.ok === false
    const thumbnail = typeof entry.thumbnail === 'string' && entry.thumbnail.startsWith('data:image/') ? entry.thumbnail : ''
    return `<article>
      <header><b>${escapeTrailHtml(entry.action ?? '动作')}</b><span class="${ok ? 'bad' : 'ok'}">${ok ? '失败' : '成功'}</span><time>${escapeTrailHtml(trailDisplayTime(entry.at))}</time></header>
      ${entry.params ? `<div class="params">${escapeTrailHtml(trailParamsText(entry.params))}</div>` : ''}
      ${thumbnail ? `<img src="${thumbnail}" alt="">` : ''}
    </article>`
  }).join('')
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>Defo 操作轨迹</title><style>
    body{margin:0;background:#f5f7fa;color:#1f2937;font:13px/1.6 -apple-system,BlinkMacSystemFont,'Segoe UI','Microsoft YaHei',sans-serif}
    main{max-width:900px;margin:0 auto;padding:24px}
    h1{font-size:20px;margin:0 0 4px}
    .meta{color:#6b7280;font-size:12px;margin-bottom:18px}
    article{background:#fff;border:1px solid #e3e8ef;border-radius:10px;padding:12px;margin-bottom:10px}
    header{display:flex;align-items:center;gap:10px}
    header b{font-size:13px}
    header span{font-size:11px;border-radius:999px;padding:1px 8px}
    header .ok{color:#1f7a4c;background:rgba(31,157,85,.08)}
    header .bad{color:#b33a3a;background:rgba(214,69,69,.08)}
    header time{margin-left:auto;color:#9aa3af;font-size:11px}
    .params{color:#6b7280;font-size:11.5px;margin-top:4px;word-break:break-all}
    img{display:block;width:100%;max-height:360px;object-fit:contain;object-position:top;background:#fff;border:1px solid #eef1f5;border-radius:8px;margin-top:10px}
  </style></head><body><main><h1>Defo 操作轨迹</h1><div class="meta">共 ${entries.length} 条 · 导出于 ${escapeTrailHtml(new Date().toLocaleString('zh-CN', { hour12: false }))}</div>${rows}</main></body></html>`
}

function sendResult(result) {
  if (!result || typeof result !== 'object') return
  lastResult = result
  log(`result received: adapter=${result.adapterId ?? '?'} rows=${Array.isArray(result.rows) ? result.rows.length : 0}`)
  if (railView && !railView.webContents.isDestroyed()) {
    railView.webContents.send('workbench:result', result)
  }
}

function sendHuman(request) {
  if (!request || typeof request !== 'object' || typeof request.id !== 'string') return
  pendingHumans.set(request.id, request)
  log(`human requested: id=${request.id} adapter=${request.adapterId ?? '?'} task=${request.taskKey ?? '?'}`)
  if (railView && !railView.webContents.isDestroyed()) {
    railView.webContents.send('workbench:human', request)
  }
}

function resolveHuman(id) {
  if (typeof id !== 'string') return
  mkdirSync(HUMAN_DIR, { recursive: true })
  writeFileSync(join(HUMAN_DIR, `${id}.done`), 'done', 'utf8')
  pendingHumans.delete(id)
  log(`human resolved by shell: id=${id}`)
  if (railView && !railView.webContents.isDestroyed()) {
    railView.webContents.send('workbench:human-resolved', { id })
  }
}

async function exportResult(format) {
  if (!lastResult) return { ok: false, error: '还没有可导出的结果' }
  const normalized = format === 'xlsx' ? 'xlsx' : 'csv'
  const extension = normalized === 'xlsx' ? 'xlsx' : 'csv'
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const defaultPath = join(app.getPath('downloads'), `${lastResult.adapterId ?? 'result'}-${stamp}.${extension}`)
  const filters = normalized === 'xlsx'
    ? [{ name: 'Excel 工作簿', extensions: ['xlsx'] }]
    : [{ name: 'CSV 文件', extensions: ['csv'] }]
  const selection = await dialog.showSaveDialog({
    title: '导出结果',
    buttonLabel: '保存',
    defaultPath,
    filters,
  })
  if (selection.canceled || !selection.filePath) return { ok: false, canceled: true }
  try {
    if (normalized === 'xlsx') writeXlsx(selection.filePath, lastResult)
    else writeCsv(selection.filePath, lastResult)
    log(`result exported: ${selection.filePath}`)
    return { ok: true, path: selection.filePath }
  } catch (error) {
    log(`result export failed: ${String(error)}`)
    return { ok: false, error: String(error) }
  }
}

function sendWindowState() {
  if (!win || win.isDestroyed()) return
  if (topbarView && !topbarView.webContents.isDestroyed()) {
    topbarView.webContents.send('workbench:window-state', { maximized: win.isMaximized() })
  }
}

function loadLayoutWidths() {
  try {
    const saved = JSON.parse(readFileSync(LAYOUT_FILE, 'utf8'))
    if (Number.isFinite(saved?.railWidth)) railWidth = saved.railWidth
    if (Number.isFinite(saved?.rightWidth)) rightWidth = saved.rightWidth
  } catch {}
}

function saveLayoutWidths() {
  try {
    writeFileSync(LAYOUT_FILE, JSON.stringify({ railWidth: Math.round(railWidth), rightWidth: Math.round(rightWidth) }))
  } catch {}
}

let layoutSaveTimer

function scheduleLayoutSave() {
  clearTimeout(layoutSaveTimer)
  layoutSaveTimer = setTimeout(() => {
    layoutSaveTimer = undefined
    saveLayoutWidths()
  }, 250)
}

function clampWidths(width) {
  const maxRail = Math.max(MIN_RAIL_WIDTH, width - rightWidth - MIN_CENTER_WIDTH)
  railWidth = Math.round(Math.min(Math.max(railWidth, MIN_RAIL_WIDTH), maxRail))
  const maxRight = Math.max(MIN_RIGHT_WIDTH, width - railWidth - MIN_CENTER_WIDTH)
  rightWidth = Math.round(Math.min(Math.max(rightWidth, MIN_RIGHT_WIDTH), maxRight))
}

function raiseSplitters() {
  if (!win || win.isDestroyed()) return
  for (const view of [splitterLeftView, splitterRightView]) {
    if (!view || view.webContents.isDestroyed()) continue
    try { win.contentView.removeChildView(view) } catch {}
    try { win.contentView.addChildView(view) } catch {}
  }
}

async function showRightConfirm({ title, message, detail = '', okText = '确定', cancelText = '取消', danger = false }) {
  if (!win || win.isDestroyed() || !confirmView || confirmView.webContents.isDestroyed()) return false
  const ready = await confirmReady
  if (!ready) return false
  if (confirmPending) {
    const previous = confirmPending
    confirmPending = null
    previous.resolve(false)
  }
  const id = randomUUID()
  return await new Promise((resolve) => {
    confirmPending = { id, resolve }
    const [width, height] = win.getContentSize()
    confirmView.setBounds({ x: width - rightWidth, y: TOPBAR_HEIGHT, width: rightWidth, height: Math.max(0, height - TOPBAR_HEIGHT) })
    try { win.contentView.removeChildView(confirmView) } catch {}
    try { win.contentView.addChildView(confirmView) } catch {}
    confirmView.setVisible(true)
    confirmView.webContents.send('workbench:right-confirm-show', { id, title, message, detail, okText, cancelText, danger })
    confirmView.webContents.focus()
  })
}

async function showRightAlert(title, message) {
  await showRightConfirm({ title, message, okText: '知道了', cancelText: '', danger: false })
}

function layout() {
  if (!win || win.isDestroyed()) return
  const [width, height] = win.getContentSize()
  clampWidths(width)
  const bodyHeight = Math.max(0, height - TOPBAR_HEIGHT)
  const railHeight = Math.max(0, height - RAIL_TOP)
  topbarView.setBounds({ x: 0, y: 0, width, height: TOPBAR_HEIGHT })
  railView.setBounds({ x: 0, y: RAIL_TOP, width: railWidth, height: railHeight })
  rightView.setBounds({ x: width - rightWidth, y: TOPBAR_HEIGHT, width: rightWidth, height: bodyHeight })
  if (confirmView && !confirmView.webContents.isDestroyed()) {
    confirmView.setBounds({ x: width - rightWidth, y: TOPBAR_HEIGHT, width: rightWidth, height: bodyHeight })
  }
  if (splitterLeftView && !splitterLeftView.webContents.isDestroyed()) {
    splitterLeftView.setBounds({ x: railWidth - SPLITTER_WIDTH / 2, y: TOPBAR_HEIGHT, width: SPLITTER_WIDTH, height: bodyHeight })
  }
  if (splitterRightView && !splitterRightView.webContents.isDestroyed()) {
    splitterRightView.setBounds({ x: width - rightWidth - SPLITTER_WIDTH / 2, y: TOPBAR_HEIGHT, width: SPLITTER_WIDTH, height: bodyHeight })
  }
  const centerWidth = Math.max(0, width - railWidth - rightWidth)
  browserBounds = {
    x: railWidth,
    y: TOPBAR_HEIGHT,
    width: centerWidth,
    height: bodyHeight,
  }
  if (topbarView && !topbarView.webContents.isDestroyed()) {
    topbarView.webContents.send('workbench:topbar-metrics', { railWidth, centerWidth })
  }
  viewHost?.layout()
}

function statusPage(message, detail = '') {
  const html = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#ffffff;color:#1f2937;font:13px/1.7 -apple-system,BlinkMacSystemFont,'Segoe UI','Microsoft YaHei',sans-serif;display:grid;place-items:center;height:100vh">
  <div style="max-width:520px;padding:24px;text-align:center">
    <div style="font-size:13.5px;font-weight:600;color:#4b5563">${escapeHtml(cleanUIText(message))}</div>
    ${detail ? `<div style="margin-top:8px;color:#9aa3af;font-size:12px;white-space:pre-wrap">${escapeHtml(cleanUIText(detail))}</div>` : ''}
  </div></body>`
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`
}
function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function log(line) {
  const text = `[${new Date().toISOString()}] ${line}\n`
  logStream?.write(text)
  console.log(text.trimEnd())
}

function installBundledSkill() {
  try {
    if (!existsSync(join(BUNDLED_SKILL_DIR, 'SKILL.md'))) return { installed: false, error: '内置 Skill 不存在' }
    const root = process.env.DEFO_SKILL_DIR || join(homedir(), '.agents', 'skills')
    const target = join(root, 'defo-browser')
    const existed = existsSync(target)
    mkdirSync(root, { recursive: true })
    cpSync(BUNDLED_SKILL_DIR, target, { recursive: true, force: true })
    log(`${existed ? 'agent skill updated' : 'agent skill installed'}: ${target}`)
    return { installed: true, updated: existed, path: target }
  } catch (error) {
    log(`agent skill install failed: ${String(error)}`)
    return { installed: false, error: String(error) }
  }
}

function agentAccessState() {
  const root = process.env.DEFO_SKILL_DIR || join(homedir(), '.agents', 'skills')
  const skill = join(root, 'defo-browser')
  return {
    enabled: Boolean(agentServer),
    endpointFile: AGENT_ENDPOINT_FILE,
    skillPath: skill,
    skillInstalled: existsSync(join(skill, 'SKILL.md')),
    audit: agentAudit.slice(-12),
  }
}

async function startAgentAccess() {
  if (agentServer) return { ok: true, ...agentAccessState() }
  agentServer = await startAgentServer({
    viewHost,
    endpointFile: AGENT_ENDPOINT_FILE,
    log,
    fileRoots: {
      write: [AGENT_DOWNLOAD_ROOT],
      read: [
        app.getPath('downloads'),
        app.getPath('documents'),
        app.getPath('desktop'),
        app.getPath('temp'),
      ],
    },
    onApproval: requestAgentApproval,
    onAuthorize: ({ site, category }) => decidePolicy(loadAgentPolicy(), site, category),
    selectorCacheDir: SELECTOR_CACHE_DIR,
    checkpointDir: CHECKPOINT_DIR,
    onAudit: (entry) => {
      agentAudit.push(entry)
      if (agentAudit.length > 30) agentAudit.splice(0, agentAudit.length - 30)
      if (railView && !railView.webContents.isDestroyed()) {
        railView.webContents.send('workbench:agent-audit', entry)
      }
    },
  })
  return { ok: true, ...agentAccessState() }
}

async function stopAgentAccess() {
  if (!agentServer) return { ok: true, ...agentAccessState() }
  const current = agentServer
  agentServer = undefined
  await current.close()
  return { ok: true, ...agentAccessState() }
}

function extractWebUrl(text) {
  const clean = String(text).replace(/\u001b\[[0-9;]*m/g, '')
  const match = clean.match(/https?:\/\/127\.0\.0\.1:\d+\/[^\s]*token=[^\s]+/)
  return match?.[0]
}

async function loadWebUi(url) {
  let parsed
  try {
    parsed = new URL(url)
  } catch {
    return
  }
  if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(parsed.hostname)) {
    log(`refusing non-loopback dsh web url: ${url}`)
    return
  }
  dshWebUrl = url
  if (!dshCookiesCleared) {
    dshCookiesCleared = true
    try {
      await rightView.webContents.session.clearStorageData({ origin: parsed.origin, storages: ['cookies'] })
      log('dsh stale cookies cleared before first load')
    } catch (error) {
      log(`dsh cookie cleanup failed: ${String(error)}`)
    }
  }
  if (rightView.webContents.getURL() !== url) {
    rightView.webContents.loadURL(url).catch((error) => log(`load dsh web ui failed: ${String(error)}`))
  }
}

const DSH_UI_CSS = `
  html, body { background: #ffffff !important; }
  [class*="_sidebarCol"] { display: none !important; }
  [class*="_frame"] { background: #ffffff !important; }
  button[aria-label="打开侧边栏"],
  button[aria-label="打开右侧边栏"],
  button[aria-label="收起右侧边栏"] { display: none !important; }
  [class*="pXSMma_headline"] { display: none !important; }
  [class*="wSkVaW_tabs"] { display: none !important; }
  [class*="wSkVaW_titleRow"] { display: none !important; }
  [class*="pI_x6G_frame"] { grid-template-columns: 0 minmax(0, 1fr) 0 !important; }
  [data-sidebar-mask], [class*="pI_x6G_drawerMask"] { display: none !important; }
`

async function applyDshUiCss() {
  if (!rightView || rightView.webContents.isDestroyed()) return
  try { await rightView.webContents.insertCSS(DSH_UI_CSS) } catch {}
}

async function readDshSessions() {
  if (!rightView || rightView.webContents.isDestroyed()) return null
  const url = rightView.webContents.getURL()
  if (!/^http:\/\/127\.0\.0\.1:\d+\//.test(url)) return null
  try {
    return await rightView.webContents.executeJavaScript(`(async () => {
      let openedSidebar = false;
      if (document.querySelectorAll('[role="treeitem"][data-row-key^="session:"]').length === 0) {
        const toggle = document.querySelector('button[aria-label="打开侧边栏"]');
        if (toggle) {
          toggle.click();
          openedSidebar = true;
          await new Promise(resolve => setTimeout(resolve, 250));
        }
      }
      const sessions = [];
      const seen = new Set();
      let currentId = document.querySelector('[data-conversation-session]')?.getAttribute('data-conversation-session') || '';
      for (const row of document.querySelectorAll('[role="treeitem"][data-row-key^="session:"]')) {
        const label = [...row.querySelectorAll('button')]
          .map(button => button.getAttribute('aria-label') || '')
          .find(text => /^会话“(.+)”的操作$/.test(text));
        const match = (label || '').match(/^会话“(.+)”的操作$/);
        const titleNode = row.querySelector('[class*="_title"]');
        const title = (match?.[1] ?? titleNode?.textContent ?? '').trim();
        const id = (row.getAttribute('data-row-key') || '').slice('session:'.length);
        if (!title || !id || seen.has(id)) continue;
        seen.add(id);
        sessions.push({ id, title });
        if ((row.className || '').includes('_selected') || row.getAttribute('aria-selected') === 'true') currentId = id;
      }
      if (sessions.length === 0) {
        for (const button of document.querySelectorAll('button[aria-label^="会话“"]')) {
          const match = (button.getAttribute('aria-label') || '').match(/^会话“(.+)”的操作$/);
          const row = button.closest('[data-row-key^="session:"]');
          const id = row ? (row.getAttribute('data-row-key') || '').slice('session:'.length) : '';
          if (match && !seen.has(id || match[1])) {
            seen.add(id || match[1]);
            sessions.push({ id, title: match[1] });
          }
        }
      }
      if (openedSidebar) {
        const close = document.querySelector('button[aria-label="收起侧边栏"]');
        if (close) close.click();
        else document.querySelector('[data-sidebar-mask]')?.click();
      }
      return { sessions, currentId };
    })()`);

  } catch {
    return null
  }
}

async function refreshDshSessions() {
  const data = await readDshSessions()
  if (!data) return
  let sessions = data.sessions
  if (sessionTitleOverride) {
    const row = sessions.find(item => item.id === sessionTitleOverride.id)
    if (!row || row.title === sessionTitleOverride.title) {
      sessionTitleOverride = null
    } else {
      sessions = sessions.map(item => item.id === sessionTitleOverride.id ? { ...item, title: sessionTitleOverride.title } : item)
    }
  }
  const current = sessions.find(item => item.id === data.currentId)
  currentSession = {
    id: data.currentId || current?.id || '',
    title: current?.title || '',
  }
  let extrasChanged = false
  for (const session of sessions) {
    const extra = extraSessionTabs.get(session.id)
    const title = String(session.title ?? '').trim()
    if (extra && title && extra.title !== title) {
      extra.title = title
      extrasChanged = true
    }
  }
  if (extrasChanged) saveExtraSessionTabs()
  const mergedSessions = sessions.filter(session => !extraSessionTabs.has(session.id))
  for (const extra of extraSessionTabs.values()) {
    mergedSessions.push({ id: extra.id, title: extra.title || '新会话' })
  }
  dshSessionsSnapshot = { ...data, sessions: mergedSessions }
  if (railView && !railView.webContents.isDestroyed()) {
    railView.webContents.send('workbench:dsh-sessions', dshSessionsSnapshot)
  }
  if (topbarView && !topbarView.webContents.isDestroyed()) {
    topbarView.webContents.send('workbench:dsh-sessions', dshSessionsSnapshot)
  }
}

async function archiveDshSession(id) {
  if (typeof id !== 'string' || !/^session-[A-Za-z0-9-]+$/.test(id)) return { ok: false, error: '无效的会话 ID' }
  try {
    const value = await dshRpc('workspace/archiveSession', { request: { sessionId: id } })
    if (extraSessionTabs.delete(id)) saveExtraSessionTabs()
    await refreshDshSessions()
    log(`dsh session archived: ${id}`)
    return { ok: true, archived: value?.archivedSessionIds ?? [] }
  } catch (error) {
    if (error?.code === 'workspace/session-active') return { ok: false, error: '会话仍在运行，暂不能删除' }
    return { ok: false, error: String(error?.message || error) }
  }
}

async function deleteDshSessionWithConfirm(id, title) {
  if (typeof id !== 'string' || id === '') return { ok: false, error: '无效的会话' }
  if (id === currentSession.id) {
    await showRightAlert('无法删除', '当前正在使用的会话不能删除，请先切换到其他会话。')
    return { ok: false, error: '当前会话不能删除' }
  }
  const accepted = await showRightConfirm({
    title: '删除会话',
    message: `删除会话「${title || '新会话'}」？`,
    detail: '删除后会从列表中移除。',
    okText: '删除',
    danger: true,
  })
  if (!accepted) return { ok: false, canceled: true }
  if (id === currentSession.id) {
    await showRightAlert('无法删除', '当前正在使用的会话不能删除，请先切换到其他会话。')
    return { ok: false, error: '当前会话不能删除' }
  }
  const result = await archiveDshSession(id)
  if (!result?.ok) await showRightAlert('删除失败', result?.error ?? '删除失败')
  return result
}

async function renameDshSession(id, title) {
  if (typeof id !== 'string' || !/^session-[A-Za-z0-9-]+$/.test(id)) return { ok: false, error: '无效的会话 ID' }
  const name = String(title ?? '').trim()
  if (!name) return { ok: false, error: '名称不能为空' }
  try {
    const value = await dshRpc('session/rename', { request: { sessionId: id, title: name } })
    const accepted = typeof value?.title === 'string' ? value.title : name
    sessionTitleOverride = { id, title: accepted }
    if (currentSession.id === id) currentSession = { id, title: accepted }
    const extra = extraSessionTabs.get(id)
    if (extra && extra.title !== accepted) {
      extra.title = accepted
      saveExtraSessionTabs()
    }
    await refreshDshSessions()
    return { ok: true, title: accepted }
  } catch (error) {
    return { ok: false, error: String(error?.message || error) }
  }
}

async function readSessionUiState() {
  if (!rightView || rightView.webContents.isDestroyed()) return null
  try {
    const state = await rightView.webContents.executeJavaScript(`(async () => {
      const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
      let rows = [...document.querySelectorAll('[role="treeitem"][data-row-key^="session:"]')];
      let opened = false;
      if (rows.length === 0) {
        const opener = document.querySelector('[data-sidebar-opener="true"], button[aria-label="打开侧边栏"]');
        if (opener) {
          opener.click();
          opened = true;
          await wait(450);
          rows = [...document.querySelectorAll('[role="treeitem"][data-row-key^="session:"]')];
        }
      }
      const selected = rows.find(row => row.getAttribute('aria-selected') === 'true') || rows[0];
      const result = { currentId: '', blank: false, workspaceId: '' };
      if (selected) {
        result.currentId = (selected.getAttribute('data-row-key') || '').slice('session:'.length);
        const fiberKey = Object.keys(selected).find(key => key.startsWith('__reactFiber'));
        let fiber = fiberKey ? selected[fiberKey] : null;
        let tree = null;
        for (let i = 0; fiber && i < 30; i++) {
          if (fiber.memoizedProps && fiber.memoizedProps.workspaces && fiber.memoizedProps.list) {
            tree = fiber;
            break;
          }
          fiber = fiber.return;
        }
        const list = tree?.memoizedProps?.list;
        result.blank = list?.byId?.[result.currentId]?.blank === true;
        const raw = tree?.memoizedProps?.workspaces;
        const workspaces = Array.isArray(raw) ? raw : (raw?.items ?? []);
        const workspace = workspaces.find(item => Array.isArray(item.sessionIds) && item.sessionIds.includes(result.currentId));
        if (workspace) result.workspaceId = workspace.workspaceId;
        else {
          const cwd = list?.byId?.[result.currentId]?.cwd;
          const byPath = workspaces.find(item => typeof item.path === 'string' && item.path === cwd);
          if (byPath) result.workspaceId = byPath.workspaceId;
        }
      }
      if (opened) document.querySelector('button[aria-label="收起侧边栏"]')?.click();
      return result;
    })()`, true)
    return state ?? null
  } catch {
    return null
  }
}

async function openDshSessionById(id) {
  if (typeof id !== 'string' || !/^session-[A-Za-z0-9-]+$/.test(id)) return { ok: false, error: '无效的会话 ID' }
  if (!rightView || rightView.webContents.isDestroyed()) return { ok: false, error: '对话面板未加载' }
  try {
    const result = await rightView.webContents.executeJavaScript(`(async () => {
      const sessionId = ${JSON.stringify(id)};
      const rows = [...document.querySelectorAll('[role="treeitem"][data-row-key^="session:"]')];
      const anchor = rows.find(row => row.getAttribute('aria-selected') === 'true') || rows[0];
      if (!anchor) return { ok: false, error: '会话列表尚未加载' };
      const fiberKey = Object.keys(anchor).find(key => key.startsWith('__reactFiber'));
      let fiber = fiberKey ? anchor[fiberKey] : null;
      for (let i = 0; fiber && i < 30; i++) {
        const props = fiber.memoizedProps;
        if (props && typeof props.onOpen === 'function') {
          const name = fiber.type && typeof fiber.type === 'function' ? fiber.type.name : '';
          const source = String(props.onOpen);
          if (name === 'SessionNodeItem' || name === 'SearchResultItem' || source.includes('open(')) {
            props.onOpen(sessionId);
            return { ok: true };
          }
        }
        fiber = fiber.return;
      }
      return { ok: false, error: '无法打开该会话' };
    })()`, true)
    return result ?? { ok: false, error: '无法打开该会话' }
  } catch (error) {
    return { ok: false, error: String(error) }
  }
}

async function newDshSession() {
  if (!rightView || rightView.webContents.isDestroyed()) return { ok: false, error: '对话面板未加载' }
  const beforeId = currentSession.id
  const uiState = await readSessionUiState()
  if (uiState?.blank && uiState.currentId && uiState.workspaceId) {
    extraSessionTabs.set(uiState.currentId, {
      id: uiState.currentId,
      title: currentSession.title || '新会话',
    })
    saveExtraSessionTabs()
    try {
      const value = await dshRpc('session/create', { request: { workspaceId: uiState.workspaceId } })
      const newId = String(value?.sessionId ?? '')
      if (!newId) return { ok: false, error: '新建会话失败' }
      extraSessionTabs.set(newId, { id: newId, title: '新会话' })
      saveExtraSessionTabs()
      const opened = await openDshSessionById(newId)
      if (!opened?.ok) {
        extraSessionTabs.delete(newId)
        saveExtraSessionTabs()
        return { ok: false, error: opened?.error ?? '无法打开新会话' }
      }
      await new Promise(resolve => setTimeout(resolve, 700))
      await refreshDshSessions()
      try {
        await rightView.webContents.executeJavaScript(`(() => { const el = document.querySelector('[contenteditable="true"]'); if (el) el.focus(); return true })()`, true)
      } catch {}
      return { ok: true, created: true, sessionId: newId }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  }
  try {
    const result = await rightView.webContents.executeJavaScript(`(async () => {
      const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
      const findWorkspaceNew = () => [...document.querySelectorAll('button[aria-label]')]
        .find(button => /^在“.+”中新建会话$/.test(button.getAttribute('aria-label') || ''));
      const findGlobalNew = () => document.querySelector('button[class*="newSession"]')
        || [...document.querySelectorAll('button')].find(item => (item.innerText || '').trim().startsWith('新会话'));
      let opened = false;
      let button = findWorkspaceNew();
      if (!button) {
        const opener = document.querySelector('[data-sidebar-opener="true"], button[aria-label="打开侧边栏"]');
        if (opener) {
          opener.click();
          opened = true;
          await wait(450);
        }
        button = findWorkspaceNew();
      }
      if (!button) button = findGlobalNew();
      if (!button) {
        if (opened) document.querySelector('button[aria-label="收起侧边栏"]')?.click();
        return { ok: false, error: '未找到新建会话入口' };
      }
      button.click();
      await wait(500);
      if (opened) document.querySelector('button[aria-label="收起侧边栏"]')?.click();
      const composer = document.querySelector('[contenteditable="true"]');
      if (composer) composer.focus();
      return { ok: true };
    })()`, true)
    if (!result?.ok) return result
    await new Promise(resolve => setTimeout(resolve, 500))
    await refreshDshSessions()
    const created = currentSession.id !== '' && currentSession.id !== beforeId
    return { ok: true, created, sessionId: currentSession.id }
  } catch (error) {
    return { ok: false, error: String(error) }
  }
}

async function switchDshSession(id, title) {
  if (!rightView || rightView.webContents.isDestroyed()) return { ok: false, error: '对话面板未加载' }
  try {
    const result = await rightView.webContents.executeJavaScript(`(async () => {
      const sessionId = ${JSON.stringify(String(id ?? ''))};
      const title = ${JSON.stringify(String(title ?? ''))};
      const findRow = () => {
        if (sessionId) {
          return document.querySelector('[role="treeitem"][data-row-key="session:' + sessionId + '"]');
        }
        return [...document.querySelectorAll('[role="treeitem"][data-row-key^="session:"]')]
          .find(row => (row.innerText || '').includes(title)) || null;
      };
      const openSidebar = () => {
        const opener = document.querySelector('[data-sidebar-opener="true"], button[aria-label="打开侧边栏"]');
        if (!opener) return false;
        opener.click();
        return true;
      };
      const closeSidebar = () => {
        const toggle = document.querySelector('button[aria-label="收起侧边栏"]');
        if (toggle) toggle.click();
      };
      const openByFiber = (targetId) => {
        const rows = [...document.querySelectorAll('[role="treeitem"][data-row-key^="session:"]')];
        const anchor = rows.find(row => row.getAttribute('aria-selected') === 'true') || rows[0];
        if (!anchor) return false;
        const fiberKey = Object.keys(anchor).find(key => key.startsWith('__reactFiber'));
        let fiber = fiberKey ? anchor[fiberKey] : null;
        for (let i = 0; fiber && i < 30; i++) {
          const props = fiber.memoizedProps;
          if (props && typeof props.onOpen === 'function') {
            const name = fiber.type && typeof fiber.type === 'function' ? fiber.type.name : '';
            if (name === 'SessionNodeItem' || name === 'SearchResultItem' || String(props.onOpen).includes('open(')) {
              props.onOpen(targetId);
              return true;
            }
          }
          fiber = fiber.return;
        }
        return false;
      };
      let openedSidebar = false;
      let exitedPanel = false;
      let row = findRow();
      if (!row) {
        openedSidebar = openSidebar();
        if (openedSidebar) await new Promise(resolve => setTimeout(resolve, 400));
        row = findRow();
      }
      if (!row && sessionId && openByFiber(sessionId)) {
        await new Promise(resolve => setTimeout(resolve, 350));
        if (openedSidebar) closeSidebar();
        return { ok: true, exitedPanel: false };
      }
      if (!row) {
        const newButton = document.querySelector('button[aria-label="新建会话"]');
        if (newButton) {
          newButton.click();
          exitedPanel = true;
          await new Promise(resolve => setTimeout(resolve, 700));
          row = findRow();
          if (!row) {
            if (!openedSidebar) openedSidebar = openSidebar();
            if (openedSidebar) {
              await new Promise(resolve => setTimeout(resolve, 400));
              row = findRow();
            }
          }
        }
      }
      if (row) {
        row.click();
        await new Promise(resolve => setTimeout(resolve, 250));
        if (openedSidebar) closeSidebar();
        return { ok: true, exitedPanel };
      }
      if (openedSidebar) closeSidebar();
      if (exitedPanel && title === '新会话') return { ok: true, exitedPanel };
      return { ok: false, error: 'session row not found' };
    })()`, true)
    setTimeout(() => { void refreshDshSessions() }, 500)
    return result
  } catch (error) {
    return { ok: false, error: String(error) }
  }
}

function loginPartition(profileKey) {
  return `persist:workbench-${String(profileKey).replace(/[^A-Za-z0-9_-]/g, '-')}`
}

async function clearLoginState(account) {
  const target = session.fromPartition(loginPartition(account.profileKey))
  await target.clearStorageData()
  await target.clearCache()
}

function normalizeChromeDomain(value) {
  const text = String(value ?? '').trim().toLowerCase()
  if (!text) return ''
  try {
    return new URL(text.includes('://') ? text : `http://${text}`).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

async function runChromeImport(domains = []) {
  const script = join(ROOT, 'scripts', 'import-chrome-cookies.mjs')
  return await new Promise((resolve, reject) => {
    const list = [...new Set((Array.isArray(domains) ? domains : [domains]).map(normalizeChromeDomain).filter(Boolean))]
    const args = [script, ...(list.length > 0 ? ['--domains', list.join(',')] : [])]
    const child = spawn(process.execPath, args, {
      cwd: ROOT,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    })
    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => {
      child.kill()
      reject(new Error('读取 Chrome Cookies 超时'))
    }, 120_000)
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', chunk => { stdout += chunk })
    child.stderr.on('data', chunk => { stderr += chunk })
    child.on('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (code !== 0) {
        const message = (stderr.trim().split('\n').pop() || '读取 Chrome Cookies 失败').replace(/^chrome-import:\s*/, '')
        reject(new Error(message))
        return
      }
      try { resolve(JSON.parse(stdout.trim().split('\n').pop())) } catch {
        reject(new Error('Chrome Cookies 返回格式异常'))
      }
    })
  })
}

async function importCookiesInto(target, cookies) {
  let imported = 0
  let failed = 0
  const domains = new Set()
  for (const cookie of Array.isArray(cookies) ? cookies : []) {
    const cookieHost = String(cookie.domain || '').replace(/^\./, '')
    if (!cookieHost || !cookie.name) continue
    const url = `${cookie.secure ? 'https' : 'http'}://${cookieHost}${cookie.path || '/'}`
    const details = {
      url,
      name: cookie.name,
      value: cookie.value,
      path: cookie.path || '/',
      secure: cookie.secure === true,
      httpOnly: cookie.httpOnly === true,
      ...(cookie.expirationDate !== undefined ? { expirationDate: cookie.expirationDate } : {}),
      sameSite: cookie.sameSite || 'unspecified',
    }
    try {
      await target.cookies.set(cookie.domain ? { ...details, domain: cookie.domain } : details)
      imported += 1
      domains.add(cookieHost)
    } catch {
      try {
        await target.cookies.set(details)
        imported += 1
        domains.add(cookieHost)
      } catch {
        failed += 1
      }
    }
  }
  return { imported, failed, domains: domains.size }
}

async function importChromeCookies(account) {
  let host = ''
  try { host = new URL(account.loginUrl).hostname } catch {}
  if (!host) throw new Error('账号需要先填写登录网址')
  const result = await runChromeImport([host])
  const target = session.fromPartition(loginPartition(account.profileKey))
  const summary = await importCookiesInto(target, result.cookies)
  return { ...summary, skipped: Number(result.skipped || 0) }
}

async function importAllChromeCookies(domains = []) {
  const result = await runChromeImport(domains)
  const target = session.fromPartition('persist:workbench-default')
  const summary = await importCookiesInto(target, result.cookies)
  return { ...summary, skipped: Number(result.skipped || 0) }
}

async function openLoginAccount(site, id) {
  const account = loginProfiles.activate(site, id)
  if (!account) return { ok: false, error: '账号不存在' }
  const tabId = viewHost.createHumanTab({
    profileKey: account.profileKey,
    label: `${account.site} · ${account.name}`,
    ...(account.loginUrl ? { url: account.loginUrl } : {}),
  })
  log(`login profile opened: ${account.site}/${account.name}`)
  return { ok: true, id: tabId, account }
}

async function dshMenu(text) {
  if (!rightView || rightView.webContents.isDestroyed()) return { ok: false, error: '对话面板未加载' }
  try {
    return await rightView.webContents.executeJavaScript(`(() => {
      const text = ${JSON.stringify(String(text ?? ''))};
      const button = [...document.querySelectorAll('button')].find(item =>
        (item.innerText || '').trim() === text && (item.className || '').includes('panelRow'));
      if (!button) return { ok: false, error: text + ' button not found' };
      button.click();
      return { ok: true };
    })()`, true)
  } catch (error) {
    return { ok: false, error: String(error) }
  }
}

async function dshMore(action) {
  if (!rightView || rightView.webContents.isDestroyed()) return { ok: false, error: '对话面板未加载' }
  if (action === 'devtools') {
    rightView.webContents.openDevTools({ mode: 'detach' })
    return { ok: true }
  }
  return { ok: false, error: '未知操作' }
}

function deriveModelKeyRef(route) {
  return `${route.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}_API_KEY`
}

async function dshCookieHeader(origin) {
  try {
    const jar = await rightView.webContents.session.cookies.get({ url: `${origin}/` })
    if (jar.length > 0) return jar.map(cookie => `${cookie.name}=${cookie.value}`).join('; ')
  } catch {}
  if (!dshWebUrl) return ''
  try {
    const response = await fetch(dshWebUrl, { redirect: 'manual' })
    const setCookies = response.headers.getSetCookie?.() ?? []
    return setCookies.map(value => value.split(';', 1)[0]).join('; ')
  } catch {
    return ''
  }
}

async function dshRpc(endpoint, args) {
  if (!rightView || rightView.webContents.isDestroyed()) throw new Error('服务尚未就绪')
  let origin
  try {
    origin = new URL(rightView.webContents.getURL()).origin
  } catch {
    throw new Error('服务尚未就绪')
  }
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw new Error('服务尚未就绪')
  const cookie = await dshCookieHeader(origin)
  const response = await fetch(`${origin}/api/${endpoint}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: JSON.stringify({
      type: 'client-request',
      rpcId: randomUUID(),
      method: endpoint,
      payload: { args },
    }),
  })
  const body = await response.json().catch(() => null)
  if (response.status !== 200) throw new Error(`服务 API ${endpoint} 返回 HTTP ${response.status}`)
  const result = body?.result
  if (!result?.ok) {
    const failure = new Error(cleanUIText(result?.error?.message || `服务 API ${endpoint} 调用失败`))
    failure.code = result?.error?.code
    throw failure
  }
  return result.value
}

async function describePiAi() {
  const describe = await dshRpc('settings/describe', {})
  const section = describe?.namespaces?.find(entry => entry.ns === PI_AI_NS)
  if (!section) throw new Error('服务未提供模型设置')
  return { describe, section }
}

async function modelSettingsState() {
  const { describe, section } = await describePiAi()
  const routes = Object.entries(section.user?.providers ?? {})
  const refs = routes.map(([route, profile]) => profile?.apiKeyEnv ?? deriveModelKeyRef(route))
  let credentials = {}
  if (refs.length > 0) {
    try { credentials = await dshRpc('credentials/describe', { refs }) } catch {}
  }
  return {
    ok: true,
    writable: describe.writable !== false,
    revision: section.revision,
    protocols: MODEL_PROTOCOLS,
    providers: routes.map(([route, profile]) => {
      const keyRef = profile?.apiKeyEnv ?? deriveModelKeyRef(route)
      return {
        route,
        displayName: typeof profile?.displayName === 'string' ? profile.displayName : '',
        api: typeof profile?.api === 'string' ? profile.api : '',
        baseURL: typeof profile?.baseURL === 'string' ? profile.baseURL : '',
        models: Array.isArray(profile?.models)
          ? profile.models.map(model => ({ id: String(model?.id ?? ''), name: String(model?.name ?? '') }))
          : [],
        keyRef,
        keyConfigured: Boolean(credentials?.[keyRef]?.configured),
      }
    }),
  }
}

function normalizeModelProviderInput(input, existing) {
  const route = String(input?.route ?? '').trim()
  if (!MODEL_ROUTE_PATTERN.test(route)) {
    throw new Error('路由 ID 只能用小写字母、数字和中划线，且必须以字母开头')
  }
  const baseURL = String(input?.baseURL ?? '').trim()
  let parsed
  try {
    parsed = new URL(baseURL)
  } catch {
    throw new Error('Base URL 不是有效的网址')
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Base URL 必须以 http:// 或 https:// 开头')
  const api = String(input?.api ?? '')
  if (!MODEL_PROTOCOLS.includes(api)) throw new Error('请选择有效的 API 协议')
  const displayName = String(input?.displayName ?? '').trim()
  const rawModels = Array.isArray(input?.models) ? input.models : []
  if (rawModels.length === 0) throw new Error('至少填写一个模型 ID')
  const models = rawModels.map((model, index) => {
    const id = String(model?.id ?? '').trim()
    if (!id) throw new Error(`第 ${index + 1} 个模型缺少模型 ID`)
    const name = String(model?.name ?? '').trim()
    return name ? { id, name } : { id }
  })
  const profile = {
    ...(displayName ? { displayName } : {}),
    api,
    baseURL,
    models,
  }
  const existingProfile = existing?.[route]
  const keyRef = existingProfile?.apiKeyEnv ?? deriveModelKeyRef(route)
  return { route, profile, existingProfile, keyRef }
}

async function saveModelProvider(input) {
  const { describe, section } = await describePiAi()
  if (describe.writable === false) throw new Error('当前配置只读，无法保存')
  const existing = section.user?.providers ?? {}
  const { route, profile, existingProfile, keyRef } = normalizeModelProviderInput(input, existing)
  const apiKey = typeof input?.apiKey === 'string' ? input.apiKey.trim() : ''
  if (profile.api === 'google-generative-ai' && !apiKey && !existingProfile?.apiKeyEnv) {
    return { ok: false, error: 'Google Generative AI 协议必须填写 API Key' }
  }
  if (apiKey || existingProfile?.apiKeyEnv) profile.apiKeyEnv = keyRef
  const expectedRevision = Number.isInteger(input?.revision) ? input.revision : section.revision
  try {
    await dshRpc('settings/mutate', {
      ns: PI_AI_NS,
      ops: [{ op: 'set', path: ['providers', route], value: profile }],
      expectedRevision,
    })
  } catch (error) {
    if (error.code === 'settings/conflict') {
      return { ok: false, conflict: true, error: '模型设置已在别处修改，请关闭后重新打开模型设置' }
    }
    return { ok: false, error: String(error.message || error) }
  }
  if (apiKey) {
    try {
      await dshRpc('credentials/set', { ref: keyRef, value: apiKey })
    } catch (error) {
      return { ok: false, saved: true, error: `提供商已保存，但 API Key 写入失败：${String(error.message || error)}` }
    }
  }
  log(`model provider saved: route=${route}`)
  return modelSettingsState()
}

async function deleteModelProvider(route) {
  if (typeof route !== 'string' || !MODEL_ROUTE_PATTERN.test(route)) return { ok: false, error: '无效的路由 ID' }
  const { describe, section } = await describePiAi()
  if (describe.writable === false) return { ok: false, error: '当前配置只读' }
  const existing = section.user?.providers ?? {}
  const existingProfile = existing[route]
  if (!existingProfile) return { ok: false, error: '提供商不存在' }
  try {
    await dshRpc('settings/mutate', {
      ns: PI_AI_NS,
      ops: [{ op: 'unset', path: ['providers', route] }],
      expectedRevision: section.revision,
    })
  } catch (error) {
    return { ok: false, error: String(error.message || error) }
  }
  const keyRef = existingProfile?.apiKeyEnv
  if (keyRef) {
    try { await dshRpc('credentials/unset', { ref: keyRef }) } catch {}
  }
  log(`model provider removed: route=${route}`)
  return modelSettingsState()
}

function versionParts(value) {
  return String(value).split(/[.+-]/).map(part => Number.parseInt(part, 10) || 0)
}

function compareVersions(left, right) {
  const a = versionParts(left)
  const b = versionParts(right)
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const diff = (a[index] ?? 0) - (b[index] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

let updateDownloading = false

function sendUpdateProgress(phase, received, total) {
  if (!railView || railView.webContents.isDestroyed()) return
  const percent = total > 0 ? Math.min(100, Math.round(received * 100 / total)) : undefined
  railView.webContents.send('workbench:update-progress', { phase, received, total, percent })
}

async function downloadAndInstallUpdate(input) {
  if (process.platform !== 'win32') return { ok: false, error: '当前平台暂不支持自动更新' }
  if (updateDownloading) return { ok: false, error: '更新正在下载中' }
  const rawUrl = String(input?.url ?? '')
  let parsed
  try { parsed = new URL(rawUrl) } catch { return { ok: false, error: '无效的更新地址' } }
  if (!['http:', 'https:'].includes(parsed.protocol)) return { ok: false, error: '无效的更新地址' }
  const version = String(input?.version ?? 'latest').replace(/[^0-9A-Za-z._-]/g, '')
  const expected = typeof input?.sha256 === 'string' ? input.sha256.trim().toLowerCase().replace(/^sha256:/, '') : ''
  if (expected && !/^[0-9a-f]{64}$/.test(expected)) return { ok: false, error: '更新校验值格式错误' }
  const target = join(app.getPath('temp'), `Defo-Setup-${version || 'latest'}.exe`)
  updateDownloading = true
  try {
    const response = await fetch(parsed)
    if (!response.ok || !response.body) throw new Error(`下载失败（HTTP ${response.status}）`)
    const total = Number(response.headers.get('content-length')) || 0
    const output = createWriteStream(target)
    let outputError
    output.once('error', (error) => { outputError = error })
    const hash = createHash('sha256')
    let received = 0
    let lastSent = 0
    for await (const chunk of response.body) {
      const buffer = Buffer.from(chunk)
      hash.update(buffer)
      received += buffer.length
      if (outputError) throw outputError
      if (!output.write(buffer)) await new Promise((resolve) => output.once('drain', resolve))
      if (Date.now() - lastSent >= 250) {
        lastSent = Date.now()
        sendUpdateProgress('downloading', received, total)
      }
    }
    await new Promise((resolve, reject) => {
      output.end(() => (outputError ? reject(outputError) : resolve()))
    })
    sendUpdateProgress('downloading', received, total)
    if (expected && hash.digest('hex') !== expected) {
      try { unlinkSync(target) } catch {}
      throw new Error('安装包校验失败')
    }
    sendUpdateProgress('installing', received, total)
    const installer = spawn(target, [], { detached: true, stdio: 'ignore', windowsHide: false })
    installer.unref()
    setTimeout(() => { void shutdown(0) }, 800)
    return { ok: true, path: target }
  } catch (error) {
    try { unlinkSync(target) } catch {}
    sendUpdateProgress('error', 0, 0)
    return { ok: false, error: String(error?.message || error) }
  } finally {
    updateDownloading = false
  }
}

async function checkForUpdates() {
  let manifestUrl = process.env.DEFO_UPDATE_URL || ''
  if (!manifestUrl) {
    try {
      const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
      if (typeof pkg?.defo?.updateUrl === 'string') manifestUrl = pkg.defo.updateUrl
    } catch {}
  }
  if (!manifestUrl) {
    return { ok: true, current: APP_VERSION, latest: APP_VERSION, hasUpdate: false, local: true }
  }
  let manifestParsed
  try { manifestParsed = new URL(manifestUrl) } catch { return { ok: false, error: '更新地址无效' } }
  if (!['http:', 'https:'].includes(manifestParsed.protocol)) return { ok: false, error: '更新地址无效' }
  try {
    const response = await fetch(manifestUrl, { signal: AbortSignal.timeout(5000) })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const manifest = await response.json()
    const latest = typeof manifest?.version === 'string' ? manifest.version : APP_VERSION
    return {
      ok: true,
      current: APP_VERSION,
      latest,
      hasUpdate: compareVersions(latest, APP_VERSION) > 0,
      notes: typeof manifest?.notes === 'string' ? manifest.notes : '',
      url: typeof manifest?.url === 'string' ? manifest.url : '',
      sha256: typeof manifest?.sha256 === 'string' ? manifest.sha256 : '',
    }
  } catch {
    return { ok: false, error: '检查更新失败，请稍后再试' }
  }
}

async function openModelSettings() {
  if (modelSettingsWindow && !modelSettingsWindow.isDestroyed()) {
    modelSettingsWindow.show()
    modelSettingsWindow.focus()
    return { ok: true }
  }
  if (!rightView || rightView.webContents.isDestroyed()) return { ok: false, error: '对话面板未加载' }
  const pageUrl = rightView.webContents.getURL()
  if (!/^http:\/\/127\.0\.0\.1:\d+\//.test(pageUrl)) return { ok: false, error: '服务尚未就绪' }

  const settingsWindow = new BrowserWindow({
    width: 720,
    height: 620,
    resizable: false,
    maximizable: false,
    minimizable: false,
    show: false,
    title: '模型设置',
    icon: APP_ICON,
    frame: false,
    backgroundColor: '#ffffff',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: MODEL_SETTINGS_PRELOAD,
    },
  })
  modelSettingsWindow = settingsWindow
  settingsWindow.setMenu(null)
  settingsWindow.center()
  settingsWindow.on('page-title-updated', (event) => { event.preventDefault() })
  settingsWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  settingsWindow.on('closed', () => { modelSettingsWindow = undefined })

  try {
    await settingsWindow.loadFile(MODEL_SETTINGS_HTML)
    settingsWindow.show()
    settingsWindow.focus()
    return { ok: true }
  } catch (error) {
    try { settingsWindow.destroy() } catch {}
    modelSettingsWindow = undefined
    return { ok: false, error: String(error) }
  }
}
function discoverAdapterPatches() {
  if (!existsSync(ADAPTERS_DIR)) return []
  const patches = []
  for (const name of readdirSync(ADAPTERS_DIR).sort()) {
    const dir = join(ADAPTERS_DIR, name)
    if (!existsSync(join(dir, 'package.json'))) continue
    if (!existsSync(join(dir, 'patch.yml'))) continue
    patches.push(join(dir, 'patch.yml'))
  }
  return patches
}

function runProfileSetup() {
  return new Promise((resolve) => {
    const script = join(ROOT, 'scripts', 'setup.mjs')
    log(`running profile setup: ${script}`)
    const child = spawn(process.execPath, [script], {
      cwd: ROOT,
      env: {
        ...process.env,
        DSH_HOME,
        ELECTRON_RUN_AS_NODE: '1',
        WORKBENCH_DISTRIBUTION: app.isPackaged ? '1' : '0',
        WORKBENCH_NODE: undefined,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    })
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk) => log(`[setup] ${String(chunk).trimEnd()}`))
    child.stderr.on('data', (chunk) => log(`[setup stderr] ${String(chunk).trimEnd()}`))
    child.on('error', (error) => {
      log(`profile setup spawn failed: ${String(error)}`)
      resolve(false)
    })
    child.on('exit', (code) => resolve(code === 0))
  })
}

async function waitForProfileLinks() {
  const modules = join(PROFILE_DIR, 'node_modules')
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      for (const entry of readdirSync(modules, { withFileTypes: true })) {
        if (!entry.isSymbolicLink()) continue
        realpathSync.native(join(modules, entry.name))
      }
      return true
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  return false
}

async function startDsh(bridgeUrl, bridgeToken) {
  const profileMissing = !existsSync(PROFILE_DIR)
  if (profileMissing) {
    sendStatus('starting', '正在初始化…')
    rightView.webContents.loadURL(statusPage('正在初始化'))
  }
  const ready = await runProfileSetup()
  if (ready) {
    const linksReady = await waitForProfileLinks()
    if (!linksReady) log('profile links did not stabilize in time')
    await new Promise(resolve => setTimeout(resolve, 300))
  }
  if (!ready && profileMissing) {
    sendStatus('error', '初始化失败', '查看应用日志')
    rightView.webContents.loadURL(statusPage('初始化失败', '请查看应用日志后重试'))
    return
  }
  sendStatus('starting', '正在启动…', `profile: ${PROFILE}`)
  const adapterPatches = process.env.WORKBENCH_DISABLE_ADAPTERS === '1' ? [] : discoverAdapterPatches()
  const args = [DSH_BIN, '--profile', PROFILE, '--patch', PATCH]
  for (const patch of adapterPatches) args.push('--patch', patch)
  args.push('--no-open', '--port', '0')
  dshStderrTail = ''
  const dshRuntime = process.env.WORKBENCH_NODE || process.execPath
  const bundledNode = !process.env.WORKBENCH_NODE
  log(`spawn dsh: ${dshRuntime} ${args.join(' ')} (adapters=${adapterPatches.length})`)
  dshChild = spawn(dshRuntime, args, {
    cwd: ROOT,
    env: {
      ...process.env,
      ...(bundledNode ? { ELECTRON_RUN_AS_NODE: '1' } : {}),
      DSH_HOME,
      DSH_TELEMETRY_DISABLED: '1',
      WORKBENCH_BRIDGE_URL: bridgeUrl,
      WORKBENCH_BRIDGE_TOKEN: bridgeToken,
      WORKBENCH_HUMAN_DIR: HUMAN_DIR,
      WORKBENCH_LOGIN_PROFILES: LOGIN_PROFILES_FILE,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  })
  dshChild.stdout.setEncoding('utf8')
  dshChild.stderr.setEncoding('utf8')
  dshChild.stdout.on('data', (chunk) => {
    const text = chunk.trimEnd()
    log(`[dsh stdout] ${text.replace(/token=[^\s&]+/g, 'token=…')}`)
    const url = extractWebUrl(text)
    if (url) {
      log(`dsh web url received from stdout: ${url.replace(/token=[^\s&]+/, 'token=…')}`)
      dshRetryCount = 0
      sendStatus('ready', '已就绪', 'Agent 面板 · 真实网页视图')
      void loadWebUi(url)
    }
  })
  dshChild.stderr.on('data', (chunk) => {
    const text = chunk.trimEnd()
    log(`[dsh stderr] ${text}`)
    dshStderrTail = (dshStderrTail + text + '\n').slice(-8000)
    if (/error|failed|fatal|EADDRINUSE|Cannot find|ERR_/i.test(text)) {
      sendStatus('starting', '服务输出诊断…', text.split('\n').slice(-3).join(' '))
    }
  })
  dshChild.on('exit', (code, signal) => {
    if (shuttingDown) return
    log(`dsh exited code=${code} signal=${signal}`)
    const retryable = /realpath|errno: -4094/i.test(dshStderrTail)
    if (retryable && dshRetryCount < 30) {
      dshRetryCount += 1
      sendStatus('starting', `正在重试启动服务（${dshRetryCount}/30）…`)
      setTimeout(() => {
        if (!shuttingDown) void startDsh(bridgeUrl, bridgeToken)
      }, 3000)
      return
    }
    dshRetryCount = 0
    sendStatus('error', `服务已退出（${code ?? signal}）`, '查看应用日志')
    rightView.webContents.loadURL(statusPage('服务已退出', `退出码：${code ?? signal}\n\n查看应用日志获取完整诊断。`))
  })
  dshChild.on('error', (error) => {
    log(`dsh spawn error: ${String(error)}`)
    sendStatus('error', '无法启动服务', String(error))
  })
}

function createSplitterView(side) {
  const view = new WebContentsView({
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: SPLITTER_PRELOAD,
    },
  })
  view.setBackgroundColor('#ffffff')
  win.contentView.addChildView(view)
  view.webContents.loadFile(SPLITTER_HTML, { hash: side }).catch((error) => log(`splitter ${side} load failed: ${String(error)}`))
  return view
}

async function createWindow() {
  mkdirSync(LOG_DIR, { recursive: true })
  mkdirSync(HUMAN_DIR, { recursive: true })
  logStream = createWriteStream(LOG_FILE, { flags: 'a' })
  installBundledSkill()
  loadLayoutWidths()
  loadExtraSessionTabs()

  const display = screen.getPrimaryDisplay()
  const workArea = display.workAreaSize
  const scale = display.scaleFactor || 1
  const width = Math.min(Math.round(2600 / scale), workArea.width)
  const height = Math.min(Math.round(1400 / scale), workArea.height)
  win = new BaseWindow({
    width,
    height,
    minWidth: 960,
    minHeight: 600,
    show: true,
    title: 'Defo智能浏览器',
    frame: false,
    backgroundColor: '#f5f7fa',
  })
  try { win.setIcon(APP_ICON) } catch {}
  win.setBounds({
    x: Math.max(0, Math.round((workArea.width - width) / 2)),
    y: Math.max(0, Math.round((workArea.height - height) / 2)),
    width,
    height,
  })
  log(`display workArea=${JSON.stringify(workArea)} scale=${scale} window=${JSON.stringify(win.getBounds())}`)

  railView = new WebContentsView({
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: RAIL_PRELOAD,
    },
  })
  railView.setBackgroundColor('#ffffff')
  win.contentView.addChildView(railView)

  topbarView = new WebContentsView({
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: TOPBAR_PRELOAD,
    },
  })
  topbarView.setBackgroundColor('#ffffff')
  win.contentView.addChildView(topbarView)

  rightView = new WebContentsView({
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      partition: 'persist:workbench-ui',
      backgroundThrottling: false,
    },
  })
  rightView.setBackgroundColor('#ffffff')
  win.contentView.addChildView(rightView)
  rightView.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  rightView.webContents.on('did-finish-load', () => {
    void applyDshUiCss()
    setTimeout(() => { void refreshDshSessions() }, 300)
  })

  splitterLeftView = createSplitterView('left')
  splitterRightView = createSplitterView('right')
  try { win.contentView.removeChildView(railView) } catch {}
  try { win.contentView.addChildView(railView) } catch {}
  try { win.contentView.removeChildView(splitterLeftView) } catch {}
  try { win.contentView.addChildView(splitterLeftView) } catch {}
  try { win.contentView.removeChildView(splitterRightView) } catch {}
  try { win.contentView.addChildView(splitterRightView) } catch {}

  confirmView = new WebContentsView({
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: CONFIRM_PRELOAD,
    },
  })
  confirmView.setBackgroundColor('#f5f7fa')
  win.contentView.addChildView(confirmView)
  confirmView.setVisible(false)
  confirmReady = confirmView.webContents.loadFile(CONFIRM_HTML).then(() => true).catch((error) => {
    log(`confirm view load failed: ${String(error)}`)
    return false
  })
  ipcMain.on('workbench:right-confirm-reply', (event, id, accepted) => {
    if (!confirmView || event.sender !== confirmView.webContents) return
    if (!confirmPending || confirmPending.id !== id) return
    const { resolve } = confirmPending
    confirmPending = null
    try { confirmView.setVisible(false) } catch {}
    topbarView?.webContents.focus()
    resolve(accepted === true)
  })

  viewHost = new WorkbenchViewHost({
    window: win,
    getCenterBounds: () => browserBounds,
    onTasks: sendTasks,
    onTrail: sendTrail,
    trailDir: TRAIL_DIR,
    onViewAdded: raiseSplitters,
    onAddress: (state) => {
      if (topbarView && !topbarView.webContents.isDestroyed()) {
        topbarView.webContents.send('workbench:address-state', state)
      }
    },
  })

  layout()
  dshSessionsTimer = setInterval(() => { void refreshDshSessions() }, 3000)
  startWorkflowScheduler()
  win.on('resize', layout)
  win.on('maximize', () => { layout(); sendWindowState() })
  win.on('unmaximize', () => { layout(); sendWindowState() })
  win.on('restore', () => { layout(); sendWindowState() })
  win.on('closed', () => { void shutdown(0) })

  await railView.webContents.loadFile(RAIL_HTML)
  if (lastResult) railView.webContents.send('workbench:result', lastResult)
  for (const request of pendingHumans.values()) railView.webContents.send('workbench:human', request)
  await topbarView.webContents.loadFile(TOPBAR_HTML)
  viewHost.createHumanTab()
  topbarView.webContents.send('workbench:address-state', viewHost.addressState())
  layout()
  sendWindowState()
  await rightView.webContents.loadURL(statusPage('对话正在加载'))

  ipcMain.on('workbench:switch-task', (event, key) => {
    if (event.sender !== railView.webContents) return
    if (typeof key === 'string') viewHost.setVisibleTask(key)
  })
  ipcMain.on('workbench:topbar-tab-switch', (event, key) => {
    if (event.sender !== topbarView.webContents) return
    if (typeof key === 'string') viewHost.setVisibleTask(key)
  })
  ipcMain.on('workbench:topbar-tab-new', (event) => {
    if (event.sender !== topbarView.webContents) return
    viewHost.createHumanTab({ forceNew: true })
  })
  ipcMain.on('workbench:topbar-tab-close', (event, key) => {
    if (event.sender !== topbarView.webContents) return
    if (typeof key === 'string') viewHost.closeHumanTask(key)
  })
  ipcMain.on('workbench:rail-devtools', (event) => {
    if (event.sender !== railView.webContents) return
    railView.webContents.openDevTools({ mode: 'detach' })
  })
  async function readActivePageContext() {
    const record = viewHost.activeRecord()
    if (!record) return { ok: false, error: '当前没有打开的页面' }
    let url = ''
    let title = ''
    try { url = record.view.webContents.getURL() } catch {}
    try { title = record.view.webContents.getTitle() } catch {}
    if (!url || /^(about:blank|data:)/i.test(url)) return { ok: false, error: '当前页面还没有可引用的地址' }
    let page = { selection: '', pageText: '' }
    try {
      page = await record.view.webContents.executeJavaScript(`(() => {
        const selection = String(window.getSelection()?.toString() || '').trim()
        const pageText = selection ? '' : String(document.body?.innerText || '').replace(/\\n{3,}/g, '\\n\\n').trim().slice(0, 3000)
        return { selection: selection.slice(0, 4000), pageText }
      })()`, true)
    } catch {}
    const selection = String(page?.selection || '').trim()
    const pageText = String(page?.pageText || '').trim()
    return { ok: true, url, title: title || '未命名', selection, pageText }
  }

  async function insertIntoChat(text) {
    if (!rightView || rightView.webContents.isDestroyed()) return { ok: false, error: '对话面板尚未就绪' }
    try {
      if (win.isMinimized?.()) win.restore?.()
      win.show()
      win.focus()
      rightView.webContents.focus()
      const focused = await rightView.webContents.executeJavaScript(`(() => {
        const editor = document.querySelector('[contenteditable="true"]')
        if (!editor) return false
        editor.focus()
        return true
      })()`, true)
      if (!focused) return { ok: false, error: '对话输入框尚未就绪' }
      rightView.webContents.insertText(text)
      await new Promise((resolve) => setTimeout(resolve, 120))
      const length = await rightView.webContents.executeJavaScript(
        `document.querySelector('[contenteditable="true"]')?.textContent?.length || 0`,
        true,
      )
      if (!length) return { ok: false, error: '内容未能写入对话输入框' }
      return { ok: true }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  }

  ipcMain.handle('workbench:address-navigate', (event, value) => {
    if (event.sender !== topbarView.webContents) return { ok: false, error: 'unauthorized' }
    const text = String(value ?? '').trim().slice(0, 500)
    if (!text) return { ok: false, error: '请输入内容' }
    if (viewHost.normalizeAddress(text) === undefined && !/^[a-z][a-z0-9+.-]*:/i.test(text)) {
      return viewHost.navigateActive(`https://www.bing.com/search?q=${encodeURIComponent(text)}`)
    }
    return viewHost.navigateActive(text)
  })
  ipcMain.handle('workbench:topbar-metrics', (event) => {
    if (event.sender !== topbarView.webContents) return { railWidth, centerWidth: 0 }
    const [width] = win.getContentSize()
    clampWidths(width)
    return { railWidth, centerWidth: Math.max(0, width - railWidth - rightWidth) }
  })
  ipcMain.handle('workbench:topbar-tabs', (event) => {
    if (event.sender !== topbarView.webContents) return { ok: false, tabs: [] }
    return { ok: true, tabs: viewHost.listHumanTabs() }
  })
  async function askAiWithPage(value) {
    const question = String(value ?? '').trim().slice(0, 2000)
    if (!question) return { ok: false, error: '请输入问题' }
    const page = await readActivePageContext()
    const context = page.ok
      ? `【提问】\n${question}\n\n【当前页面】\n标题：${page.title}\n网址：${page.url}\n${page.selection ? `选中内容：\n${page.selection}` : page.pageText ? `页面内容：\n${page.pageText}` : ''}\n\n`
      : `【提问】\n${question}\n\n`
    return insertIntoChat(context)
  }

  async function citeCurrentPage() {
    const page = await readActivePageContext()
    if (!page.ok) return page
    if (!page.selection && !page.pageText) return { ok: false, error: '当前页面没有可引用的内容' }
    const context = `【引用页面】\n标题：${page.title}\n网址：${page.url}\n${page.selection ? `选中内容：\n${page.selection}` : `页面内容：\n${page.pageText}`}\n\n`
    const inserted = await insertIntoChat(context)
    if (!inserted.ok) return inserted
    return { ok: true, selected: page.selection !== '', chars: context.length }
  }

  function notifyTopbar(text) {
    if (!text) return
    if (topbarView && !topbarView.webContents.isDestroyed()) {
      topbarView.webContents.send('workbench:topbar-toast', { text: String(text) })
    }
  }

  async function insertReference(text) {
    const result = await insertIntoChat(text)
    notifyTopbar(result.ok ? '已插入到对话' : (result.error ?? '插入失败'))
    return result
  }

  function referenceTab(task) {
    const label = String(task?.label || task?.url || '标签').trim()
    const url = String(task?.url || '').trim()
    return insertReference(`@标签：${label}${url ? `\n${url}` : ''}\n`)
  }

  function referenceSpace(task) {
    const label = String(task?.label || task?.key || '空间').trim()
    return insertReference(`@空间：${label}\n`)
  }

  async function referenceFile() {
    const selection = await dialog.showOpenDialog({
      title: '引用文件',
      properties: ['openFile'],
    })
    if (selection.canceled || !selection.filePaths?.[0]) return { ok: false, canceled: true }
    return insertReference(`@文件：${selection.filePaths[0]}\n`)
  }

  function buildMentionItems() {
    const tabs = viewHost.listHumanTabs()
    const spaces = viewHost.listTasks()
    const tabItems = tabs.length > 0
      ? tabs.slice(0, 30).map(task => ({
        label: String(task.label || task.url || '浏览标签').slice(0, 90),
        click: () => { void referenceTab(task) },
      }))
      : [{ label: '暂无浏览标签', enabled: false }]
    const spaceItems = spaces.length > 0
      ? spaces.slice(0, 30).map(task => ({
        label: String(task.label || task.key || '智能体空间').slice(0, 90),
        click: () => { void referenceSpace(task) },
      }))
      : [{ label: '暂无智能体空间', enabled: false }]
    return [
      { label: '浏览标签', submenu: tabItems },
      { label: '智能体空间', submenu: spaceItems },
      { type: 'separator' },
      { label: '选择文件…', click: () => { void referenceFile() } },
    ]
  }

  function showMentionMenu() {
    const menu = Menu.buildFromTemplate(buildMentionItems())
    menu.popup()
    return { ok: true }
  }

  async function pasteImageToChat(image) {
    if (!image || image.isEmpty()) return { ok: false, error: '截图为空' }
    if (!rightView || rightView.webContents.isDestroyed()) return { ok: false, error: '对话面板尚未就绪' }
    try {
      const blob = new Blob([image.toPNG()], { type: 'image/png' })
      await clipboard.write([new ClipboardItem({ 'image/png': blob })])
    } catch (error) {
      log(`clipboard image write failed: ${String(error?.message || error)}`)
      return { ok: false, error: `无法写入剪贴板：${String(error?.message || error)}` }
    }
    try {
      if (win.isMinimized?.()) win.restore?.()
      win.show()
      win.focus()
      rightView.webContents.focus()
      const focused = await rightView.webContents.executeJavaScript(`(() => {
        const editor = document.querySelector('[contenteditable="true"]');
        if (!editor) return false;
        editor.focus();
        return true;
      })()`, true)
      if (!focused) return { ok: false, error: '对话输入框尚未就绪' }
      rightView.webContents.paste()
      await new Promise(resolve => setTimeout(resolve, 350))
      notifyTopbar('截图已放入对话')
      return { ok: true }
    } catch (error) {
      log(`screenshot paste failed: ${String(error?.message || error)}`)
      return { ok: false, error: String(error?.message || error) }
    }
  }

  const REGION_SELECT_SCRIPT = `(() => new Promise(resolve => {
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;cursor:crosshair;background:rgba(15,23,42,.18);';
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;border:2px solid #2f6fdf;background:rgba(47,111,223,.12);display:none;pointer-events:none;z-index:2147483647;';
    const hint = document.createElement('div');
    hint.textContent = '拖动选择区域，Esc 取消';
    hint.style.cssText = 'position:fixed;left:50%;top:16px;transform:translateX(-50%);padding:6px 12px;border-radius:8px;background:rgba(15,23,42,.85);color:#fff;font:12px/1.4 system-ui,sans-serif;z-index:2147483647;pointer-events:none;';
    overlay.appendChild(hint);
    document.documentElement.appendChild(overlay);
    document.documentElement.appendChild(box);
    let start = null;
    let done = false;
    const cleanup = () => {
      overlay.remove();
      box.remove();
      document.removeEventListener('keydown', onKey, true);
    };
    const finish = (value) => {
      if (done) return;
      done = true;
      cleanup();
      resolve(value);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        finish(null);
      }
    };
    document.addEventListener('keydown', onKey, true);
    overlay.addEventListener('mousedown', (event) => {
      event.preventDefault();
      start = { x: event.clientX, y: event.clientY };
      box.style.display = 'block';
      box.style.left = start.x + 'px';
      box.style.top = start.y + 'px';
      box.style.width = '0px';
      box.style.height = '0px';
    });
    overlay.addEventListener('mousemove', (event) => {
      if (start === null) return;
      const x = Math.min(start.x, event.clientX);
      const y = Math.min(start.y, event.clientY);
      box.style.left = x + 'px';
      box.style.top = y + 'px';
      box.style.width = Math.abs(event.clientX - start.x) + 'px';
      box.style.height = Math.abs(event.clientY - start.y) + 'px';
    });
    overlay.addEventListener('mouseup', (event) => {
      if (start === null) return;
      const x = Math.min(start.x, event.clientX);
      const y = Math.min(start.y, event.clientY);
      const width = Math.abs(event.clientX - start.x);
      const height = Math.abs(event.clientY - start.y);
      if (width < 8 || height < 8) {
        finish(null);
        return;
      }
      finish({ x, y, width, height });
    });
    overlay.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      finish(null);
    });
    setTimeout(() => finish(null), 30000);
  }))()`

  async function captureScreenshotAsk(region) {
    const record = viewHost.activeRecord()
    if (!record) {
      notifyTopbar('当前没有打开的页面')
      return { ok: false, error: '当前没有打开的页面' }
    }
    try {
      if (!region) {
        const image = await record.view.webContents.capturePage()
        return await pasteImageToChat(image)
      }
      const rect = await record.view.webContents.executeJavaScript(REGION_SELECT_SCRIPT, true)
      if (!rect) {
        notifyTopbar('已取消区域选择')
        return { ok: false, canceled: true }
      }
      await new Promise(resolve => setTimeout(resolve, 120))
      const image = await record.view.webContents.capturePage({
        x: Math.max(0, Math.round(rect.x)),
        y: Math.max(0, Math.round(rect.y)),
        width: Math.max(1, Math.round(rect.width)),
        height: Math.max(1, Math.round(rect.height)),
      })
      return await pasteImageToChat(image)
    } catch (error) {
      const message = String(error?.message || error)
      log(`screenshot ask failed: ${message}`)
      notifyTopbar(`截图失败：${message.slice(0, 80)}`)
      return { ok: false, error: message }
    }
  }

  async function runWorkflowFromMenu(name) {
    if (!agentServer) {
      notifyTopbar('智能体接入未开启')
      return
    }
    try {
      await agentServer.runWorkflow(String(name ?? ''))
      notifyTopbar(`妙招已完成：${name}`)
    } catch (error) {
      notifyTopbar(`妙招失败：${String(error?.message || error)}`)
    }
  }

  function showTopbarCommandMenu(value) {
    const text = String(value ?? '').trim().slice(0, 500)
    const workflows = listAgentWorkflows()
    const items = [
      {
        label: text ? `问 AI：${text.slice(0, 40)}` : '问 AI（在地址栏输入问题）',
        enabled: text !== '',
        click: () => { void askAiWithPage(text) },
      },
      { label: '引用选区 / 页面', click: () => { void citeCurrentPage() } },
      { type: 'separator' },
      { label: '截图提问（当前页面）', click: () => { void captureScreenshotAsk(false) } },
      { label: '区域截图提问', click: () => { void captureScreenshotAsk(true) } },
      { type: 'separator' },
      { label: '@ 引用标签 / 空间 / 文件', submenu: buildMentionItems() },
      { type: 'separator' },
      { label: '新建智能体会话', click: () => { void newDshSession() } },
    ]
    if (workflows.length > 0) {
      items.push({
        label: '运行妙招',
        submenu: workflows.slice(0, 25).map(workflow => ({
          label: String(workflow.name ?? '').slice(0, 80),
          click: () => { void runWorkflowFromMenu(workflow.name) },
        })),
      })
    } else {
      items.push({ label: '运行妙招（暂无）', enabled: false })
    }
    items.push({ type: 'separator' })
    items.push({ label: '插件', click: () => { void dshMenu('插件') } })
    items.push({ label: '自动化', click: () => { void dshMenu('自动化任务') } })
    const menu = Menu.buildFromTemplate(items)
    menu.popup()
    return { ok: true }
  }

  ipcMain.handle('workbench:ask-ai', async (event, value) => {
    if (event.sender !== topbarView.webContents) return { ok: false, error: 'unauthorized' }
    return askAiWithPage(value)
  })
  ipcMain.handle('workbench:cite-page', async (event) => {
    if (event.sender !== topbarView.webContents) return { ok: false, error: 'unauthorized' }
    return citeCurrentPage()
  })
  ipcMain.handle('workbench:topbar-command', (event, value) => {
    if (event.sender !== topbarView.webContents) return { ok: false, error: 'unauthorized' }
    return showTopbarCommandMenu(value)
  })
  ipcMain.handle('workbench:topbar-mention', (event) => {
    if (event.sender !== topbarView.webContents) return { ok: false, error: 'unauthorized' }
    return showMentionMenu()
  })
  for (const view of [rightView, railView]) {
    view.webContents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return
      if (!(input.control || input.meta)) return
      if (String(input.key || '').toLowerCase() !== 'k') return
      event.preventDefault()
      showTopbarCommandMenu('')
    })
  }
  ipcMain.on('workbench:address-back', (event) => {
    if (event.sender !== topbarView.webContents) return
    viewHost.back()
  })
  ipcMain.on('workbench:address-forward', (event) => {
    if (event.sender !== topbarView.webContents) return
    viewHost.forward()
  })
  ipcMain.on('workbench:address-reload', (event) => {
    if (event.sender !== topbarView.webContents) return
    viewHost.reload()
  })
  ipcMain.on('workbench:address-stop', (event) => {
    if (event.sender !== topbarView.webContents) return
    viewHost.stop()
  })
  ipcMain.on('workbench:window-minimize', (event) => {
    if (event.sender !== topbarView.webContents) return
    win.minimize()
  })
  ipcMain.on('workbench:window-toggle-maximize', (event) => {
    if (event.sender !== topbarView.webContents) return
    if (win.isMaximized()) win.unmaximize()
    else win.maximize()
  })
  ipcMain.on('workbench:window-close', (event) => {
    if (event.sender !== topbarView.webContents) return
    win.close()
  })
  ipcMain.handle('workbench:rename-session', (event, id, title) => {
    if (event.sender !== topbarView.webContents) return { ok: false, error: 'unauthorized' }
    return renameDshSession(id, title)
  })
  ipcMain.handle('workbench:topbar-session-copy', (event, id) => {
    if (event.sender !== topbarView.webContents) return { ok: false, error: 'unauthorized' }
    if (typeof id !== 'string' || !/^session-[A-Za-z0-9-]+$/.test(id)) return { ok: false, error: '无效的会话 ID' }
    clipboard.writeText(id)
    return { ok: true }
  })
  ipcMain.handle('workbench:topbar-sessions', (event) => {
    if (event.sender !== topbarView.webContents) return { ok: false, error: 'unauthorized', sessions: [] }
    return { ok: true, ...dshSessionsSnapshot }
  })
  ipcMain.handle('workbench:topbar-session-new', (event) => {
    if (event.sender !== topbarView.webContents) return { ok: false, error: 'unauthorized' }
    return newDshSession()
  })
  ipcMain.handle('workbench:topbar-session-switch', (event, id, title) => {
    if (event.sender !== topbarView.webContents) return { ok: false, error: 'unauthorized' }
    return switchDshSession(id, title)
  })
  ipcMain.handle('workbench:topbar-session-delete', (event, id, title) => {
    if (event.sender !== topbarView.webContents) return { ok: false, error: 'unauthorized' }
    return deleteDshSessionWithConfirm(id, title)
  })
  const splitterSideOf = (sender) => {
    if (splitterLeftView && sender === splitterLeftView.webContents) return 'left'
    if (splitterRightView && sender === splitterRightView.webContents) return 'right'
    return undefined
  }
  ipcMain.on('workbench:splitter-start', (event, side) => {
    const actual = splitterSideOf(event.sender)
    if (!actual || actual !== side) return
    const [width] = win.getContentSize()
    const origin = win.getBounds()
    const point = screen.getCursorScreenPoint()
    const boundary = actual === 'left' ? origin.x + railWidth : origin.x + width - rightWidth
    splitterDrag = { side: actual, offset: point.x - boundary }
  })
  ipcMain.on('workbench:splitter-move', (event, side) => {
    const actual = splitterSideOf(event.sender)
    if (!actual || actual !== side || splitterDrag?.side !== actual) return
    const [width] = win.getContentSize()
    const origin = win.getBounds()
    const point = screen.getCursorScreenPoint()
    if (actual === 'left') {
      const target = point.x - origin.x - splitterDrag.offset
      const maxRail = Math.max(MIN_RAIL_WIDTH, width - rightWidth - MIN_CENTER_WIDTH)
      railWidth = Math.round(Math.min(Math.max(target, MIN_RAIL_WIDTH), maxRail))
    } else {
      const boundaryTarget = point.x - splitterDrag.offset
      const target = origin.x + width - boundaryTarget
      const maxRight = Math.max(MIN_RIGHT_WIDTH, width - railWidth - MIN_CENTER_WIDTH)
      rightWidth = Math.round(Math.min(Math.max(target, MIN_RIGHT_WIDTH), maxRight))
    }
    layout()
    scheduleLayoutSave()
  })
  ipcMain.on('workbench:splitter-end', (event, side) => {
    const actual = splitterSideOf(event.sender)
    if (!actual || actual !== side) return
    splitterDrag = undefined
    clearTimeout(layoutSaveTimer)
    layoutSaveTimer = undefined
    saveLayoutWidths()
  })
  ipcMain.on('workbench:new-human-tab', (event) => {
    if (event.sender !== railView.webContents) return
    viewHost.createHumanTab({ reuseAny: false })
  })
  ipcMain.handle('workbench:close-human-tab', (event, key) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return viewHost.closeHumanTask(key)
  })
  ipcMain.handle('workbench:login-list', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return { ok: true, ...loginProfiles.list() }
  })
  ipcMain.handle('workbench:agent-access', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return { ok: true, ...agentAccessState() }
  })
  ipcMain.handle('workbench:agent-toggle', async (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    try {
      return agentServer ? await stopAgentAccess() : await startAgentAccess()
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:agent-install-skill', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    const result = installBundledSkill()
    return { ok: result.error === undefined, ...result, ...agentAccessState() }
  })
  ipcMain.handle('workbench:agent-copy-mcp', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    const state = agentAccessState()
    const command = `node "${join(state.skillPath, 'scripts', 'defo-mcp.mjs')}"`
    clipboard.writeText(command)
    return { ok: true, command }
  })
  ipcMain.on('workbench:agent-approval-response', (event, id, response) => {
    if (event.sender !== railView.webContents) return
    const pending = agentApprovals.get(String(id ?? ''))
    if (!pending) return
    agentApprovals.delete(String(id))
    pending.resolve(response?.allow === true, response?.always === true)
  })
  ipcMain.handle('workbench:agent-approvals-clear', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    saveAgentPolicy(clearSitePolicies(loadAgentPolicy()))
    return agentPolicyState()
  })
  ipcMain.handle('workbench:agent-policy', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return agentPolicyState()
  })
  ipcMain.handle('workbench:agent-policy-set', (event, payload) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    const site = typeof payload?.site === 'string' ? payload.site : ''
    const category = String(payload?.category ?? '')
    const level = String(payload?.level ?? '')
    if (!POLICY_CATEGORIES.includes(category)) return { ok: false, error: '无效的操作类别' }
    if (!POLICY_LEVELS.includes(level)) return { ok: false, error: '无效的策略级别' }
    saveAgentPolicy(setPolicyLevel(loadAgentPolicy(), site, category, level))
    return agentPolicyState()
  })
  ipcMain.handle('workbench:agent-policy-remove', (event, site) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    saveAgentPolicy(removeSitePolicy(loadAgentPolicy(), String(site ?? '')))
    return agentPolicyState()
  })
  ipcMain.handle('workbench:agent-policy-reset', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    saveAgentPolicy(defaultPolicy())
    return agentPolicyState()
  })
  ipcMain.handle('workbench:open-artifact', async (event, filePath) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    if (!isAllowedArtifactPath(filePath)) return { ok: false, error: '文件不在产物目录中' }
    const error = await shell.openPath(String(filePath))
    return error ? { ok: false, error } : { ok: true }
  })
  ipcMain.handle('workbench:trail-steps', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return { ok: true, steps: trailHistory }
  })
  ipcMain.handle('workbench:artifacts', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return { ok: true, artifacts: listArtifacts() }
  })
  ipcMain.handle('workbench:export-trail', async (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    if (trailHistory.length === 0) return { ok: false, error: '暂无可导出的轨迹' }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
    const selection = await dialog.showSaveDialog({
      title: '导出操作轨迹',
      buttonLabel: '保存',
      defaultPath: join(app.getPath('downloads'), `Defo-操作轨迹-${stamp}.html`),
      filters: [{ name: 'HTML', extensions: ['html'] }],
    })
    if (selection.canceled || !selection.filePath) return { ok: false, canceled: true }
    try {
      writeFileSync(selection.filePath, buildTrailHtml(trailHistory))
      return { ok: true, path: selection.filePath }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:workflows', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return { ok: true, workflows: listAgentWorkflows() }
  })
  ipcMain.handle('workbench:workflow-run', async (event, name, params) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    if (!agentServer) return { ok: false, error: '智能体接入未开启' }
    try {
      const result = await agentServer.runWorkflow(String(name ?? ''), params && typeof params === 'object' ? params : {})
      return { ok: true, ...result }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:workflow-delete', (event, name) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    try {
      unlinkSync(join(AGENT_WORKFLOW_DIR, workflowFileName(name)))
      const schedules = loadWorkflowSchedules().filter(item => item.name !== name)
      saveWorkflowSchedules(schedules)
      notifyWorkflowSchedules()
      return { ok: true }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:workflow-schedules', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return workflowScheduleState()
  })
  ipcMain.handle('workbench:workflow-schedule-set', (event, payload) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return upsertWorkflowSchedule(payload && typeof payload === 'object' ? payload : {})
  })
  ipcMain.handle('workbench:login-add', (event, payload) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    try {
      const account = loginProfiles.add(payload ?? {})
      return { ok: true, account, ...loginProfiles.list() }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:login-update', (event, payload) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    try {
      loginProfiles.update(payload ?? {})
      return { ok: true, ...loginProfiles.list() }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:login-activate', (event, site, id) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    try {
      loginProfiles.activate(site, id)
      return { ok: true, ...loginProfiles.list() }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:login-open', (event, site, id) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return openLoginAccount(site, id).catch(error => ({ ok: false, error: String(error?.message || error) }))
  })
  ipcMain.handle('workbench:login-import-chrome', async (event, site, id) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    try {
      const account = loginProfiles.get(site, id)
      if (!account) return { ok: false, error: '账号不存在' }
      const result = await importChromeCookies(account)
      return { ok: true, ...result }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:login-import-all', async (event, domains) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    try {
      const list = Array.isArray(domains) ? domains.slice(0, 20) : []
      return { ok: true, ...(await importAllChromeCookies(list)) }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:login-health', async (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    const health = {}
    for (const group of loginProfiles.list().sites) {
      for (const account of group.accounts) {
        try {
          const cookies = await session.fromPartition(loginPartition(account.profileKey)).cookies.get({})
          health[account.id] = { cookies: cookies.filter(cookie => !cookie.expirationDate || cookie.expirationDate * 1000 > Date.now()).length }
        } catch {
          health[account.id] = { cookies: 0 }
        }
      }
    }
    return { ok: true, health }
  })
  ipcMain.handle('workbench:login-clear', async (event, site, id) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    try {
      const account = loginProfiles.get(site, id)
      if (!account) return { ok: false, error: '账号不存在' }
      await clearLoginState(account)
      return { ok: true }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:login-remove', async (event, site, id) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    try {
      const account = loginProfiles.get(site, id)
      if (!account) return { ok: false, error: '账号不存在' }
      await clearLoginState(account)
      loginProfiles.remove(site, id)
      return { ok: true, ...loginProfiles.list() }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:dismiss-task', (event, key) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return viewHost.dismissTask(key)
  })
  ipcMain.handle('workbench:switch-task-tab', (event, key, viewId) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return viewHost.switchTaskTab(key, viewId)
  })
  ipcMain.handle('workbench:promote-task', (event, key) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return viewHost.promoteTaskTab(key)
  })
  ipcMain.handle('workbench:stop-task', (event, key) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return viewHost.stopTask(key)
  })
  ipcMain.handle('workbench:clear-result', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    lastResult = null
    return { ok: true }
  })
  ipcMain.handle('workbench:new-dsh-session', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return newDshSession()
  })
  ipcMain.handle('workbench:switch-dsh-session', (event, id, title) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return switchDshSession(id, title)
  })
  ipcMain.handle('workbench:archive-dsh-session', (event, id) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return archiveDshSession(id)
  })
  ipcMain.handle('workbench:dsh-menu', (event, text) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return dshMenu(text)
  })
  ipcMain.handle('workbench:dsh-more', (event, action) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return dshMore(action)
  })
  ipcMain.handle('workbench:model-settings', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return openModelSettings()
  })
  ipcMain.handle('workbench:about', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return { ok: true, name: app.getName(), version: APP_VERSION, developer: '览平科技工作室' }
  })
  ipcMain.handle('workbench:check-update', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return checkForUpdates()
  })
  ipcMain.handle('workbench:install-update', (event, payload) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return downloadAndInstallUpdate(payload)
  })
  ipcMain.on('workbench:model-settings-close', (event) => {
    if (modelSettingsWindow && event.sender === modelSettingsWindow.webContents) {
      modelSettingsWindow.close()
    }
  })
  ipcMain.handle('workbench:model-settings-load', async (event) => {
    if (!modelSettingsWindow || event.sender !== modelSettingsWindow.webContents) return { ok: false, error: 'unauthorized' }
    try {
      return await modelSettingsState()
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:model-settings-save', async (event, payload) => {
    if (!modelSettingsWindow || event.sender !== modelSettingsWindow.webContents) return { ok: false, error: 'unauthorized' }
    try {
      return await saveModelProvider(payload)
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:model-settings-delete', async (event, route) => {
    if (!modelSettingsWindow || event.sender !== modelSettingsWindow.webContents) return { ok: false, error: 'unauthorized' }
    try {
      return await deleteModelProvider(route)
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.on('workbench:takeover', (event, taskKey) => {
    if (event.sender !== railView.webContents) return
    if (typeof taskKey !== 'string') return
    viewHost.setVisibleTask(taskKey)
    win.show()
    win.focus()
  })
  ipcMain.on('workbench:human-done', (event, id) => {
    if (event.sender !== railView.webContents) return
    resolveHuman(id)
  })
  ipcMain.handle('workbench:export-result', (event, format) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return exportResult(format)
  })

  const token = randomBytes(24).toString('hex')
  bridge = await startBridge({
    token,
    host: viewHost,
    onWebUrl: (url) => {
      log(`dsh web url received: ${url.replace(/token=[^&]+/, 'token=…')}`)
      sendStatus('ready', '已就绪', '右侧是 Agent 面板，中间是真实网页视图')
      void loadWebUi(url)
    },
    onResult: sendResult,
    onHuman: sendHuman,
    onLog: log,
  })
  log(`bridge listening at ${bridge.url}`)

  try {
    await startAgentAccess()
  } catch (error) {
    log(`agent bridge failed: ${String(error)}`)
  }

  void startDsh(bridge.url, token)
}

async function shutdown(code) {
  if (shuttingDown) return
  shuttingDown = true
  try { clearInterval(dshSessionsTimer) } catch {}
  try { dshChild?.kill() } catch {}
  try { await stopAgentAccess() } catch {}
  try { await bridge?.close() } catch {}
  try { logStream?.end() } catch {}
  app.exit(code)
}

if (hasSingleInstanceLock) {
  app.on('second-instance', () => {
    if (!win || win.isDestroyed?.()) return
    log('second instance requested; focusing existing window')
    if (win.isMinimized?.()) win.restore?.()
    win.show()
    win.focus()
  })

  app.whenReady().then(() => {
    app.setAppUserModelId('com.defo.browser')
    Menu.setApplicationMenu(null)
    createWindow().catch((error) => {
      console.error(error)
      app.exit(1)
    })
  })

  app.on('window-all-closed', () => { void shutdown(0) })
  app.on('before-quit', (event) => {
    if (shuttingDown) return
    event.preventDefault()
    void shutdown(0)
  })
}