import { app, BaseWindow, BrowserWindow, ClipboardItem, Menu, WebContentsView, clipboard, dialog, ipcMain, nativeImage, nativeTheme, net, protocol, safeStorage, screen, session, shell } from 'electron'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { cpSync, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, unlinkSync, watch, writeFileSync } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, extname, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { WorkbenchViewHost } from './view-host.js'
import { startBridge } from './bridge-server.js'
import { startAgentServer } from './agent-server.js'
import { DownloadManager } from './download-manager.js'
import { FindController } from './find-controller.js'
import { SearchHost } from './search-host.js'
import { ArtifactMetaStore } from './artifact-meta.js'
import { PLAN_CONFLICT_STRATEGIES, decodePlanFile, encodePlanFile, sanitizePlanSteps } from './plan-portability.js'
import { LoginProfileStore } from './login-profiles.js'
import { writeCsv, writeXlsx } from './export.js'
import {
  isRedirectStatus,
  normalizeSha256,
  validateUpdateManifest,
  validateUpdateUrl,
  validateUpdateVersion,
} from './update-policy.js'
import { redactSensitive } from './log-redact.js'
import { acquireInstanceLock } from './instance-guard.js'
import { UPDATE_TICKET_TTL_MS, consumeUpdateTicket, createUpdateTicket } from './update-ticket.js'
import { compareVersions } from './version-compare.js'
import { buildHistoryContext, buildMultiTabContext, buildPageContext, buildSelectionContext, parseSourceBlocks, tabIdsInGroup } from './context-builder.js'
import { auditClaims, buildAutoCitationReport, checkCitations, citationSummary } from './citation-check.js'
import { auditCsvRows, auditResult, filterAuditEntries } from './audit-filter.js'
import { buildInjectionNotice, detectPromptInjection } from './untrusted-content.js'
import { ActionLimit } from './action-limit.js'
import { selectDismissableTaskKeys } from './task-status.js'
import { clearTrailState, dropTrailEntriesForScreenshots, isPathInside, listFilesInDirectory } from './artifact-cleanup.js'
import { BookmarkStore } from './bookmarks.js'
import { BookmarkIndex } from './bookmark-index.js'
import { UiSettingsStore } from './ui-settings.js'
import { WorkspaceStore, selectEmptyWorkspaceIds } from './workspaces.js'
import { TabGroupStore, buildTabGroupView } from './tab-groups.js'
import { SiteLearningStore } from './site-learnings.js'
import { organizeTabs, applySuggestions } from './tab-organizer.js'
import { discoverBrowserExtensions } from './extension-import.js'
import { loadBrowserExtensions } from './extension-loader.js'
import { buildImportReport } from './import-report.js'
import { humanTabsFromRecords, loadHumanTabs, saveHumanTabs } from './human-tabs.js'
import { defaultBrowserRoots, discoverProfiles, readBrowserBookmarks, readBrowserHistory } from './chrome-import.js'
import { createPowerShellDpapi, importPasswordsToVault, isChromiumPasswordImportAvailable, resolvePasswordRoots } from './chrome-passwords.js'
import { PasswordVault, VAULT_UNAVAILABLE_MESSAGE, groupVaultEntries } from './password-vault.js'
import { buildSessionReferenceText, extractLastAssistantText, extractLastUserText, findSessionFile, readSessionEvents } from './session-log.js'
import { HistoryIndex } from './history-index.js'
import { LocalTrash } from './local-trash.js'
import { buildDiagnosticsReport, diagnosticsText, findSensitiveLeaks } from './diagnostics.js'
import { RecoverySnapshotStore } from './recovery-snapshot.js'
import { SessionModelStore, describeModelCatalog, hasModel, normalizeModelCatalog, resolveModelSelection } from './model-selection.js'
import { findModelPreset, listModelPresets, presetToProvider } from './model-presets.js'
import { discoverLocalModels, mergeDiscoveredModels } from './local-model-discovery.js'
import { testModelConnection } from './model-connection-test.js'
import { suggestPoint } from './model-pinpoint.js'
import { readCredentialRef } from './credentials-file.js'
import { DataFlowLog, estimateTokens, isLocalProvider } from './data-flow.js'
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
// 回归自测时把产物与轨迹目录指到独立位置：左栏回归里有「清空产物」这类破坏性动作，
// 绝不能碰到用户真正的下载文件。
if (process.env.DEFO_QA_RAIL === '1') {
  const qaRoot = process.env.DEFO_QA_ROOT || join(app.getPath('userData'), 'qa-sandbox')
  process.env.DEFO_DOWNLOAD_ROOT = process.env.DEFO_DOWNLOAD_ROOT || join(qaRoot, 'downloads')
  process.env.DEFO_TRAIL_DIR = process.env.DEFO_TRAIL_DIR || join(qaRoot, 'trail')
  process.env.DEFO_QA_DOWNLOAD_DIR = process.env.DEFO_QA_DOWNLOAD_DIR || join(qaRoot, 'downloads')
}
// UI 实测时把普通页面下载也指到隔离目录，避免在真实「下载」文件夹里留下测试文件。
const QA_DOWNLOAD_DIR = process.env.DEFO_QA_DOWNLOAD_DIR || ''
if (QA_DOWNLOAD_DIR) {
  try { mkdirSync(QA_DOWNLOAD_DIR, { recursive: true }) } catch {}
}
const PAGE_DOWNLOAD_DIR = QA_DOWNLOAD_DIR || app.getPath('downloads')
try { mkdirSync(PAGE_DOWNLOAD_DIR, { recursive: true }) } catch {}

function uniqueDownloadPath(dir, filename) {
  const safe = String(filename || 'download').replace(/[\\/:*?"<>|]/g, '_').slice(0, 160) || 'download'
  const ext = extname(safe)
  const stem = safe.slice(0, safe.length - ext.length) || 'download'
  let candidate = join(dir, safe)
  let index = 1
  while (existsSync(candidate)) {
    candidate = join(dir, `${stem} (${index})${ext}`)
    index += 1
  }
  return candidate
}
const INSTANCE_LOCK_FILE = join(app.getPath('appData'), 'DefoBrowser', 'instance.lock')
const instanceLock = acquireInstanceLock({ file: INSTANCE_LOCK_FILE })
const instanceHeartbeat = instanceLock.ok
  ? setInterval(() => {
      if (instanceLock.ensure()) return
      console.error('global instance lock lost; quitting this instance')
      app.quit()
    }, 5000)
  : undefined
instanceHeartbeat?.unref?.()
process.on('exit', () => { try { if (instanceLock.ok) instanceLock.release() } catch {} })
const hasSingleInstanceLock = app.requestSingleInstanceLock()
const canStart = hasSingleInstanceLock && instanceLock.ok
if (!canStart) {
  if (instanceLock.ok) instanceLock.release()
  app.quit()
}
const RAIL_WIDTH = 360
const RIGHT_WIDTH = 460
const MIN_RAIL_WIDTH = 300
const MIN_RIGHT_WIDTH = 300
const MIN_CENTER_WIDTH = 360
const SPLITTER_WIDTH = 8
const TOPBAR_HEIGHT = 80
const FIND_BAR_HEIGHT = 40
const RAIL_TOP = 40
const DSH_HOME = process.env.DSH_HOME || join(homedir(), '.dsh')
const PROFILE = 'workbench'
const PROFILE_DIR = join(DSH_HOME, 'profiles', PROFILE)
const DSH_BIN = join(ROOT, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js')
const PATCH = join(ROOT, 'patch', 'workbench.cordis.yml')
const ADAPTERS_DIR = join(ROOT, 'adapters')
const LOG_DIR = join(app.getPath('userData'), 'logs')
const LOG_FILE = join(LOG_DIR, 'dsh.log')
const TRAIL_DIR = process.env.DEFO_TRAIL_DIR || join(app.getPath('userData'), 'trail')
const AGENT_DOWNLOAD_ROOT = process.env.DEFO_DOWNLOAD_ROOT || join(app.getPath('downloads'), 'Defo Browser')
const ARTIFACTS_DIR = join(AGENT_DOWNLOAD_ROOT, 'artifacts')
const LOGIN_PROFILES_FILE = process.env.DEFO_LOGIN_PROFILES || join(app.getPath('userData'), 'login-profiles.json')
const SESSION_MODELS_FILE = process.env.DEFO_SESSION_MODELS_FILE || join(app.getPath('userData'), 'session-models.json')
const PASSWORD_VAULT_FILE = process.env.DEFO_PASSWORD_VAULT || join(app.getPath('userData'), 'password-vault.bin')
const AGENT_ENDPOINT_FILE = process.env.DEFO_AGENT_ENDPOINT || join(app.getPath('userData'), 'agent-endpoint.json')
const AGENT_APPROVALS_FILE = process.env.DEFO_AGENT_APPROVALS || join(app.getPath('userData'), 'agent-approvals.json')
const AGENT_WORKFLOW_DIR = join(dirname(AGENT_ENDPOINT_FILE), 'workflows')
const WORKFLOW_SCHEDULES_FILE = join(app.getPath('userData'), 'workflow-schedules.json')
const SESSION_TABS_FILE = join(app.getPath('userData'), 'session-tabs.json')
const SELECTOR_CACHE_DIR = join(app.getPath('userData'), 'selector-cache')
const CHECKPOINT_DIR = join(app.getPath('userData'), 'agent-checkpoints')
const loginProfiles = new LoginProfileStore(LOGIN_PROFILES_FILE)
const sessionModels = new SessionModelStore(SESSION_MODELS_FILE)
let passwordVault
let passwordImporting = false

function getPasswordVault() {
  if (!passwordVault) passwordVault = new PasswordVault(PASSWORD_VAULT_FILE, safeStorage)
  return passwordVault
}
const HUMAN_DIR = join(app.getPath('userData'), 'human')
const BUNDLED_SKILL_DIR = join(ROOT, 'skills', 'defo-browser')
const RAIL_HTML = join(ROOT, 'electron', 'rail.html')
const RAIL_PRELOAD = join(ROOT, 'electron', 'rail-preload.cjs')
const TOPBAR_HTML = join(ROOT, 'electron', 'topbar.html')
const TOPBAR_PRELOAD = join(ROOT, 'electron', 'topbar-preload.cjs')
const FIND_BAR_HTML = join(ROOT, 'electron', 'find-bar.html')
const FIND_BAR_PRELOAD = join(ROOT, 'electron', 'find-bar-preload.cjs')
const DSH_VIEW_PRELOAD = join(ROOT, 'electron', 'dsh-view-preload.cjs')
const APP_ICON = join(ROOT, 'assets', 'defo.ico')
const SPLITTER_HTML = join(ROOT, 'electron', 'splitter.html')
const SPLITTER_PRELOAD = join(ROOT, 'electron', 'splitter-preload.cjs')
const CONFIRM_HTML = join(ROOT, 'electron', 'confirm.html')
const CONFIRM_PRELOAD = join(ROOT, 'electron', 'confirm-preload.cjs')
const PINPOINT_HTML = join(ROOT, 'electron', 'pinpoint.html')
const PINPOINT_PRELOAD = join(ROOT, 'electron', 'pinpoint-preload.cjs')
const LAYOUT_FILE = join(app.getPath('userData'), 'layout.json')
const MODEL_SETTINGS_HTML = join(ROOT, 'electron', 'model-settings.html')
const MODEL_SETTINGS_PRELOAD = join(ROOT, 'electron', 'model-settings-preload.cjs')
const CONTEXT_PANEL_HTML = join(ROOT, 'electron', 'context-panel.html')
const CONTEXT_PANEL_PRELOAD = join(ROOT, 'electron', 'context-panel-preload.cjs')
const HISTORY_INDEX_FILE = process.env.DEFO_HISTORY_INDEX || join(app.getPath('userData'), 'history-index.json')
const BOOKMARKS_FILE = process.env.DEFO_BOOKMARKS_FILE || join(app.getPath('userData'), 'bookmarks.json')
const BOOKMARK_INDEX_FILE = process.env.DEFO_BOOKMARK_INDEX || join(app.getPath('userData'), 'bookmark-index.json')
const UI_SETTINGS_FILE = process.env.DEFO_UI_SETTINGS_FILE || join(app.getPath('userData'), 'ui-settings.json')
const WORKSPACES_FILE = process.env.DEFO_WORKSPACES_FILE || join(app.getPath('userData'), 'workspaces.json')
const TAB_GROUPS_FILE = process.env.DEFO_TAB_GROUPS_FILE || join(app.getPath('userData'), 'tab-groups.json')
const SITE_LEARNINGS_FILE = process.env.DEFO_SITE_LEARNINGS_FILE || join(app.getPath('userData'), 'site-learnings.json')
const HUMAN_TABS_FILE = process.env.DEFO_HUMAN_TABS_FILE || join(app.getPath('userData'), 'human-tabs.json')
const DATA_FLOW_FILE = process.env.DEFO_DATA_FLOW_FILE || join(app.getPath('userData'), 'data-flow.json')
const RECOVERY_SNAPSHOT_FILE = process.env.DEFO_RECOVERY_SNAPSHOT || join(app.getPath('userData'), 'recovery-snapshot.json')
const TRASH_FILE = process.env.DEFO_TRASH_FILE || join(app.getPath('userData'), 'local-trash.json')
const TRASH_DIR = process.env.DEFO_TRASH_DIR || join(app.getPath('userData'), 'trash')
const artifactMeta = new ArtifactMetaStore(join(app.getPath('userData'), 'artifact-meta.json'))
const historyIndex = new HistoryIndex(HISTORY_INDEX_FILE)
const recoverySnapshot = new RecoverySnapshotStore(RECOVERY_SNAPSHOT_FILE)
const localTrash = new LocalTrash({ file: TRASH_FILE, dir: TRASH_DIR })
const bookmarkStore = new BookmarkStore(BOOKMARKS_FILE)
const bookmarkIndex = new BookmarkIndex({ file: BOOKMARK_INDEX_FILE })
try { bookmarkIndex.upsert(bookmarkStore.list()) } catch {}
const searchHost = new SearchHost({
  bookmarkFile: BOOKMARK_INDEX_FILE,
  historyFile: HISTORY_INDEX_FILE,
  fallback: (kind, query, options) => (kind === 'bookmarks' ? bookmarkIndex.search(query, options) : historyIndex.search(query, options)),
})
function syncBookmarkIndex() {
  try {
    bookmarkIndex.clear()
    bookmarkIndex.upsert(bookmarkStore.list())
  } catch {}
}

function chromiumExtensionRoots() {
  const roots = []
  for (const root of defaultBrowserRoots().filter(item => item.kind === 'chromium')) {
    const profiles = discoverProfiles(root)
    if (profiles.length === 0) {
      roots.push(root)
      continue
    }
    for (const profile of profiles) {
      roots.push({ name: `${root.name} · ${profile}`, path: join(root.path, profile) })
    }
  }
  return roots
}

function discoverExtensions() {
  const roots = chromiumExtensionRoots()
  if (roots.length === 0) return { roots, extensions: [], scanned: 0, skipped: 0, unsupported: 0 }
  const result = discoverBrowserExtensions({ roots })
  const byId = new Map()
  for (const item of result.extensions) {
    const existing = byId.get(item.id)
    if (!existing || compareVersions(item.version, existing.version) > 0) byId.set(item.id, item)
  }
  return { roots, ...result, extensions: [...byId.values()] }
}

function diagnosticsIndexState() {
  const describe = (name, file) => {
    try {
      const info = statSync(file)
      return { name, bytes: info.size, exists: true }
    } catch {
      return { name, bytes: 0, exists: false }
    }
  }
  return [
    describe('历史索引', HISTORY_INDEX_FILE),
    describe('书签索引', BOOKMARK_INDEX_FILE),
    describe('产物元数据', join(app.getPath('userData'), 'artifact-meta.json')),
    describe('回收站', TRASH_FILE),
  ]
}

function diagnosticsState() {
  const record = viewHost?.activeRecord?.()
  const page = record
    ? {
      title: record.view?.webContents?.getTitle?.() || record.label || '',
      url: record.url || record.view?.webContents?.getURL?.() || '',
      viewId: record.id || '',
      kind: record.kind || '',
    }
    : {}
  const memory = process.memoryUsage()
  return buildDiagnosticsReport({
    appVersion: APP_VERSION,
    page,
    consoleEvents: Array.isArray(record?.console) ? record.console : [],
    networkEvents: Array.isArray(record?.network) ? record.network : [],
    worker: searchHost?.stats?.() ?? {},
    indexes: diagnosticsIndexState(),
    memory,
  })
}

async function unifiedSearch(query) {
  const text = String(query ?? '').trim().slice(0, 200)
  if (!text) return { query: text, bookmarks: [], history: [], sessions: [] }
  const lower = text.toLowerCase()
  const [bookmarkHits, historyHits] = await Promise.all([
    searchHost.searchWithFallback('bookmarks', text, { limit: 8 }),
    searchHost.searchWithFallback('history', text, { limit: 8 }),
  ])
  const bookmarks = bookmarkHits.map(item => ({
    id: item.id,
    title: item.title || item.url,
    url: item.url,
    snippet: item.snippet,
  }))
  const history = historyHits.map(item => ({
    id: item.id,
    title: item.title || item.url,
    url: item.url,
    visitedAt: item.visitedAt,
    snippet: item.snippet,
  }))
  const sessions = (Array.isArray(dshSessionsSnapshot.sessions) ? dshSessionsSnapshot.sessions : [])
    .filter(session => String(session?.title || '').toLowerCase().includes(lower))
    .slice(0, 8)
    .map(session => ({ id: session.id, title: session.title || '未命名会话' }))
  return { query: text, bookmarks, history, sessions }
}
const uiSettings = new UiSettingsStore(UI_SETTINGS_FILE)
const workspaceStore = new WorkspaceStore(WORKSPACES_FILE)
const tabGroupStore = new TabGroupStore(TAB_GROUPS_FILE)
const siteLearningStore = new SiteLearningStore(SITE_LEARNINGS_FILE)
const dataFlowLog = new DataFlowLog(DATA_FLOW_FILE)
let humanTabsSaveTimer
let restoringHumanTabs = false
const historyVisitSeen = new Map()
let contextPanelWindow

ipcMain.on('defo:selection-entry-setting', (event) => {
  const settings = uiSettings.get()
  event.returnValue = settings.selectionEntry !== false && settings.aiPanel !== false
})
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
let findView
let findOpen = false
let downloadManager
const findController = new FindController({
  onUpdate: (state) => {
    if (findView && !findView.webContents.isDestroyed()) {
      findView.webContents.send('workbench:find-update', state)
    }
  },
})
let browserBounds = { x: RAIL_WIDTH, y: TOPBAR_HEIGHT, width: 800, height: 720 }
let viewHost
let bridge
let agentServer
const agentAudit = []
const agentApprovals = new Map()
const agentApprovalQueue = []
let activeAgentApprovalId = ''
const pausedTasks = new Set()
const pausedPreviousStatus = new Map()
const internalActionLimit = new ActionLimit(process.env.DEFO_MAX_INTERNAL_ACTIONS || 300)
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
    sessionTabOrder = (Array.isArray(value?.order) ? value.order : [])
      .map(id => String(id ?? ''))
      .filter(id => /^session-[A-Za-z0-9-]+$/.test(id))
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
    writeFileSync(SESSION_TABS_FILE, `${JSON.stringify({ version: 1, tabs: [...extraSessionTabs.values()], order: sessionTabOrder }, null, 2)}\n`)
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

const pendingPlanImports = new Map()
const PLAN_IMPORT_TTL_MS = 10 * 60 * 1000

function readAgentWorkflow(name) {
  const value = String(name ?? '').trim()
  if (!value) throw new Error('妙招名称不能为空')
  const file = join(AGENT_WORKFLOW_DIR, workflowFileName(value))
  if (!existsSync(file)) throw new Error('妙招不存在')
  const workflow = JSON.parse(readFileSync(file, 'utf8'))
  if (!workflow || !Array.isArray(workflow.steps)) throw new Error('妙招内容不完整')
  return workflow
}

function planFromToolkit(item) {
  if (!item) throw new Error('站点工具包不存在')
  return {
    type: 'toolkit',
    site: item.site,
    name: item.name,
    enabled: item.enabled !== false,
    steps: item.steps,
    ...(item.notes ? { notes: item.notes } : {}),
  }
}

function planFromWorkflow(name) {
  const workflow = readAgentWorkflow(name)
  return {
    type: 'workflow',
    ...(workflow.site ? { site: workflow.site } : {}),
    name: workflow.name || String(name),
    enabled: true,
    steps: workflow.steps,
  }
}

function planExportPlans(payload) {
  const type = String(payload?.type ?? '')
  if (type === 'toolkit') return [planFromToolkit(siteLearningStore.get(String(payload?.id ?? '')))]
  if (type === 'workflow') return [planFromWorkflow(payload?.name)]
  throw new Error('方案类型必须是 toolkit 或 workflow')
}

function planConflictMap(plans) {
  const toolkits = new Set(siteLearningStore.list().map(item => `${item.site}:${item.name}`))
  const workflows = new Set(listAgentWorkflows().map(item => item.name))
  return plans.map(plan => ({
    ...plan,
    conflict: plan.type === 'toolkit'
      ? toolkits.has(`${plan.site}:${plan.name}`)
      : workflows.has(plan.name),
  }))
}

function planNameExists(plan, name) {
  if (plan.type === 'toolkit') return siteLearningStore.list().some(item => item.site === plan.site && item.name === name)
  return existsSync(join(AGENT_WORKFLOW_DIR, workflowFileName(name)))
}

function renamedPlanName(plan) {
  let candidate = `${plan.name}（导入）`
  let index = 2
  while (planNameExists(plan, candidate)) {
    candidate = `${plan.name}（导入${index}）`
    index += 1
  }
  return candidate
}

function applyImportedPlans(plans, strategy) {
  const counts = { imported: 0, overwritten: 0, renamed: 0, skipped: 0 }
  for (const plan of plans) {
    const existing = plan.type === 'toolkit'
      ? siteLearningStore.list().find(item => item.site === plan.site && item.name === plan.name)
      : undefined
    const conflict = plan.type === 'toolkit' ? Boolean(existing) : planNameExists(plan, plan.name)
    if (conflict && strategy === 'skip') {
      counts.skipped += 1
      continue
    }
    let name = plan.name
    let id
    if (conflict && strategy === 'rename') {
      name = renamedPlanName(plan)
      counts.renamed += 1
    } else if (conflict && strategy === 'overwrite') {
      id = existing?.id
      counts.overwritten += 1
    } else {
      counts.imported += 1
    }
    if (plan.type === 'toolkit') {
      siteLearningStore.save({
        ...(id ? { id } : {}),
        site: plan.site,
        name,
        steps: plan.steps,
        enabled: plan.enabled,
        notes: plan.notes ?? '',
        sourceWorkflow: '导入方案',
      })
      continue
    }
    mkdirSync(AGENT_WORKFLOW_DIR, { recursive: true })
    writeFileSync(join(AGENT_WORKFLOW_DIR, workflowFileName(name)), `${JSON.stringify({
      version: 1,
      name,
      site: plan.site ?? '',
      updatedAt: new Date().toISOString(),
      steps: plan.steps,
      source: 'import',
    }, null, 2)}\n`, 'utf8')
  }
  return counts
}

function recordPlanImportAudit(counts) {
  const entry = {
    at: new Date().toISOString(),
    space: '导入方案',
    tool: 'plan_import',
    ok: true,
    category: 'read',
    policy: 'allow',
    imported: true,
    ...counts,
  }
  agentAudit.push(entry)
  if (agentAudit.length > 30) agentAudit.splice(0, agentAudit.length - 30)
  if (railView && !railView.webContents.isDestroyed()) railView.webContents.send('workbench:agent-audit', entry)
}

function normalizeWorkflowSchedule(value) {  const name = String(value?.name ?? '').trim().slice(0, 80)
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

function pumpAgentApprovals() {
  if (activeAgentApprovalId || agentApprovalQueue.length === 0) return
  if (!railView || railView.webContents.isDestroyed()) {
    while (agentApprovalQueue.length > 0) agentApprovalQueue.shift().resolve(false)
    return
  }
  const entry = agentApprovalQueue.shift()
  activeAgentApprovalId = entry.id
  entry.timer = setTimeout(() => {
    finishAgentApproval(entry.id, false, false, true)
  }, 130_000)
  agentApprovals.set(entry.id, entry)
  railView.webContents.send('workbench:agent-approval', {
    id: entry.id,
    site: entry.site || '未知站点',
    tool: entry.tool,
    space: entry.space,
    summary: entry.summary,
    category: entry.category,
    categories: entry.categories,
    categoryLabel: POLICY_LABELS[entry.category] ?? '',
    hardConfirm: entry.hardConfirm === true,
    ...(entry.reason ? { reason: entry.reason } : {}),
    level: 'ask',
  })
  scheduleRecoverySnapshot()
}

function finishAgentApproval(id, allow, always, notifyCancel = false, global = false) {
  const entry = agentApprovals.get(String(id ?? ''))
  if (!entry) return
  clearTimeout(entry.timer)
  agentApprovals.delete(entry.id)
  if (activeAgentApprovalId === entry.id) activeAgentApprovalId = ''
  if (notifyCancel && railView && !railView.webContents.isDestroyed()) {
    railView.webContents.send('workbench:agent-approval-cancel', { id: entry.id })
  }
  if (allow === true && !entry.hardConfirm && entry.categories.length > 0 && (global || (always && entry.site))) {
    let policy = loadAgentPolicy()
    if (global) {
      for (const value of entry.categories) policy.defaults[value] = 'allow'
    } else {
      for (const value of entry.categories) policy = setPolicyLevel(policy, entry.site, value, 'allow')
    }
    saveAgentPolicy(policy)
  }
  entry.resolve(allow === true)
  pumpAgentApprovals()
  scheduleRecoverySnapshot()
}

function failPendingAgentApprovals() {
  if (activeAgentApprovalId) {
    const entry = agentApprovals.get(activeAgentApprovalId)
    if (entry) {
      clearTimeout(entry.timer)
      if (railView && !railView.webContents.isDestroyed()) {
        railView.webContents.send('workbench:agent-approval-cancel', { id: entry.id })
      }
      entry.resolve(false)
    }
    agentApprovals.delete(activeAgentApprovalId)
    activeAgentApprovalId = ''
  }
  while (agentApprovalQueue.length > 0) {
    const entry = agentApprovalQueue.shift()
    if (railView && !railView.webContents.isDestroyed()) {
      railView.webContents.send('workbench:agent-approval-cancel', { id: entry.id })
    }
    entry.resolve(false)
  }
}

function requestAgentApproval(info) {
  const site = String(info?.site ?? '').trim().toLowerCase()
  const category = String(info?.category ?? '')
  const categories = [...new Set((Array.isArray(info?.categories) ? info.categories : [category]).filter(value => POLICY_CATEGORIES.includes(value)))]
  if (!railView || railView.webContents.isDestroyed()) return Promise.resolve(false)
  // 基准/自动化开关：只对外部 loopback 桥接生效，仍要留审计痕迹。
  if (process.env.DEFO_AGENT_AUTO_APPROVE === '1') {
    log(`agent auto-approved: ${String(info?.tool ?? '')} site=${site} category=${category}`)
    return Promise.resolve(true)
  }
  const id = randomUUID()
  return new Promise((resolve) => {
    agentApprovalQueue.push({
      id,
      site,
      category,
      categories,
      tool: String(info?.tool ?? ''),
      space: String(info?.space ?? ''),
      summary: String(info?.summary ?? ''),
      hardConfirm: info?.hardConfirm === true,
      reason: String(info?.reason ?? ''),
      resolve,
      timer: undefined,
    })
    pumpAgentApprovals()
    scheduleRecoverySnapshot()
  })
}

let dshChild
let dshRetryCount = 0
let dshStderrTail = ''
let logStream
let shuttingDown = false
let recoverySnapshotTimer
let recoverySnapshotInterval
let recoveryReady = false
let lastRecoveryInfo = null
let lastResult = null
let lastContextSources = []
let pendingAutoCitation = null
let dshSessionsTimer
let dataFlowTimer
let dshWebUrl
let dshCookiesCleared = false
let modelSettingsWindow
let splitterLeftView
let splitterRightView
let splitterDrag
let currentSession = { id: '', title: '' }
let dshSessionsSnapshot = { sessions: [], currentId: '', current: '' }
const extraSessionTabs = new Map()
let sessionTabOrder = []
let confirmView
let confirmReady
let confirmPending
const confirmQueue = []
let pinpointView
let pinpointReady
let pinpointPending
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
  if (process.env.WORKBENCH_VERBOSE === '1') console.log(`[workbench] ${phase}: ${redactSensitive(text)}`)
}

function recoveryTaskStates() {
  if (!viewHost) return []
  return [...viewHost.taskStates.values()]
    .filter(state => state.kind !== 'human')
    .map(state => ({
      key: state.key,
      label: state.label,
      kind: 'agent',
      status: state.status,
      control: state.control,
      paused: state.paused === true,
      workspaceId: state.workspaceId,
      latestAction: state.latestAction,
      error: state.error,
      todos: state.todos,
      updatedAt: state.updatedAt,
    }))
}

function recoveryApprovalStates() {
  const pending = []
  const active = activeAgentApprovalId ? agentApprovals.get(activeAgentApprovalId) : undefined
  if (active) pending.push(active)
  pending.push(...agentApprovalQueue)
  return pending.map(entry => ({
    id: entry.id,
    site: entry.site,
    tool: entry.tool,
    space: entry.space,
    category: entry.category,
    categories: entry.categories,
    hardConfirm: entry.hardConfirm,
  }))
}

function writeRecoverySnapshot({ cleanExit = false } = {}) {
  if (recoverySnapshotTimer) clearTimeout(recoverySnapshotTimer)
  recoverySnapshotTimer = undefined
  return recoverySnapshot.write({
    tasks: recoveryTaskStates(),
    approvals: recoveryApprovalStates(),
    activeApprovalId: activeAgentApprovalId,
    cleanExit,
    appVersion: APP_VERSION,
  })
}

function scheduleRecoverySnapshot(delay = 600) {
  if (shuttingDown || !recoveryReady || recoverySnapshotTimer) return
  recoverySnapshotTimer = setTimeout(() => {
    recoverySnapshotTimer = undefined
    writeRecoverySnapshot()
  }, delay)
  recoverySnapshotTimer.unref?.()
}

function recoverApplicationState() {
  recoverySnapshot.prune()
  const snapshot = recoverySnapshot.read()
  recoveryReady = true
  if (!snapshot) {
    lastRecoveryInfo = { abnormal: false, restored: 0, abandonedApprovals: 0, text: '' }
    scheduleRecoverySnapshot(1500)
    return 0
  }
  if (snapshot.cleanExit) {
    lastRecoveryInfo = { abnormal: false, restored: 0, abandonedApprovals: 0, text: '' }
    scheduleRecoverySnapshot(1500)
    return 0
  }
  const restored = viewHost?.restoreTaskStates(snapshot.tasks) ?? 0
  const abandonedApprovals = snapshot.approvals.length
  const parts = []
  if (restored > 0) parts.push(`已恢复 ${restored} 个任务状态`)
  if (abandonedApprovals > 0) parts.push(`${abandonedApprovals} 个未提交审批已作废，不会重复弹出`)
  const text = `上次异常退出，${parts.length > 0 ? parts.join('，') : '已恢复界面状态'}`
  lastRecoveryInfo = { abnormal: true, restored, abandonedApprovals, text }
  log(`recovery: ${text}`)
  sendStatus('recovered', text, '崩溃恢复只恢复状态，不重放已执行的操作')
  if (topbarView && !topbarView.webContents.isDestroyed()) {
    topbarView.webContents.send('workbench:topbar-toast', { text })
  }
  scheduleRecoverySnapshot(1500)
  return restored
}

function scheduleHumanTabsSave() {
  if (restoringHumanTabs) return
  if (humanTabsSaveTimer) clearTimeout(humanTabsSaveTimer)
  humanTabsSaveTimer = setTimeout(() => {
    humanTabsSaveTimer = undefined
    if (!viewHost) return
    saveHumanTabs(HUMAN_TABS_FILE, humanTabsFromRecords([...viewHost.views.values()], workspaceStore.get().activeId))
  }, 350)
  humanTabsSaveTimer.unref?.()
}

function withTabGroup(task) {
  if (!task?.groupId) return task
  const group = tabGroupStore.get(task.groupId)
  if (!group || group.workspaceId !== (task.workspaceId || 'default')) return task
  return { ...task, group: { id: group.id, name: group.name, color: group.color } }
}

function sendTasks(tasks) {
  if (Array.isArray(tasks)) internalActionLimit.prune(new Set(tasks.map(task => task.key)))
  if (pausedTasks.size > 0 && Array.isArray(tasks)) {
    for (const key of pausedTasks) {
      if (!tasks.some(task => task.key === key)) {
        pausedTasks.delete(key)
        pausedPreviousStatus.delete(key)
      }
    }
  }
  if (railView && !railView.webContents.isDestroyed()) {
    railView.webContents.send('workbench:tasks', tasks)
  }
  const activeWorkspaceId = workspaceStore.get().activeId
  if (topbarView && !topbarView.webContents.isDestroyed()) {
    topbarView.webContents.send('workbench:topbar-tabs', (Array.isArray(tasks) ? tasks : [])
      .filter(task => task.kind === 'human' && (task.workspaceId || 'default') === activeWorkspaceId)
      .map(withTabGroup))
  }
  scheduleHumanTabsSave()
  scheduleRecoverySnapshot()
}

function sendTrail(item) {
  if (!railView || railView.webContents.isDestroyed()) return
  const entry = item?.entry
  if (!entry) return
  if (entry.action === 'execute'
    && typeof entry.params?.script === 'string'
    && entry.params.script.includes('/*defo-internal*/')) return
  const deliver = (capture = {}) => {
    const taskKey = item.taskKey ?? ''
    const next = {
      ...entry,
      step: trailHistory.filter(previous => previous.taskKey === taskKey).length + 1,
      ...(capture.thumbnail ? { thumbnail: capture.thumbnail } : {}),
      ...(capture.screenshot ? { screenshot: capture.screenshot } : {}),
    }
    const taskLabel = viewHost?.getTask(item.taskKey)?.label || item.taskKey || ''
    trailHistory.push({ ...next, viewId: item.viewId ?? '', taskKey, taskLabel })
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

function pushInjectionTrail(summary, scope, at = new Date().toISOString()) {
  const label = String(scope ?? '引用内容').trim().slice(0, 80) || '引用内容'
  sendTrail({
    viewId: '',
    taskKey: '',
    entry: {
      action: 'prompt-injection',
      ok: true,
      at,
      params: { scope: label, summary: String(summary ?? '').slice(0, 180) },
    },
  })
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

// 产物缩略图不在主进程解码：以前每次刷新都要把上百张 PNG 读进内存再转 base64，
// 主进程会卡两三秒。现在只给渲染进程一个本地地址，解码搬到渲染进程那条线程上。

async function listArtifacts() {
  const sources = [
    { dir: ARTIFACTS_DIR, kind: '产物' },
    { dir: TRAIL_DIR, kind: '步骤截图' },
  ]
  const items = []
  const allPaths = new Set()
  for (const source of sources) {
    let entries = []
    try { entries = await readdir(source.dir, { withFileTypes: true }) } catch { continue }
    for (const entry of entries) {
      if (!entry.isFile()) continue
      const file = join(source.dir, entry.name)
      let info
      try { info = await stat(file) } catch { continue }
      const ext = extname(entry.name).slice(1).toLowerCase()
      allPaths.add(file)
      items.push({
        name: entry.name,
        path: file,
        ext,
        kind: source.kind,
        bytes: info.size,
        mtimeMs: info.mtimeMs,
        at: info.mtime.toISOString(),
      })
    }
  }
  artifactMeta.prune(allPaths)
  const latest = items.sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 300)
  for (const item of latest) item.meta = artifactMeta.get(item.path)
  // 缩略图不在主进程解码：只给渲染进程一个本地地址，
  // 图片解码发生在渲染进程那条线程上，主进程不再卡。
  for (const item of latest) {
    if (!['png', 'jpg', 'jpeg', 'webp'].includes(item.ext)) continue
    item.previewUrl = localPreviewUrl(item.path)
  }
  return latest
}

// 本地预览协议：产物缩略图由渲染进程自己去取，主进程只做路径校验。
function registerLocalPreviewProtocol() {
  try {
    protocol.handle('defo-local', async (request) => {
      try {
        const url = new URL(request.url)
        const target = decodeURIComponent(url.searchParams.get('path') || '')
        if (!target || !isAllowedArtifactPath(target)) {
          return new Response('forbidden', { status: 403 })
        }
        // net.fetch 走网络服务进程，文件读取也不占主进程。
        return await net.fetch(pathToFileURL(target).toString())
      } catch {
        return new Response('not found', { status: 404 })
      }
    })
  } catch (error) {
    log(`local preview protocol failed: ${String(error?.message || error)}`)
  }
}

function localPreviewUrl(filePath) {
  return `defo-local://preview/?path=${encodeURIComponent(String(filePath ?? ''))}`
}

function isAllowedArtifactPath(filePath) {
  const target = resolve(String(filePath ?? ''))
  if (!target) return false
  return isPathInside(TRAIL_DIR, target) || isPathInside(AGENT_DOWNLOAD_ROOT, target)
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

function cancelHuman(id) {
  if (typeof id !== 'string' || id === '') return { ok: false, error: '无效的人工请求' }
  mkdirSync(HUMAN_DIR, { recursive: true })
  writeFileSync(join(HUMAN_DIR, `${id}.cancel`), 'cancel', 'utf8')
  pendingHumans.delete(id)
  log(`human cancelled by shell: id=${id}`)
  if (railView && !railView.webContents.isDestroyed()) {
    railView.webContents.send('workbench:human-resolved', { id, canceled: true })
  }
  return { ok: true }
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

// 左栏各分区共用一条刷新广播：主进程任何一处改动数据后推一个主题，左栏按主题重绘。
// 这样「加了 / 删了 / 清空了」之后界面不会停留在旧状态，避免静默失效。
const RAIL_REFRESH_TOPICS = new Set([
  'artifacts', 'bookmarks', 'data-flow', 'login', 'passwords', 'policy',
  'site-toolkits', 'tab-groups', 'trail', 'workflows', 'workspaces',
])
function notifyRailRefresh(topic) {
  if (!railView || railView.webContents.isDestroyed()) return
  if (!RAIL_REFRESH_TOPICS.has(topic)) return
  try { railView.webContents.send('workbench:rail-refresh', topic) } catch {}
}

// 产物与步骤截图目录有变动就通知左栏刷新，新下载的文件不用手动点「刷新产物」。
function watchRailDataDirs() {
  for (const [dir, topic] of [[ARTIFACTS_DIR, 'artifacts'], [TRAIL_DIR, 'trail']]) {
    try {
      mkdirSync(dir, { recursive: true })
      let timer
      const watcher = watch(dir, { persistent: false }, () => {
        clearTimeout(timer)
        timer = setTimeout(() => notifyRailRefresh(topic), 400)
      })
      watcher.unref?.()
    } catch {}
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

const MIN_PAGE_ZOOM = 0.8
const MAX_PAGE_ZOOM = 2
const appUiContents = new Set()

function clampPageZoom(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 1
  return Math.round(Math.min(MAX_PAGE_ZOOM, Math.max(MIN_PAGE_ZOOM, number)) * 100) / 100
}

function markAppUi(contents) {
  if (!contents || contents.isDestroyed?.()) return
  appUiContents.add(contents)
  contents.once('destroyed', () => appUiContents.delete(contents))
}

function adjustPageZoom(contents, delta) {
  try {
    const current = Number(contents.getZoomFactor?.() ?? 1)
    contents.setZoomFactor(clampPageZoom((Number.isFinite(current) ? current : 1) + delta))
  } catch {}
}

function isAppUiContent(contents) {
  return appUiContents.has(contents)
}

function railVisible() {
  return uiSettings.get().railVisible !== false
}

function visibleRailWidthForMetrics() {
  return railVisible() ? railWidth : 0
}

function toggleRailVisibility() {
  const next = !railVisible()
  uiSettings.set('railVisible', next)
  layout()
  if (railView && !railView.webContents.isDestroyed()) {
    railView.webContents.send('workbench:ui-settings', uiSettings.get())
  }
  return next
}

function handleZoomShortcut(contents, input) {
  if (input.type !== 'keyDown') return false
  if (!(input.control || input.meta) || input.alt) return false
  const key = String(input.key || '')
  const lower = key.toLowerCase()
  if (lower === 'l' && input.shift) {
    toggleRailVisibility()
    return true
  }
  if (lower === 'f' && !input.shift && !input.alt) {
    return showFindBar()
  }
  if (input.key === 'Escape' && findOpen) {
    const target = findController.target
    if (contents === target || contents === findView?.webContents) {
      hideFindBar()
      return true
    }
  }
  if (isAppUiContent(contents)) return false
  if (key === '+' || key === '=' || key === 'Add') {
    adjustPageZoom(contents, 0.1)
    return true
  }
  if (key === '-' || key === '_' || key === 'Subtract') {
    adjustPageZoom(contents, -0.1)
    return true
  }
  if (key === '0' || key === ')') {
    try { contents.setZoomFactor(1) } catch {}
    return true
  }
  return false
}

app.on('web-contents-created', (_event, contents) => {
  contents.on('before-input-event', (event, input) => {
    if (handleZoomShortcut(contents, input)) event.preventDefault()
  })
})

function isDarkTheme() {
  return nativeTheme.shouldUseDarkColors === true
}

function chromeBackground() {
  return isDarkTheme() ? '#0f172a' : '#f5f7fa'
}

function panelBackground() {
  return isDarkTheme() ? '#111827' : '#ffffff'
}

function applyThemeBackgrounds() {
  const panel = panelBackground()
  const chrome = chromeBackground()
  try { win?.setBackgroundColor?.(chrome) } catch {}
  for (const view of [railView, topbarView, rightView, confirmView, findView, pinpointView]) {
    try { view?.setBackgroundColor?.(panel) } catch {}
  }
  try { contextPanelWindow?.setBackgroundColor?.(chrome) } catch {}
  try { modelSettingsWindow?.setBackgroundColor?.(panel) } catch {}
}

function raiseSplitters() {
  if (!win || win.isDestroyed()) return
  for (const view of [splitterLeftView, splitterRightView]) {
    if (!view || view.webContents.isDestroyed()) continue
    try { win.contentView.removeChildView(view) } catch {}
    try { win.contentView.addChildView(view) } catch {}
  }
}

function waitForConfirmReady(timeoutMs = 10_000) {
  let timer
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(false), timeoutMs)
    timer.unref?.()
  })
  const ready = Promise.resolve(confirmReady).then(value => value === true, () => false)
  return Promise.race([ready, timeout]).finally(() => clearTimeout(timer))
}

function confirmTimeoutMs(item) {
  return Math.max(1000, Number(item.timeoutMs) || 120_000)
}

async function showRightConfirm({ title, message, detail = '', okText = '确定', cancelText = '取消', danger = false, timeoutMs = 120_000 }) {
  if (!win || win.isDestroyed() || !confirmView || confirmView.webContents.isDestroyed()) return false
  const ready = await waitForConfirmReady()
  if (!ready) return false
  const id = randomUUID()
  return await new Promise((resolve) => {
    confirmQueue.push({ id, title, message, detail, okText, cancelText, danger, timeoutMs, queuedAt: Date.now(), resolve })
    void showNextRightConfirm()
  })
}

async function showNextRightConfirm() {
  if (confirmPending || confirmQueue.length === 0) return
  if (!win || win.isDestroyed() || !confirmView || confirmView.webContents.isDestroyed()) {
    while (confirmQueue.length > 0) confirmQueue.shift().resolve(false)
    return
  }
  const now = Date.now()
  while (confirmQueue.length > 0) {
    const head = confirmQueue[0]
    if (now - Number(head.queuedAt ?? now) < confirmTimeoutMs(head)) break
    confirmQueue.shift().resolve(false)
  }
  if (confirmQueue.length === 0) return
  const item = confirmQueue.shift()
  const elapsed = Math.max(0, Date.now() - Number(item.queuedAt ?? Date.now()))
  const timer = setTimeout(() => finishActiveConfirm(false), Math.max(1000, confirmTimeoutMs(item) - elapsed))
  confirmPending = { id: item.id, resolve: item.resolve, timer }
  try {
    const [width, height] = win.getContentSize()
    confirmView.setBounds({ x: width - rightWidth, y: TOPBAR_HEIGHT, width: rightWidth, height: Math.max(0, height - TOPBAR_HEIGHT) })
    try { win.contentView.removeChildView(confirmView) } catch {}
    try { win.contentView.addChildView(confirmView) } catch {}
    confirmView.setVisible(true)
    confirmView.webContents.send('workbench:right-confirm-show', {
      id: item.id,
      title: item.title,
      message: item.message,
      detail: item.detail,
      okText: item.okText,
      cancelText: item.cancelText,
      danger: item.danger,
    })
    confirmView.webContents.focus()
  } catch {
    finishActiveConfirm(false)
  }
}

function finishActiveConfirm(value) {
  if (!confirmPending) return
  const pending = confirmPending
  confirmPending = null
  clearTimeout(pending.timer)
  try { confirmView?.setVisible(false) } catch {}
  try { topbarView?.webContents.focus() } catch {}
  pending.resolve(value === true)
  void showNextRightConfirm()
}

function failPendingConfirms() {
  if (confirmPending) {
    const pending = confirmPending
    confirmPending = null
    clearTimeout(pending.timer)
    pending.resolve(false)
  }
  while (confirmQueue.length > 0) confirmQueue.shift().resolve(false)
}

function qaPinpointTargetId(target) {
  const text = String(target ?? '')
  const direct = /pinpoint-(\d+)/i.exec(text)
  if (direct) return `pinpoint-${direct[1]}`
  if (/图形\s*A/i.test(text)) return 'pinpoint-7'
  if (/图形\s*B/i.test(text)) return 'pinpoint-8'
  if (/椭圆|SVG/i.test(text)) return 'pinpoint-9'
  if (/热点|图片/i.test(text)) return 'pinpoint-10'
  return ''
}

// 仅用于自动化回归：按夹具页公开的目标坐标模拟人工点选，验证回退链路。
async function qaAutoPinpoint(payload) {
  if (!viewHost) return null
  const id = qaPinpointTargetId(payload?.target)
  if (!id) return null
  const record = viewHost.activeRecord()
  if (!record || record.view.webContents.isDestroyed()) return null
  try {
    const targets = await record.view.webContents.executeJavaScript('window.__pinpointTargets?.() ?? []', true)
    const hit = Array.isArray(targets) ? targets.find(item => item?.id === id) : undefined
    if (!hit || !Number.isFinite(Number(hit.x)) || !Number.isFinite(Number(hit.y))) return null
    return { x: Number(hit.x), y: Number(hit.y) }
  } catch {
    return null
  }
}

async function requestPinpoint(payload = {}) {
  if (process.env.DEFO_AGENT_AUTO_APPROVE === '1') return null
  if (process.env.DEFO_QA_AUTO_PINPOINT === '1') {
    const auto = await qaAutoPinpoint(payload)
    if (auto) return auto
  }
  if (!win || win.isDestroyed() || win.isVisible() !== true) return null
  if (!pinpointView || pinpointView.webContents.isDestroyed()) return null
  if (pinpointPending) return null
  if (pinpointReady) {
    const ready = await pinpointReady
    if (ready !== true) return null
  }
  if (!win || win.isDestroyed()) return null
  const timeoutMs = Math.max(3_000, Math.min(60_000, Math.round(Number(payload.timeoutMs) || 30_000)))
  const id = `pinpoint-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`
  return await new Promise((resolve) => {
    const timer = setTimeout(() => finishPinpoint(id, null), timeoutMs)
    pinpointPending = { id, resolve, timer }
    try {
      layout()
      try { win.contentView.removeChildView(pinpointView) } catch {}
      try { win.contentView.addChildView(pinpointView) } catch {}
      pinpointView.setVisible(true)
      pinpointView.webContents.send('workbench:pinpoint-show', {
        id,
        title: payload.title || '需要你指一下目标',
        message: payload.message || 'Agent 找不到目标元素。请在截图中点击它，然后确认指认。',
        reason: payload.reason || '',
        image: payload.image || '',
        viewportWidth: Number(payload.viewportWidth) || 0,
        viewportHeight: Number(payload.viewportHeight) || 0,
        screenshotPath: payload.screenshotPath || '',
        tool: payload.tool || '',
        site: payload.site || '',
      })
      pinpointView.webContents.focus()
    } catch {
      finishPinpoint(id, null)
    }
  })
}

function finishPinpoint(id, point) {
  if (!pinpointPending || pinpointPending.id !== id) return
  const pending = pinpointPending
  pinpointPending = null
  clearTimeout(pending.timer)
  try { pinpointView?.setVisible(false) } catch {}
  try { activePageContents()?.focus() } catch {}
  pending.resolve(point)
}

async function showRightAlert(title, message) {
  await showRightConfirm({ title, message, okText: '知道了', cancelText: '', danger: false })
}

function layout() {
  if (!win || win.isDestroyed()) return
  const [width, height] = win.getContentSize()
  clampWidths(width)
  const topbarHeight = TOPBAR_HEIGHT
  const railTop = RAIL_TOP
  const bodyHeight = Math.max(0, height - topbarHeight)
  const railHeight = Math.max(0, height - railTop)
  const aiPanelVisible = uiSettings.get().aiPanel !== false
  const visibleRightWidth = aiPanelVisible ? rightWidth : 0
  const visibleRailWidth = railVisible() ? railWidth : 0
  topbarView.setBounds({ x: 0, y: 0, width, height: topbarHeight })
  railView.setBounds({ x: 0, y: railTop, width: visibleRailWidth, height: railHeight })
  try { railView.setVisible(visibleRailWidth > 0) } catch {}
  rightView.setBounds({ x: width - visibleRightWidth, y: topbarHeight, width: visibleRightWidth, height: bodyHeight })
  try { rightView.setVisible(aiPanelVisible) } catch {}
  if (confirmView && !confirmView.webContents.isDestroyed()) {
    confirmView.setBounds({ x: width - rightWidth, y: topbarHeight, width: rightWidth, height: bodyHeight })
  }
  if (pinpointView && !pinpointView.webContents.isDestroyed()) {
    pinpointView.setBounds({ x: width - rightWidth, y: topbarHeight, width: rightWidth, height: bodyHeight })
  }
  if (splitterLeftView && !splitterLeftView.webContents.isDestroyed()) {
    splitterLeftView.setBounds({ x: visibleRailWidth - SPLITTER_WIDTH / 2, y: topbarHeight, width: SPLITTER_WIDTH, height: bodyHeight })
    try { splitterLeftView.setVisible(visibleRailWidth > 0) } catch {}
  }
  if (splitterRightView && !splitterRightView.webContents.isDestroyed()) {
    splitterRightView.setBounds({ x: width - visibleRightWidth - SPLITTER_WIDTH / 2, y: topbarHeight, width: SPLITTER_WIDTH, height: bodyHeight })
    try { splitterRightView.setVisible(aiPanelVisible) } catch {}
  }
  const centerWidth = Math.max(0, width - visibleRailWidth - visibleRightWidth)
  if (findView && !findView.webContents.isDestroyed()) {
    findView.setBounds({ x: visibleRailWidth, y: topbarHeight, width: centerWidth, height: FIND_BAR_HEIGHT })
  }
  browserBounds = {
    x: visibleRailWidth,
    y: topbarHeight,
    width: centerWidth,
    height: bodyHeight,
  }
  if (topbarView && !topbarView.webContents.isDestroyed()) {
    topbarView.webContents.send('workbench:topbar-metrics', {
      railWidth: visibleRailWidth,
      centerWidth,
      aiPanelVisible,
      verticalTabs: uiSettings.get().verticalTabs === true,
    })
  }
  viewHost?.layout()
}

function activePageContents() {
  return viewHost?.activeRecord()?.view?.webContents ?? null
}

function raiseFindBar() {
  if (!win || win.isDestroyed() || !findView || findView.webContents.isDestroyed() || !findOpen) return
  try { win.contentView.removeChildView(findView) } catch {}
  try { win.contentView.addChildView(findView) } catch {}
}

function showFindBar() {
  if (!win || win.isDestroyed() || !findView || findView.webContents.isDestroyed()) return false
  const record = viewHost?.activeRecord()
  const contents = record?.view?.webContents
  if (!contents || contents.isDestroyed()) return false
  if (!findOpen || findController.target !== contents) {
    findController.openTarget(contents, { label: record.label || record.url || '当前页面' })
  }
  findOpen = true
  raiseFindBar()
  layout()
  findView.setVisible(true)
  findView.webContents.focus()
  findView.webContents.send('workbench:find-focus', { query: findController.query })
  return true
}

function hideFindBar({ restoreFocus = true } = {}) {
  if (!findOpen) return
  findController.close({ restoreFocus })
  findOpen = false
  try { findView?.setVisible(false) } catch {}
}

function statusPage(message, detail = '') {
  const dark = isDarkTheme()
  const bg = dark ? '#0f172a' : '#ffffff'
  const text = dark ? '#e5e7eb' : '#1f2937'
  const muted = dark ? '#a3adbd' : '#4b5563'
  const faint = dark ? '#8b98ab' : '#9aa3af'
  const html = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:${bg};color:${text};font:13px/1.7 -apple-system,BlinkMacSystemFont,'Segoe UI','Microsoft YaHei',sans-serif;display:grid;place-items:center;height:100vh">
  <div style="max-width:520px;padding:24px;text-align:center">
    <div style="font-size:13.5px;font-weight:600;color:${muted}">${escapeHtml(cleanUIText(message))}</div>
    ${detail ? `<div style="margin-top:8px;color:${faint};font-size:12px;white-space:pre-wrap">${escapeHtml(cleanUIText(detail))}</div>` : ''}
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
  const text = `[${new Date().toISOString()}] ${redactSensitive(line)}\n`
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

function dshPatchApplied() {
  try {
    const file = join(ROOT, 'node_modules', 'dsh-browser-plus', 'lib', 'browser-electron', 'provider.js')
    return readFileSync(file, 'utf8').includes('// DEFO_OOPIF_PATCH')
  } catch {
    return false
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
    patchApplied: dshPatchApplied(),
    audit: agentAudit.slice(-30),
  }
}

async function startAgentAccess() {
  if (agentServer) return { ok: true, ...agentAccessState() }
  if (!dshPatchApplied()) {
    log('WARNING: dsh-browser-plus OOPIF patch is not applied; cross-origin iframe support may be degraded')
  }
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
    beforeCall: async ({ key }) => {
      if (pausedTasks.has(String(key))) throw new Error('任务已被用户暂停，请在左侧任务列表点击“继续”后再操作')
    },
    selectorCacheDir: SELECTOR_CACHE_DIR,
    checkpointDir: CHECKPOINT_DIR,
    toolkitStore: siteLearningStore,
    onToolkitChange: () => notifyRailRefresh('site-toolkits'),
    onPinpoint: (payload) => requestPinpoint(payload),
    onModelPinpoint: (payload) => requestModelPinpoint(payload),
    onAudit: (entry) => {
      agentAudit.push(entry)
      if (agentAudit.length > 30) agentAudit.splice(0, agentAudit.length - 30)
      if (railView && !railView.webContents.isDestroyed()) {
        railView.webContents.send('workbench:agent-audit', entry)
      }
      if (entry.pinpoint) {
        sendTrail({
          viewId: '',
          taskKey: '',
          entry: {
            action: 'pinpoint',
            ok: true,
            at: entry.at,
            params: {
              scope: entry.space || '默认空间',
              tool: entry.tool || '',
              site: entry.pinpoint.site || entry.site || '',
              selector: entry.pinpoint.selector || '',
              label: entry.pinpoint.label || '',
              screenshot: entry.pinpoint.screenshotPath || '',
            },
          },
        })
      }
      if (Number(entry.injectionCount) > 0) {
        const categories = Array.isArray(entry.injectionCategories) ? entry.injectionCategories.filter(Boolean) : []
        const summary = `检测到 ${entry.injectionCount} 处可疑指令片段${categories.length ? `（${categories.join('、')}）` : ''}`
        if (topbarView && !topbarView.webContents.isDestroyed()) {
          topbarView.webContents.send('workbench:topbar-toast', { text: summary })
        }
        pushInjectionTrail(summary, `Agent · ${entry.space || '页面内容'}`, entry.at)
      }
    },
  })
  return { ok: true, ...agentAccessState() }
}

async function stopAgentAccess() {
  if (!agentServer) return { ok: true, ...agentAccessState() }
  failPendingAgentApprovals()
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
  [class~="wSkVaW_header"] { min-height: 0 !important; height: 0 !important; padding: 0 !important; margin: 0 !important; border: 0 !important; overflow: hidden !important; }
  [class*="pI_x6G_frame"] { grid-template-columns: 0 minmax(0, 1fr) 0 !important; }
  [data-sidebar-mask], [class*="pI_x6G_drawerMask"] { display: none !important; }
  [class*="EvIC1a_toBottomSlot"] {
    justify-content: center !important;
    padding-right: 0 !important;
  }
  [class*="fV0t5q_actionIcon"] {
    display: inline-block !important;
    flex: none;
    width: 14px !important;
    height: 14px !important;
    font-size: 0 !important;
    line-height: 0 !important;
    background-color: currentColor;
    -webkit-mask-repeat: no-repeat;
    -webkit-mask-position: center;
    -webkit-mask-size: 14px 14px;
    mask-repeat: no-repeat;
    mask-position: center;
    mask-size: 14px 14px;
  }
  [class*="fV0t5q_action"][aria-pressed="false"] > [class*="fV0t5q_actionIcon"] {
    -webkit-mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='white' stroke-width='1.7' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4 7.5 8 3.5l4 4'/%3E%3Cpath d='M4 12.5l4-4 4 4'/%3E%3C/svg%3E");
    mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='white' stroke-width='1.7' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4 7.5 8 3.5l4 4'/%3E%3Cpath d='M4 12.5l4-4 4 4'/%3E%3C/svg%3E");
  }
  [class*="fV0t5q_action"][aria-pressed="true"] > [class*="fV0t5q_actionIcon"] {
    -webkit-mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='white' stroke-width='1.7' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4 3.5l4 4 4-4'/%3E%3Cpath d='M4 8.5l4 4 4-4'/%3E%3C/svg%3E");
    mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='white' stroke-width='1.7' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4 3.5l4 4 4-4'/%3E%3Cpath d='M4 8.5l4 4 4-4'/%3E%3C/svg%3E");
  }
  [class*="fV0t5q_toggleIcon"] {
    width: 14px !important;
    height: 14px !important;
    stroke: none !important;
    background-color: currentColor;
    -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='white' stroke-width='1.7' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4 7.5 8 3.5l4 4'/%3E%3Cpath d='M4 12.5l4-4 4 4'/%3E%3C/svg%3E") center / 14px 14px no-repeat;
    mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='white' stroke-width='1.7' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4 7.5 8 3.5l4 4'/%3E%3Cpath d='M4 12.5l4-4 4 4'/%3E%3C/svg%3E") center / 14px 14px no-repeat;
  }
  [class*="fV0t5q_toggleIcon"] > * { display: none !important; }
`

let dshViewState = { ready: false, mode: 'chat', available: false }

function publishDshViewState(next) {
  const state = {
    ready: next?.ready === true,
    mode: next?.mode === 'trajectory' ? 'trajectory' : 'chat',
    available: next?.available === true,
  }
  if (state.ready === dshViewState.ready && state.mode === dshViewState.mode && state.available === dshViewState.available) return
  dshViewState = state
  if (topbarView && !topbarView.webContents.isDestroyed()) {
    topbarView.webContents.send('workbench:dsh-view-state', state)
  }
}

async function readDshViewState() {
  if (!rightView || rightView.webContents.isDestroyed()) return null
  if (!/^http:\/\/127\.0\.0\.1:\d+\//.test(rightView.webContents.getURL())) return null
  try {
    return await rightView.webContents.executeJavaScript(`(() => {
      const tabs = [...document.querySelectorAll('[class~="wSkVaW_tab"]')];
      const active = document.querySelector('[class*="wSkVaW_tabActive"]');
      const activeLabel = (active?.innerText || '').trim();
      const toolbar = Boolean(document.querySelector('[aria-label="轨迹工具栏"]'));
      const trajectory = toolbar || activeLabel === '轨迹';
      const hasTrajectoryTab = tabs.some(tab => (tab.innerText || '').trim() === '轨迹');
      return { ready: true, mode: trajectory ? 'trajectory' : 'chat', available: trajectory || hasTrajectoryTab };
    })()`, true)
  } catch {
    return null
  }
}

async function refreshDshViewState() {
  const state = await readDshViewState()
  if (state) publishDshViewState(state)
}

async function toggleDshView() {
  if (!rightView || rightView.webContents.isDestroyed()) return { ok: false, error: '对话面板不可用' }
  try {
    const result = await rightView.webContents.executeJavaScript(`(async () => {
      const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
      const label = el => (el?.innerText || '').trim();
      const active = document.querySelector('[class*="wSkVaW_tabActive"]');
      const trajectory = Boolean(document.querySelector('[aria-label="轨迹工具栏"]')) || label(active) === '轨迹';
      const target = trajectory ? 'chat' : 'trajectory';
      const labelText = target === 'trajectory' ? '轨迹' : '对话';
      const direct = [...document.querySelectorAll('[class~="wSkVaW_tab"]')].find(tab => label(tab) === labelText);
      if (!direct) return { ok: false, error: target === 'trajectory' ? '当前会话还没有轨迹视图' : '没有找到对话视图' };
      direct.click();
      await wait(250);
      return { ok: true };
    })()`, true)
    await refreshDshViewState()
    return result?.ok ? { ok: true, state: dshViewState } : { ok: false, error: result?.error || '切换视图失败' }
  } catch (error) {
    return { ok: false, error: String(error?.message || error) }
  }
}

async function applyDshUiCss() {
  if (!rightView || rightView.webContents.isDestroyed()) return
  try { await rightView.webContents.insertCSS(DSH_UI_CSS) } catch {}
  setTimeout(() => { void refreshDshViewState() }, 300)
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

function ensureSessionOrder(sessions) {
  const ids = sessions.map(session => String(session.id ?? '')).filter(Boolean)
  const known = new Set(ids)
  let changed = false
  if (sessionTabOrder.length === 0) {
    const extras = [...extraSessionTabs.keys()].filter(id => known.has(id))
    const extraSet = new Set(extras)
    sessionTabOrder = [...extras, ...ids.filter(id => !extraSet.has(id))]
    changed = true
  } else {
    const filtered = sessionTabOrder.filter(id => known.has(id))
    if (filtered.length !== sessionTabOrder.length) {
      sessionTabOrder = filtered
      changed = true
    }
    for (const id of ids) {
      if (!sessionTabOrder.includes(id)) {
        sessionTabOrder.push(id)
        changed = true
      }
    }
  }
  if (changed) saveExtraSessionTabs()
  const rank = new Map(sessionTabOrder.map((id, index) => [id, index]))
  return sessions.slice().sort((a, b) => (rank.get(String(a.id ?? '')) ?? Number.MAX_SAFE_INTEGER) - (rank.get(String(b.id ?? '')) ?? Number.MAX_SAFE_INTEGER))
}

function insertSessionTabAfter(id, afterId) {
  const value = String(id ?? '')
  if (!value) return
  sessionTabOrder = sessionTabOrder.filter(item => item !== value)
  const index = afterId ? sessionTabOrder.indexOf(String(afterId)) : -1
  if (index >= 0) sessionTabOrder.splice(index + 1, 0, value)
  else sessionTabOrder.push(value)
  saveExtraSessionTabs()
}

function deliverAutoCitationReport(report) {
  const payload = { ...report, at: new Date().toISOString() }
  if (topbarView && !topbarView.webContents.isDestroyed()) {
    topbarView.webContents.send('workbench:topbar-toast', { text: `出处检查：${report.headline}` })
  }
  if (railView && !railView.webContents.isDestroyed()) {
    railView.webContents.send('workbench:citation-report', payload)
  }
  log(`auto citation check: level=${report.level} cited=${report.summary?.cited}/${report.summary?.total} uncited=${report.audit?.uncitedCount ?? 0} unknown=${report.audit?.unknownLinks?.length ?? 0}`)
}

async function checkAutoCitations() {
  const pending = pendingAutoCitation
  if (!pending) return
  if (Date.now() - pending.insertedAt > 10 * 60 * 1000) {
    pendingAutoCitation = null
    return
  }
  if (!currentSession.id) return
  if (pending.sessionId && pending.sessionId !== currentSession.id) {
    pendingAutoCitation = null
    return
  }
  if (!pending.sessionId) pending.sessionId = currentSession.id
  const file = findSessionFile(join(DSH_HOME, 'sessions'), currentSession.id)
  if (!file) return
  let events
  try { events = readSessionEvents(file) } catch { return }
  const answer = extractLastAssistantText(events)
  if (!answer || answer === pending.baseline) return
  let lastStart = -1
  let lastEnd = -1
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const type = events[index]?.type
    if (lastStart < 0 && type === 'turn/start') lastStart = index
    if (lastEnd < 0 && type === 'turn/end') lastEnd = index
    if (lastStart >= 0 && lastEnd >= 0) break
  }
  if (lastEnd < 0 || lastStart > lastEnd) return
  pendingAutoCitation = null
  const report = buildAutoCitationReport(answer, pending.sources)
  if (report) deliverAutoCitationReport(report)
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
  void applyStoredSessionModel(currentSession.id)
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
  dshSessionsSnapshot = { ...data, sessions: ensureSessionOrder(mergedSessions) }
  if (railView && !railView.webContents.isDestroyed()) {
    railView.webContents.send('workbench:dsh-sessions', dshSessionsSnapshot)
  }
  if (topbarView && !topbarView.webContents.isDestroyed()) {
    topbarView.webContents.send('workbench:dsh-sessions', dshSessionsSnapshot)
  }
  void refreshDshViewState()
  void checkAutoCitations()
}

async function archiveDshSession(id) {
  if (typeof id !== 'string' || !/^session-[A-Za-z0-9-]+$/.test(id)) return { ok: false, error: '无效的会话 ID' }
  try {
    const value = await dshRpc('workspace/archiveSession', { request: { sessionId: id } })
    extraSessionTabs.delete(id)
    sessionTabOrder = sessionTabOrder.filter(item => item !== id)
    saveExtraSessionTabs()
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
      insertSessionTabAfter(newId, beforeId)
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
    if (created) {
      insertSessionTabAfter(currentSession.id, beforeId)
      await refreshDshSessions()
    }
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

async function resolveVisionTarget() {
  const saved = currentSession.id ? sessionModels.get(currentSession.id) : undefined
  let selection = saved
  if (!selection) {
    const state = await sessionModelState()
    if (!state?.ok || !state.current) return null
    selection = state.current
  }
  if (!selection?.provider || !selection?.model) return null
  const settings = await modelSettingsState()
  const provider = settings.providers.find(item => item.route === selection.provider)
  if (!provider || !provider.api || !provider.baseURL) return null
  const apiKey = readCredentialRef({
    file: join(DSH_HOME, '.credentials.yaml'),
    ref: provider.keyRef,
    env: process.env,
  })
  return {
    protocol: provider.api,
    baseURL: provider.baseURL,
    model: selection.model,
    apiKey,
    route: provider.route,
  }
}

// 模型指认只给坐标建议；不点击、不提升权限。失败或没配置时静默回退到人工指认。
async function requestModelPinpoint(payload = {}) {
  if (uiSettings.get().modelPinpoint !== true) return null
  if (typeof payload.image !== 'string' || !payload.image) return null
  try {
    const target = await resolveVisionTarget()
    if (!target) {
      log('model pinpoint skipped: no configured multimodal session model')
      return null
    }
    const result = await suggestPoint({
      protocol: target.protocol,
      baseURL: target.baseURL,
      model: target.model,
      apiKey: target.apiKey,
      image: payload.image,
      tool: payload.tool,
      locator: payload.locator,
      reason: payload.reason,
      target: payload.target,
      viewport: { width: payload.viewportWidth, height: payload.viewportHeight },
      timeoutMs: 12_000,
      minConfidence: 0.35,
    })
    if (!result.ok) {
      log(`model pinpoint rejected: ${result.error}`)
      return null
    }
    log(`model pinpoint suggested: model=${target.model} site=${String(payload.site ?? '').slice(0, 120)} confidence=${result.point.confidence}`)
    return { point: result.point, confidence: result.point.confidence, model: `${target.route}/${target.model}` }
  } catch (error) {
    log(`model pinpoint failed: ${String(error?.message || error)}`)
    return null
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

let appliedModelSessionId = ''
let applyingSessionModel = ''

async function sessionModelState() {
  const sessionId = currentSession.id
  let raw
  try {
    raw = await dshRpc('session/modelCatalog', {})
  } catch (error) {
    return { ok: false, error: String(error?.message || error), sessionId, current: null, catalog: { groups: [], failures: [], empty: true } }
  }
  const catalog = normalizeModelCatalog(raw)
  modelCatalogCache = { at: Date.now(), catalog }
  const saved = sessionId ? sessionModels.get(sessionId) : undefined
  const resolved = resolveModelSelection(catalog, saved)
  return {
    ok: true,
    sessionId,
    sessionTitle: currentSession.title,
    catalog,
    saved: saved ?? null,
    current: resolved.selection ?? null,
    source: resolved.source,
    message: describeModelCatalog(catalog),
  }
}

// 模型目录缓存：数据去向面板要显示"用的哪个模型、发到哪儿"，不能每次都去问 DSH。
let modelCatalogCache = { at: 0, catalog: { groups: [], failures: [], empty: true } }

async function currentModelCatalog({ maxAgeMs = 30_000 } = {}) {
  const now = Date.now()
  if (now - modelCatalogCache.at < maxAgeMs) return modelCatalogCache.catalog
  try {
    const raw = await dshRpc('session/modelCatalog', {})
    const catalog = normalizeModelCatalog(raw)
    modelCatalogCache = { at: now, catalog }
  } catch {}
  return modelCatalogCache.catalog
}

// 本地模型探测要发回环请求（最长 2.5s 超时），缓存 20 秒，
// 免得用户每次点开面板都干等一遍。
let localDiscoveryCache = { at: 0, discovery: { targets: [], anyAvailable: false } }

async function currentLocalDiscovery({ maxAgeMs = 20_000, force = false } = {}) {
  const now = Date.now()
  if (!force && now - localDiscoveryCache.at < maxAgeMs) return localDiscoveryCache.discovery
  try {
    const discovery = await discoverLocalModels()
    localDiscoveryCache = { at: now, discovery }
  } catch {}
  return localDiscoveryCache.discovery
}

// 数据去向：每次对话结束后记一条"模型 + 来源 + 本地/远端 + token 估算"。
// 只记标题和网址，不记提示词原文，也不记网页正文。
const dataFlowSeen = new Map()

async function pollDataFlowTurn() {
  const sessionId = currentSession.id
  if (!sessionId) return
  let file = ''
  try { file = findSessionFile(join(DSH_HOME, 'sessions'), sessionId) } catch {}
  if (!file) return
  let signature = ''
  try {
    const stat = statSync(file)
    signature = `${stat.mtimeMs}:${stat.size}`
  } catch {
    return
  }
  const previous = dataFlowSeen.get(sessionId)
  if (previous?.signature === signature) return
  let events = []
  try { events = readSessionEvents(file) } catch { return }
  const answer = extractLastAssistantText(events)
  if (!answer) {
    dataFlowSeen.set(sessionId, { signature })
    return
  }
  const answerKey = createHash('sha1').update(answer).digest('hex')
  if (previous?.answerKey === answerKey) {
    dataFlowSeen.set(sessionId, { signature, answerKey })
    return
  }
  dataFlowSeen.set(sessionId, { signature, answerKey })

  const question = extractLastUserText(events)
  const catalog = await currentModelCatalog()
  const resolved = resolveModelSelection(catalog, sessionModels.get(sessionId))
  const providerId = resolved.selection?.provider ?? ''
  const modelId = resolved.selection?.model ?? ''
  const group = catalog.groups.find(item => item.id === providerId)
  const baseURL = group?.baseURL ?? ''
  const entry = dataFlowLog.record({
    model: modelId || '未知模型',
    provider: providerId,
    baseURL,
    local: group?.local === true || isLocalProvider(baseURL) || isLocalProvider(providerId),
    sources: parseSourceBlocks(question),
    promptTokens: estimateTokens(question),
    answerTokens: estimateTokens(answer),
    sessionId,
  })
  if (railView && !railView.webContents.isDestroyed()) {
    railView.webContents.send('workbench:data-flow', entry)
  }
}

async function selectSessionModel(input) {
  const provider = String(input?.provider ?? '').trim()
  const model = String(input?.model ?? '').trim()
  if (!currentSession.id) return { ok: false, error: '当前还没有可切换模型的会话' }
  if (!provider || !model) return { ok: false, error: '请选择有效的模型' }
  const state = await sessionModelState()
  if (!state.ok) return state
  if (state.catalog.empty) return { ok: false, error: '暂无可用模型，请先在设置中配置提供商' }
  if (!hasModel(state.catalog, { provider, model })) {
    return { ok: false, error: '该模型当前不可用，请刷新模型列表后重试' }
  }
  try {
    await dshRpc('session/selectModel', { request: { sessionId: currentSession.id, provider, model } })
  } catch (error) {
    return { ok: false, error: String(error?.message || error) }
  }
  sessionModels.set(currentSession.id, { provider, model })
  appliedModelSessionId = currentSession.id
  log(`session model selected: session=${currentSession.id} provider=${provider}`)
  return sessionModelState()
}

async function applyStoredSessionModel(sessionId) {
  if (!sessionId || appliedModelSessionId === sessionId || applyingSessionModel === sessionId) return
  applyingSessionModel = sessionId
  try {
    const saved = sessionModels.get(sessionId)
    if (!saved) {
      appliedModelSessionId = sessionId
      return
    }
    let raw
    try {
      raw = await dshRpc('session/modelCatalog', {})
    } catch {
      return
    }
    const catalog = normalizeModelCatalog(raw)
    if (!hasModel(catalog, saved)) {
      sessionModels.remove(sessionId)
      appliedModelSessionId = sessionId
      log(`session model removed: ${sessionId}`)
      return
    }
    try {
      await dshRpc('session/selectModel', { request: { sessionId, provider: saved.provider, model: saved.model } })
      log(`session model restored: ${sessionId}`)
    } catch (error) {
      log(`session model restore failed: ${String(error?.message || error)}`)
    }
    appliedModelSessionId = sessionId
  } finally {
    applyingSessionModel = ''
  }
}

let updateDownloading = false
let pendingUpdateTicket = null

function sendUpdateProgress(phase, received, total) {
  if (!railView || railView.webContents.isDestroyed()) return
  const percent = total > 0 ? Math.min(100, Math.round(received * 100 / total)) : undefined
  railView.webContents.send('workbench:update-progress', { phase, received, total, percent })
}

const UPDATE_REDIRECT_LIMIT = 4

function devUpdateLoopbackAllowed() {
  return !app.isPackaged
}

async function fetchAllowedUpdate(rawUrl, options = {}) {
  const initial = validateUpdateUrl(rawUrl, { allowDevLoopback: devUpdateLoopbackAllowed() })
  if (!initial.ok) throw new Error(initial.error)
  let current = initial.url
  for (let redirects = 0; redirects <= UPDATE_REDIRECT_LIMIT; redirects += 1) {
    const response = await fetch(current, { ...options, redirect: 'manual' })
    if (!isRedirectStatus(response.status)) return { response, url: current }
    if (redirects === UPDATE_REDIRECT_LIMIT) throw new Error('更新地址重定向次数过多')
    const location = response.headers.get('location')
    if (!location) throw new Error('更新地址重定向无效')
    let nextUrl
    try {
      nextUrl = new URL(location, current).toString()
    } catch {
      throw new Error('更新地址重定向无效')
    }
    const next = validateUpdateUrl(nextUrl, { allowDevLoopback: devUpdateLoopbackAllowed() })
    if (!next.ok) throw new Error(next.error)
    try { await response.body?.cancel() } catch {}
    current = next.url
  }
  throw new Error('更新地址重定向次数过多')
}

async function downloadAndInstallUpdate(input) {
  if (process.platform !== 'win32') return { ok: false, error: '当前平台暂不支持自动更新' }
  if (updateDownloading) return { ok: false, error: '更新正在下载中' }
  const urlCheck = validateUpdateUrl(input?.url, { allowDevLoopback: devUpdateLoopbackAllowed() })
  if (!urlCheck.ok) return { ok: false, error: urlCheck.error }
  const version = validateUpdateVersion(input?.version)
  if (!version) return { ok: false, error: '更新版本号无效' }
  const expected = normalizeSha256(input?.sha256)
  if (!expected) return { ok: false, error: '更新校验值缺失或格式错误' }
  if (compareVersions(version, APP_VERSION) <= 0) {
    return { ok: false, error: '更新版本必须高于当前版本' }
  }
  if (!consumeUpdateTicket(pendingUpdateTicket, input, { ttl: UPDATE_TICKET_TTL_MS }).ok) {
    pendingUpdateTicket = null
    return { ok: false, error: '更新请求已过期，请重新检查更新' }
  }
  pendingUpdateTicket = null
  const target = join(app.getPath('temp'), `Defo-Setup-${version}.exe`)
  try { unlinkSync(target) } catch {}
  updateDownloading = true
  try {
    const { response, url: downloadUrl } = await fetchAllowedUpdate(urlCheck.url, {
      signal: AbortSignal.timeout(10 * 60 * 1000),
    })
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
    if (hash.digest('hex') !== expected) {
      try { unlinkSync(target) } catch {}
      throw new Error('安装包校验失败')
    }
    const accepted = await showRightConfirm({
      title: '安装更新',
      message: `下载完成，安装 Defo ${version}？`,
      detail: `来源：${new URL(downloadUrl).hostname}\n校验：${expected}`,
      okText: '安装并重启',
      cancelText: '稍后',
      danger: false,
    })
    if (!accepted) {
      try { unlinkSync(target) } catch {}
      sendUpdateProgress('error', 0, 0)
      return { ok: false, canceled: true, error: '已取消安装' }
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
  pendingUpdateTicket = null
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
  const manifestUrlCheck = validateUpdateUrl(manifestUrl, { allowDevLoopback: devUpdateLoopbackAllowed() })
  if (!manifestUrlCheck.ok) return { ok: false, error: manifestUrlCheck.error }
  try {
    const { response } = await fetchAllowedUpdate(manifestUrlCheck.url, {
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    })
    if (!response.ok) throw new Error(`更新检查失败（HTTP ${response.status}）`)
    const raw = await response.json()
    const manifest = validateUpdateManifest(raw, { allowDevLoopback: devUpdateLoopbackAllowed() })
    if (!manifest.ok) return { ok: false, error: manifest.error }
    const hasUpdate = compareVersions(manifest.version, APP_VERSION) > 0
    let nonce = ''
    if (hasUpdate) {
      nonce = randomBytes(16).toString('hex')
      pendingUpdateTicket = createUpdateTicket(manifest, { nonce })
    }
    return {
      ok: true,
      current: APP_VERSION,
      latest: manifest.version,
      hasUpdate,
      notes: manifest.notes,
      url: manifest.url,
      sha256: manifest.sha256,
      ...(nonce ? { nonce } : {}),
    }
  } catch (error) {
    pendingUpdateTicket = null
    const message = String(error?.message || '')
    const safe = /更新地址|更新清单|HTTPS|白名单|版本号|sha256/.test(message)
      ? message
      : '检查更新失败，请稍后再试'
    return { ok: false, error: safe }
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
    backgroundColor: panelBackground(),
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: MODEL_SETTINGS_PRELOAD,
    },
  })
  modelSettingsWindow = settingsWindow
  markAppUi(settingsWindow.webContents)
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
    backgroundColor: chromeBackground(),
  })
  try { win.setIcon(APP_ICON) } catch {}
  win.setBounds({
    x: Math.max(0, Math.round((workArea.width - width) / 2)),
    y: Math.max(0, Math.round((workArea.height - height) / 2)),
    width,
    height,
  })
  log(`display workArea=${JSON.stringify(workArea)} scale=${scale} window=${JSON.stringify(win.getBounds())}`)

  downloadManager = new DownloadManager({
    onChange: (items) => {
      if (railView && !railView.webContents.isDestroyed()) {
        railView.webContents.send('workbench:downloads', items)
      }
    },
    resolveContext: (contents) => {
      for (const record of viewHost?.views?.values?.() ?? []) {
        if (record.view?.webContents === contents) {
          return { id: record.id, label: record.label || record.url, kind: record.kind, url: record.url }
        }
      }
      return {}
    },
    savePathFor: (record) => {
      // Agent 下载由 download-waiter 写自己的保存路径；这里只接管人类页面的普通下载，
      // 避免弹出系统“另存为”窗口，同时让每一次下载都能在左栏看到进度。
      if (record.tabKind !== 'human') return ''
      return uniqueDownloadPath(PAGE_DOWNLOAD_DIR, record.filename)
    },
    openPath: async filePath => shell.openPath(filePath),
    showItemInFolder: filePath => shell.showItemInFolder(filePath),
  })
  downloadManager.watch(session.defaultSession)
  if (QA_DOWNLOAD_DIR) {
    try { session.defaultSession.setDownloadPath(QA_DOWNLOAD_DIR) } catch {}
  }
  app.on('session-created', (created) => {
    downloadManager?.watch(created)
    if (QA_DOWNLOAD_DIR) {
      try { created.setDownloadPath(QA_DOWNLOAD_DIR) } catch {}
    }
  })

  railView = new WebContentsView({
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: RAIL_PRELOAD,
    },
  })
  railView.setBackgroundColor(panelBackground())
  markAppUi(railView.webContents)
  win.contentView.addChildView(railView)

  topbarView = new WebContentsView({
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: TOPBAR_PRELOAD,
    },
  })
  topbarView.setBackgroundColor(panelBackground())
  markAppUi(topbarView.webContents)
  win.contentView.addChildView(topbarView)

  findView = new WebContentsView({
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: FIND_BAR_PRELOAD,
    },
  })
  findView.setBackgroundColor(panelBackground())
  markAppUi(findView.webContents)
  win.contentView.addChildView(findView)
  findView.setVisible(false)

  rightView = new WebContentsView({
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      partition: 'persist:workbench-ui',
      minimumFontSize: 13,
      backgroundThrottling: false,
      preload: DSH_VIEW_PRELOAD,
    },
  })
  rightView.setBackgroundColor(panelBackground())
  markAppUi(rightView.webContents)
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
  confirmView.setBackgroundColor(chromeBackground())
  markAppUi(confirmView.webContents)
  win.contentView.addChildView(confirmView)
  confirmView.setVisible(false)
  confirmView.webContents.once('destroyed', () => failPendingConfirms())
  confirmReady = confirmView.webContents.loadFile(CONFIRM_HTML).then(() => true).catch((error) => {
    log(`confirm view load failed: ${String(error)}`)
    return false
  })
  pinpointView = new WebContentsView({
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: PINPOINT_PRELOAD,
    },
  })
  pinpointView.setBackgroundColor(panelBackground())
  markAppUi(pinpointView.webContents)
  win.contentView.addChildView(pinpointView)
  pinpointView.setVisible(false)
  pinpointView.webContents.once('destroyed', () => {
    if (pinpointPending) finishPinpoint(pinpointPending.id, null)
  })
  pinpointReady = pinpointView.webContents.loadFile(PINPOINT_HTML).then(() => true).catch((error) => {
    log(`pinpoint view load failed: ${String(error)}`)
    return false
  })
  ipcMain.on('workbench:right-confirm-reply', (event, id, accepted) => {
    if (!confirmView || event.sender !== confirmView.webContents) return
    if (!confirmPending || confirmPending.id !== id) return
    finishActiveConfirm(accepted === true)
  })
  ipcMain.on('workbench:pinpoint-reply', (event, id, response) => {
    if (!pinpointView || event.sender !== pinpointView.webContents) return
    if (!pinpointPending || pinpointPending.id !== id) return
    const x = Number(response?.point?.x)
    const y = Number(response?.point?.y)
    if (response?.accepted === true && Number.isFinite(x) && Number.isFinite(y)) {
      finishPinpoint(id, { x, y })
    } else {
      finishPinpoint(id, null)
    }
  })

  viewHost = new WorkbenchViewHost({
    window: win,
    getCenterBounds: () => browserBounds,
    onTasks: (tasks) => { sendTasks(tasks); sendWorkspaceState() },
    onTrail: sendTrail,
    trailDir: TRAIL_DIR,
    onPageVisited: recordHistoryVisit,
    onViewAdded: () => {
      raiseSplitters()
      raiseFindBar()
    },
    onAddress: (state) => {
      if (findOpen && findController.target && findController.target !== activePageContents()) {
        hideFindBar({ restoreFocus: false })
      }
      if (topbarView && !topbarView.webContents.isDestroyed()) {
        topbarView.webContents.send('workbench:address-state', state)
      }
    },
  })

  applyUiSettings()
  if (uiSettings.get().deepIndex !== true) historyIndex.scrubText()
  layout()
  dshSessionsTimer = setInterval(() => { void refreshDshSessions() }, 3000)
  dataFlowTimer = setInterval(() => { void pollDataFlowTurn() }, 4000)
  startWorkflowScheduler()
  win.on('resize', layout)
  win.on('maximize', () => { layout(); sendWindowState() })
  win.on('unmaximize', () => { layout(); sendWindowState() })
  win.on('restore', () => { layout(); sendWindowState() })
  win.on('closed', () => { void shutdown(0) })

  // 左栏与顶栏放到全部 IPC 注册完成之后再加载（见下方 loadAppViews）：
  // 这两个页面启动时就会调用十几个 IPC，提前加载会撞上"handler 未注册"。
  restoreHumanTabs()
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
  function showTopbarTabMenu(key) {
    const task = viewHost.listHumanTabs().find(item => item.key === key)
    if (!task) return
    const activeTab = (task.tabsInfo ?? []).find(tab => tab.active) ?? (task.tabsInfo ?? [])[0]
    const record = activeTab ? viewHost.getRecord(activeTab.id) : undefined
    const workspaceItems = workspaceStore.get().items.filter(item => item.id !== (task.workspaceId || 'default'))
    const items = [
      {
        label: '重新加载',
        enabled: Boolean(record && !record.view.webContents.isDestroyed()),
        click: () => { try { record?.view.webContents.reload() } catch {} },
      },
      {
        label: '复制标签页',
        enabled: Boolean(task.url),
        click: () => {
          if (!task.url) return
          viewHost.createHumanTab({
            url: task.url,
            label: task.label,
            workspaceId: task.workspaceId || 'default',
            forceNew: true,
          })
        },
      },
      { type: 'separator' },
      {
        label: '移动到分组',
        submenu: (() => {
          const groups = tabGroupStore.list(task.workspaceId || 'default')
          const entries = [
            ...(task.groupId ? [{
              label: '移出分组',
              click: () => {
                viewHost.setHumanGroup(task.key, '')
                scheduleHumanTabsSave()
                sendTabGroupsState()
              },
            }] : []),
            ...groups.map(group => ({
              label: group.name,
              type: 'checkbox',
              checked: task.groupId === group.id,
              click: () => {
                viewHost.setHumanGroup(task.key, group.id)
                scheduleHumanTabsSave()
                sendTabGroupsState()
              },
            })),
          ]
          if (entries.length === 0) entries.push({ label: '暂无分组，可在左栏新建', enabled: false })
          return entries
        })(),
      },
      {
        label: '移动到工作区',
        submenu: workspaceItems.length > 0
          ? workspaceItems.map(item => ({
            label: item.name,
            click: () => {
              const wasActive = viewHost.activeRecord()?.key === task.key
              viewHost.setHumanWorkspace(task.key, item.id)
              if (wasActive) switchWorkspace(item.id)
              else {
                sendWorkspaceState()
                scheduleHumanTabsSave()
              }
            },
          }))
          : [{ label: '暂无其他工作区', enabled: false }],
      },
      { type: 'separator' },
      { label: '关闭标签页', click: () => { viewHost.closeHumanTask(task.key) } },
    ]
    Menu.buildFromTemplate(items).popup()
  }

  ipcMain.on('workbench:tab-menu', (event, key) => {
    if (event.sender !== topbarView.webContents) return
    if (typeof key === 'string') showTopbarTabMenu(key)
  })
  ipcMain.on('workbench:topbar-tab-close', (event, key) => {
    if (event.sender !== topbarView.webContents) return
    if (typeof key === 'string') viewHost.closeHumanTask(key)
  })
  ipcMain.on('workbench:rail-devtools', (event) => {
    if (event.sender !== railView.webContents) return
    railView.webContents.openDevTools({ mode: 'detach' })
  })
  function workspaceSummaries() {
    const counts = new Map()
    for (const task of viewHost?.listHumanTabs() ?? []) {
      const id = task.workspaceId || 'default'
      counts.set(id, (counts.get(id) || 0) + 1)
    }
    const { activeId, items } = workspaceStore.get()
    return { activeId, items: items.map(item => ({ ...item, count: counts.get(item.id) || 0 })) }
  }

  function removeWorkspaceById(id) {
    const workspaceId = String(id ?? '')
    if (workspaceId === 'default') return { ok: false, error: '默认工作区不能删除' }
    const item = workspaceStore.get().items.find(entry => entry.id === workspaceId)
    if (!item) return { ok: false, error: '工作区不存在' }
    const groups = tabGroupStore.list(workspaceId)
    const tabs = (viewHost?.listHumanTabs() ?? [])
      .filter(task => (task.workspaceId || 'default') === workspaceId)
      .map(task => ({ key: task.key, groupId: task.groupId || '' }))
    try {
      localTrash.add({
        type: 'workspace',
        name: item.name,
        data: { item: { id: item.id, name: item.name }, groups, tabs },
      })
    } catch (error) {
      return { ok: false, error: `移入回收站失败：${String(error?.message || error)}` }
    }
    const wasActive = workspaceStore.get().activeId === workspaceId
    for (const task of viewHost.listHumanTabs()) {
      if ((task.workspaceId || 'default') === workspaceId) viewHost.setHumanWorkspace(task.key, 'default')
    }
    tabGroupStore.removeWorkspace(workspaceId)
    try {
      workspaceStore.remove(workspaceId)
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
    if (wasActive) switchWorkspace('default')
    else {
      sendWorkspaceState()
      scheduleHumanTabsSave()
    }
    notifyRailRefresh('trash')
    return { ok: true, ...workspaceSummaries() }
  }

  function sendWorkspaceState() {
    if (!railView || railView.webContents.isDestroyed()) return
    railView.webContents.send('workbench:workspaces', workspaceSummaries())
    sendTabGroupsState()
  }

  function tabGroupState() {
    if (!viewHost) return { workspaceId: workspaceStore.get().activeId, groups: [] }
    const workspaceId = workspaceStore.get().activeId
    const tabs = viewHost.listHumanTabs()
      .filter(task => (task.workspaceId || 'default') === workspaceId)
      .map(task => ({
        key: task.key,
        label: task.label || '',
        url: task.url || '',
        active: task.active === true,
        groupId: task.groupId || '',
      }))
    return {
      workspaceId,
      groups: buildTabGroupView(tabGroupStore.list(workspaceId), tabs),
    }
  }

  function tabOrganizerInput() {
    const workspaceId = workspaceStore.get().activeId
    const tabs = viewHost.listHumanTabs()
      .filter(task => (task.workspaceId || 'default') === workspaceId)
      .map(task => ({
        key: task.key,
        label: task.label || '',
        url: task.url || '',
        groupId: task.groupId || '',
        workspaceId,
      }))
    return { workspaceId, tabs, groups: tabGroupStore.list(workspaceId) }
  }

  function previewTabGroups() {
    const { workspaceId, tabs, groups } = tabOrganizerInput()
    const result = organizeTabs(tabs, groups)
    return { ok: true, workspaceId, ...result }
  }

  let lastTabOrganizerUndo = null

  function applyTabGroups() {
    const { workspaceId, tabs, groups } = tabOrganizerInput()
    const preview = organizeTabs(tabs, groups)
    if (preview.suggestions.length === 0) return { ok: true, created: 0, assigned: 0, failed: [], ...tabGroupState() }
    const existingGroupIds = new Set(groups.map(group => group.id))
    const result = applySuggestions(preview.suggestions, {
      createGroup: ({ name, color }) => tabGroupStore.create(workspaceId, name, color),
      assignTab: (tabKey, groupId) => {
        const task = viewHost.getTask(tabKey)
        if (!task || task.kind !== 'human' || (task.workspaceId || 'default') !== workspaceId) {
          throw new Error('标签不存在或不属于当前工作区')
        }
        const assigned = viewHost.setHumanGroup(tabKey, groupId)
        if (!assigned?.ok) throw new Error(assigned?.error || '移入分组失败')
        return assigned
      },
    })
    lastTabOrganizerUndo = {
      workspaceId,
      removeGroupIds: result.created.filter(group => !existingGroupIds.has(group.id)).map(group => group.id),
      assignments: result.assigned.map(item => ({ tabKey: item.tabKey, groupId: item.groupId })),
    }
    scheduleHumanTabsSave()
    sendTabGroupsState()
    viewHost.publishTasks()
    return { ok: true, ...result, canUndo: true, ...tabGroupState() }
  }

  function undoTabGroups() {
    if (!lastTabOrganizerUndo) return { ok: false, error: '没有可撤销的分组' }
    const undo = lastTabOrganizerUndo
    const workspaceId = workspaceStore.get().activeId
    if (undo.workspaceId !== workspaceId) return { ok: false, error: '请回到原来的工作区再撤销' }
    for (const item of undo.assignments) {
      const task = viewHost.getTask(item.tabKey)
      if (!task || task.kind !== 'human' || (task.workspaceId || 'default') !== workspaceId) continue
      viewHost.setHumanGroup(item.tabKey, '')
    }
    for (const groupId of undo.removeGroupIds) {
      tabGroupStore.remove(groupId)
    }
    lastTabOrganizerUndo = null
    scheduleHumanTabsSave()
    sendTabGroupsState()
    viewHost.publishTasks()
    return { ok: true, ...tabGroupState() }
  }

  function sendTabGroupsState() {
    if (!railView || railView.webContents.isDestroyed()) return
    railView.webContents.send('workbench:tab-groups', tabGroupState())
  }

  function switchWorkspace(id, { createIfEmpty = true } = {}) {
    if (!workspaceStore.setActive(id)) return { ok: false, error: '工作区不存在' }
    const activeId = workspaceStore.get().activeId
    viewHost.defaultHumanWorkspaceId = activeId
    const tabs = viewHost.listHumanTabs().filter(task => (task.workspaceId || 'default') === activeId)
    if (tabs.length === 0 && createIfEmpty) {
      viewHost.createHumanTab({ workspaceId: activeId })
    } else if (tabs[0]) {
      viewHost.setVisibleTask(tabs[0].key)
    }
    sendWorkspaceState()
    scheduleHumanTabsSave()
    return { ok: true, ...workspaceSummaries() }
  }

  function assignActiveToWorkspace(id) {
    if (!workspaceStore.get().items.some(item => item.id === id)) return { ok: false, error: '工作区不存在' }
    const record = viewHost.activeRecord()
    if (!record || record.kind !== 'human') return { ok: false, error: '当前没有可移动的浏览标签' }
    viewHost.setHumanWorkspace(record.key, id)
    const result = switchWorkspace(id, { createIfEmpty: false })
    if (!result.ok) return result
    return { ok: true, ...workspaceSummaries() }
  }

  function restoreHumanTabs() {
    const saved = loadHumanTabs(HUMAN_TABS_FILE)
    const known = new Set(workspaceStore.get().items.map(item => item.id))
    if (known.has(saved.activeWorkspaceId)) workspaceStore.setActive(saved.activeWorkspaceId)
    const activeId = workspaceStore.get().activeId
    viewHost.defaultHumanWorkspaceId = activeId
    restoringHumanTabs = true
    try {
      for (const tab of saved.tabs) {
        const workspaceId = known.has(tab.workspaceId) ? tab.workspaceId : 'default'
        const savedGroup = tab.groupId ? tabGroupStore.get(tab.groupId) : undefined
        const groupId = savedGroup && savedGroup.workspaceId === workspaceId ? savedGroup.id : ''
        viewHost.createHumanTab({
          workspaceId,
          url: tab.url,
          label: tab.label,
          ...(groupId ? { groupId } : {}),
          ...(tab.profileKey ? { profileKey: tab.profileKey } : {}),
          forceNew: true,
        })
      }
      const activeTabs = viewHost.listHumanTabs().filter(task => (task.workspaceId || 'default') === activeId)
      if (activeTabs.length > 0) viewHost.setVisibleTask(activeTabs[0].key)
      else viewHost.createHumanTab({ workspaceId: activeId })
    } finally {
      restoringHumanTabs = false
    }
    sendWorkspaceState()
    scheduleHumanTabsSave()
  }

  function applyUiSettings() {
    const settings = uiSettings.get()
    const panel = settings.aiPanel !== false
    if (rightView) {
      try { rightView.setVisible(panel) } catch {}
    }
    if (splitterRightView) {
      try { splitterRightView.setVisible(panel) } catch {}
    }
    const selection = settings.selectionEntry !== false && panel
    for (const record of viewHost?.views?.values?.() ?? []) {
      if (record.kind !== 'human') continue
      try { record.view.webContents.send('defo:selection-entry-enabled', selection) } catch {}
    }
    if (railView && !railView.webContents.isDestroyed()) {
      railView.webContents.send('workbench:ui-settings', settings)
    }
    layout()
  }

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

  function recordInjectionNotice(report, scope) {
    const notice = buildInjectionNotice(report, scope)
    if (!notice) return
    notifyTopbar(notice.summary)
    pushInjectionTrail(notice.summary, notice.trail.params.scope, notice.trail.at)
  }

  async function insertIntoChat(text, scope = '引用内容') {
    if (!rightView || rightView.webContents.isDestroyed()) return { ok: false, error: '对话面板尚未就绪' }
    if (uiSettings.get().aiPanel === false) {
      uiSettings.set('aiPanel', true)
      applyUiSettings()
    }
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
      const sources = parseSourceBlocks(text)
      if (sources.length > 0) {
        lastContextSources = sources
        const sessionId = currentSession.id
        let baseline = ''
        if (sessionId) {
          try {
            const file = findSessionFile(join(DSH_HOME, 'sessions'), sessionId)
            if (file) baseline = extractLastAssistantText(readSessionEvents(file))
          } catch {}
        }
        pendingAutoCitation = {
          sources: sources.map(source => ({ title: source.title, url: source.url })),
          sessionId,
          baseline,
          insertedAt: Date.now(),
        }
      }
      const injection = detectPromptInjection(text)
      if (injection.detected) recordInjectionNotice(injection, scope)
      return { ok: true }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  }

  function recordHistoryVisit(record) {
    if (!record || record.kind !== 'human') return
    let url = ''
    try { url = record.view.webContents.getURL() } catch {}
    if (!/^https?:\/\//i.test(url)) return
    if (/(?:token|access_token|refresh_token|password|secret|sessionid|sid|code)=/i.test(url)) return
    const previous = historyVisitSeen.get(url)
    const now = Date.now()
    if (previous && now - previous < 5000) return
    historyVisitSeen.set(url, now)
    if (historyVisitSeen.size > 200) {
      const first = historyVisitSeen.keys().next().value
      historyVisitSeen.delete(first)
    }
    const webContentsId = record.view.webContents.id
    setTimeout(() => {
      const current = record.view.webContents
      if (!current || current.isDestroyed() || current.id !== webContentsId) return
      try {
        if (current.getURL() !== url) return
      } catch {
        return
      }
      let title = ''
      let text = ''
      try { title = current.getTitle() } catch {}
      if (uiSettings.get().deepIndex === true) {
        try {
          text = current.executeJavaScript(`(() => {
            const value = String(document.body?.innerText || '').replace(/\\n{3,}/g, '\\n\\n').trim()
            return value.slice(0, 1200)
          })()`, true)
        } catch {}
      }
      Promise.resolve(text).then((value) => {
        historyIndex.record({ url, title, text: String(value ?? ''), visitedAt: now })
      }).catch(() => historyIndex.record({ url, title, text: '', visitedAt: now }))
    }, 600)
  }

  function contextPanelTabs() {
    const activeId = viewHost.activeRecord()?.id
    return viewHost.listHumanTabs()
      .flatMap(task => (Array.isArray(task.tabsInfo) ? task.tabsInfo : []).map((tab) => {
        const record = viewHost.getRecord(String(tab.id ?? ''))
        const pageUrl = String(record?.url || tab.url || '')
        if (!/^https?:\/\//i.test(pageUrl)) return undefined
        let pageTitle = ''
        try { pageTitle = record?.view.webContents.getTitle() } catch {}
        return {
          id: String(tab.id ?? ''),
          title: String(pageTitle || tab.label || pageUrl || '未命名').slice(0, 120),
          url: pageUrl,
          active: String(tab.id ?? '') === activeId,
        }
      }))
      .filter(tab => tab?.id)
      .slice(0, 50)
  }

  function closeContextPanel() {
    if (!contextPanelWindow) return
    try { contextPanelWindow.close() } catch {}
    contextPanelWindow = undefined
  }

  function showContextPanel(mode = 'pages') {
    if (contextPanelWindow && !contextPanelWindow.isDestroyed()) {
      contextPanelWindow.show()
      contextPanelWindow.focus()
      contextPanelWindow.webContents.send('defo:context-panel-init', {
        mode,
        tabs: contextPanelTabs(),
      })
      return
    }
    if (!win || win.isDestroyed()) return
    const bounds = win.getBounds()
    const area = screen.getDisplayMatching(bounds).workArea
    const width = Math.min(760, Math.max(520, area.width - 40))
    const height = Math.min(640, Math.max(480, area.height - 40))
    const x = Math.min(Math.max(area.x + 20, bounds.x + Math.round((bounds.width - width) / 2)), area.x + area.width - width - 20)
    const y = Math.min(Math.max(area.y + 20, bounds.y + Math.round((bounds.height - height) / 2)), area.y + area.height - height - 20)
    contextPanelWindow = new BrowserWindow({
      x,
      y,
      width,
      height,
      minWidth: 520,
      minHeight: 480,
      show: false,
      resizable: true,
      alwaysOnTop: true,
      skipTaskbar: true,
      autoHideMenuBar: true,
      backgroundColor: chromeBackground(),
      icon: APP_ICON,
      title: '添加到对话',
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        preload: CONTEXT_PANEL_PRELOAD,
      },
    })
    markAppUi(contextPanelWindow.webContents)
    contextPanelWindow.setMenuBarVisibility(false)
    contextPanelWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contextPanelWindow.once('ready-to-show', () => contextPanelWindow?.show())
    contextPanelWindow.webContents.once('did-finish-load', () => {
      if (!contextPanelWindow || contextPanelWindow.isDestroyed()) return
      contextPanelWindow.webContents.send('defo:context-panel-init', {
        mode,
        tabs: contextPanelTabs(),
      })
    })
    contextPanelWindow.on('closed', () => { contextPanelWindow = undefined })
    void contextPanelWindow.loadFile(CONTEXT_PANEL_HTML)
  }

  async function gatherTabSources(ids) {
    const sources = []
    for (const id of [...new Set(ids.map(String))].slice(0, 6)) {
      const record = viewHost.getRecord(id)
      if (!record || record.kind !== 'human') continue
      const webContents = record.view.webContents
      if (webContents.isDestroyed()) continue
      let title = ''
      let url = ''
      try { title = webContents.getTitle() } catch {}
      try { url = webContents.getURL() } catch {}
      let text = ''
      try {
        text = await webContents.executeJavaScript(`(() => {
          const value = String(document.body?.innerText || '').replace(/\\n{3,}/g, '\\n\\n').trim()
          return value.slice(0, 3000)
        })()`, true)
      } catch {}
      sources.push({
        title: String(title || record.label || url || '未命名标签').slice(0, 160),
        url: String(url ?? '').slice(0, 2000),
        text: String(text || '').trim() || '（未能读取页面正文，可能是 PDF、登录墙或跨域页面。）',
      })
    }
    return sources
  }

  async function submitContextPanelPages(ids) {
    if (new Set(ids.map(String)).size > 6) return { ok: false, error: '一次最多引用 6 个标签页' }
    const sources = await gatherTabSources(ids)
    if (sources.length === 0) return { ok: false, error: '没有可读取的标签页' }
    const context = buildMultiTabContext({ tabs: sources })
    contextPanelWindow?.hide()
    const inserted = await insertIntoChat(context, '多标签总结')
    if (!inserted.ok) {
      contextPanelWindow?.show()
      return inserted
    }
    closeContextPanel()
    return { ok: true, count: sources.length }
  }

  async function submitContextPanelHistory(ids, query) {
    const text = String(query ?? '').trim().slice(0, 200)
    const found = new Map(historyIndex.search(text, { limit: 50 }).map(item => [item.id, item]))
    const entries = ids.map(String).map((id) => {
      const result = found.get(id)
      const entry = result ?? historyIndex.get(id)
      if (!entry) return undefined
      return {
        title: entry.title || entry.url,
        url: entry.url,
        visitedAt: entry.visitedAt,
        snippet: result?.snippet ?? String(entry.text ?? '').slice(0, 160),
      }
    }).filter(Boolean)
    if (entries.length === 0) return { ok: false, error: '没有可引用的历史记录' }
    const context = buildHistoryContext({ query: text, entries })
    contextPanelWindow?.hide()
    const inserted = await insertIntoChat(context, '历史片段')
    if (!inserted.ok) {
      contextPanelWindow?.show()
      return inserted
    }
    closeContextPanel()
    return { ok: true, count: entries.length }
  }

  function openContextPanelHistory(id) {
    const entry = historyIndex.get(String(id ?? ''))
    if (!entry) return { ok: false, error: '历史记录不存在' }
    closeContextPanel()
    const humanId = viewHost.createHumanTab({ url: entry.url, label: entry.title || entry.url, forceNew: true })
    if (!humanId) return { ok: false, error: '无法打开历史页面' }
    win?.show()
    win?.focus()
    return { ok: true, id: humanId }
  }

  ipcMain.on('defo:selection-ask', (event, payload) => {
    const record = [...viewHost.views.values()].find(item => item.kind === 'human' && item.view.webContents.id === event.sender.id)
    if (!record) return
    const selection = String(payload?.text ?? '').trim().slice(0, 4000)
    if (!selection) return
    const title = String(payload?.title || record.label || '').slice(0, 200)
    const url = String(payload?.url || record.url || '').slice(0, 2000)
    const context = buildSelectionContext({ selection, title, url })
    void insertIntoChat(context, '划词引用').then((result) => {
      if (!result.ok) notifyTopbar(result.error ?? '引用选区失败')
    })
  })

  ipcMain.handle('defo:context-history-search', (event, query) => {
    if (!contextPanelWindow || event.sender !== contextPanelWindow.webContents) return []
    const results = historyIndex.search(String(query ?? '').slice(0, 200), { limit: 30 })
    return results
  })
  ipcMain.handle('defo:context-pages-submit', async (event, ids) => {
    if (!contextPanelWindow || event.sender !== contextPanelWindow.webContents) return { ok: false, error: 'unauthorized' }
    if (!Array.isArray(ids) || ids.length === 0) return { ok: false, error: '请选择至少一个标签页' }
    return submitContextPanelPages(ids)
  })
  ipcMain.handle('defo:context-history-submit', async (event, ids, query) => {
    if (!contextPanelWindow || event.sender !== contextPanelWindow.webContents) return { ok: false, error: 'unauthorized' }
    if (!Array.isArray(ids) || ids.length === 0) return { ok: false, error: '请选择至少一条历史记录' }
    return submitContextPanelHistory(ids, query)
  })
  ipcMain.handle('defo:context-history-open', (event, id) => {
    if (!contextPanelWindow || event.sender !== contextPanelWindow.webContents) return { ok: false, error: 'unauthorized' }
    return openContextPanelHistory(id)
  })
  ipcMain.on('defo:context-panel-close', (event) => {
    if (!contextPanelWindow || event.sender !== contextPanelWindow.webContents) return
    closeContextPanel()
  })

  async function verifyCitations() {
    pendingAutoCitation = null
    if (lastContextSources.length === 0) {
      await showRightAlert('出处校验', '还没有可校验的引用来源，请先用划词、标签或历史把来源加入对话。')
      return { ok: false, error: '没有引用来源' }
    }
    if (!currentSession.id) {
      await showRightAlert('出处校验', '当前还没有可用的会话记录。')
      return { ok: false, error: '没有会话' }
    }
    const sessionRoot = join(DSH_HOME, 'sessions')
    const file = findSessionFile(sessionRoot, currentSession.id)
    if (!file) {
      await showRightAlert('出处校验', '找不到当前会话的本地记录。')
      return { ok: false, error: '找不到会话记录' }
    }
    let answer = ''
    try { answer = extractLastAssistantText(readSessionEvents(file)) } catch {}
    if (!answer) {
      await showRightAlert('出处校验', '当前会话还没有已保存的答案，请等回答完成后再试。')
      return { ok: false, error: '没有答案' }
    }
    const results = checkCitations(answer, lastContextSources)
    const summary = citationSummary(results)
    const audit = auditClaims(answer, lastContextSources)
      const detail = results.map((result, index) => `${index + 1}. ${result.cited ? '已检测到出处' : '未检测到出处'} · ${result.title || result.url}\n   ${result.url}`).join('\n')
    const auditLines = [`逐句检查：共 ${audit.sentences} 句，疑似未标注 ${audit.uncitedCount} 句。`]
    if (audit.uncited.length > 0) auditLines.push(`未标注示例：${audit.uncited.slice(0, 3).join(' / ')}`)
    if (audit.unknownLinks.length > 0) auditLines.push(`答案中还有 ${audit.unknownLinks.length} 个链接不在本次来源中。`)
    await showRightAlert('出处校验', `最近一次引用共 ${summary.total} 个来源，答案中检测到 ${summary.cited} 个。\n\n${detail}\n\n${auditLines.join('\n')}`)
    return { ok: true, ...summary, results, audit }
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
    if (event.sender !== topbarView.webContents) return { railWidth: visibleRailWidthForMetrics(), centerWidth: 0, aiPanelVisible: false, verticalTabs: false }
    const [width] = win.getContentSize()
    clampWidths(width)
    const aiPanelVisible = uiSettings.get().aiPanel !== false
    const rail = visibleRailWidthForMetrics()
    const center = Math.max(0, width - rail - (aiPanelVisible ? rightWidth : 0))
    return { railWidth: rail, centerWidth: center, aiPanelVisible, verticalTabs: uiSettings.get().verticalTabs === true }
  })
  ipcMain.handle('workbench:topbar-tabs', (event) => {
    if (event.sender !== topbarView.webContents) return { ok: false, tabs: [] }
    const activeWorkspaceId = workspaceStore.get().activeId
    return { ok: true, tabs: viewHost.listHumanTabs().filter(task => (task.workspaceId || 'default') === activeWorkspaceId).map(withTabGroup) }
  })
  async function askAiWithPage(value) {
    const question = String(value ?? '').trim().slice(0, 2000)
    if (!question) return { ok: false, error: '请输入问题' }
    const page = await readActivePageContext()
    const context = page.ok
      ? buildPageContext({
        title: page.title,
        url: page.url,
        text: page.selection || page.pageText || '（未能读取页面正文，可能是 PDF、登录墙或跨域页面。）',
        question,
      })
      : `【提问】\n${question}\n\n`
    return insertIntoChat(context, '当前页面问答')
  }

  async function askPagePreset(kind) {
    const page = await readActivePageContext()
    if (!page.ok) {
      notifyTopbar(page.error ?? '当前页面不可读')
      return page
    }
    const selected = page.selection
    const text = selected || page.pageText
    if (!text) {
      const error = '当前页面没有可读取的正文，可能是 PDF、登录墙或跨域页面'
      notifyTopbar(error)
      return { ok: false, error }
    }
    const question = kind === 'summarize'
      ? '请总结当前页面的主要内容，并列出关键结论。'
      : kind === 'translate'
        ? '请翻译当前页面的主要内容，保留原文中的关键链接。'
        : selected
          ? '请改写选中的内容，使其更清晰简洁，不改变事实。'
          : '请改写当前页面的主要内容，使其更清晰简洁，不改变事实。'
    const context = buildPageContext({ title: page.title, url: page.url, text, question })
    const inserted = await insertIntoChat(context, '当前页面')
    notifyTopbar(inserted.ok ? '已把页面内容放入对话' : (inserted.error ?? '放入对话失败'))
    return inserted
  }

  async function citeCurrentPage() {
    const page = await readActivePageContext()
    if (!page.ok) return page
    if (!page.selection && !page.pageText) return { ok: false, error: '当前页面没有可引用的内容' }
    const context = buildPageContext({
      title: page.title,
      url: page.url,
      text: page.selection || page.pageText || '（未能读取页面正文，可能是 PDF、登录墙或跨域页面。）',
    })
    const inserted = await insertIntoChat(context, '当前页面')
    if (!inserted.ok) return inserted
    return { ok: true, selected: page.selection !== '', chars: context.length }
  }

  function notifyTopbar(text) {
    if (!text) return
    if (topbarView && !topbarView.webContents.isDestroyed()) {
      topbarView.webContents.send('workbench:topbar-toast', { text: String(text) })
    }
  }

  async function insertReference(text, scope = '引用内容') {
    const result = await insertIntoChat(text, scope)
    notifyTopbar(result.ok ? '已插入到对话' : (result.error ?? '插入失败'))
    return result
  }

  async function referenceTab(task) {
    const tabId = String(task?.tabsInfo?.find(tab => tab.active)?.id || task?.tabsInfo?.[0]?.id || '')
    if (tabId) {
      try {
        const [source] = await gatherTabSources([tabId])
        if (source) return await insertReference(buildPageContext(source), '标签页引用')
      } catch {}
    }
    const label = String(task?.label || task?.url || '标签').trim()
    const url = String(task?.url || '').trim()
    return insertReference(`@标签：${label}${url ? `\n${url}` : ''}\n`, '标签页引用')
  }

  async function referenceSpace(task) {
    const label = String(task?.label || task?.key || '空间').trim()
    return insertReference(`@空间：${label}\n`, '智能体空间')
  }

  async function referenceTabGroup(group) {
    if (!group?.id) return { ok: false, error: '标签组不存在' }
    const workspaceId = group.workspaceId || 'default'
    const tasks = viewHost.listHumanTabs().filter(task =>
      task.groupId === group.id && (task.workspaceId || 'default') === workspaceId)
    const ids = tabIdsInGroup(tasks, group.id, workspaceId)
    if (ids.length === 0) {
      notifyTopbar('该标签组没有可引用的标签')
      return { ok: false, error: '该标签组没有可引用的标签' }
    }
    const sources = await gatherTabSources(ids)
    if (sources.length === 0) {
      notifyTopbar('标签组中的页面不可读')
      return { ok: false, error: '标签组中的页面不可读' }
    }
    const context = buildMultiTabContext({
      tabs: sources,
      question: `请总结标签组「${String(group.name || '未命名').slice(0, 60)}」中的标签页，并比较它们的差异。`,
    })
    return insertIntoChat(context, '标签组引用')
  }

  async function referenceSession(session) {
    const id = String(session?.id ?? '').trim()
    if (!id) {
      notifyTopbar('该会话没有可引用的回答')
      return { ok: false, error: '该会话没有可引用的回答' }
    }
    let answer = ''
    try {
      const file = findSessionFile(join(DSH_HOME, 'sessions'), id)
      if (file) answer = extractLastAssistantText(readSessionEvents(file))
    } catch {}
    const text = buildSessionReferenceText({
      title: session?.title ?? '历史会话',
      answer,
    })
    if (!text) {
      notifyTopbar('该会话没有可引用的回答')
      return { ok: false, error: '该会话没有可引用的回答' }
    }
    return insertReference(text, '历史会话')
  }

  async function referenceFile() {
    const selection = await dialog.showOpenDialog({
      title: '引用文件',
      properties: ['openFile'],
    })
    if (selection.canceled || !selection.filePaths?.[0]) return { ok: false, canceled: true }
    return insertReference(`@文件：${selection.filePaths[0]}\n`, '本地文件')
  }

  function buildMentionItems({ includeScreenshot = true } = {}) {
    const tabs = viewHost.listHumanTabs()
    const spaces = viewHost.listTasks()
    const groups = tabGroupStore.list(workspaceStore.get().activeId)
    const currentId = currentSession.id || dshSessionsSnapshot.currentId
    const historySessions = (Array.isArray(dshSessionsSnapshot.sessions) ? dshSessionsSnapshot.sessions : [])
      .filter(session => session?.id && session.id !== currentId)
      .slice(0, 12)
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
    const sessionItems = historySessions.length > 0
      ? historySessions.map(session => ({
        label: String(session.title || '未命名会话').replace(/\s+/g, ' ').slice(0, 90),
        click: () => { void referenceSession(session) },
      }))
      : [{ label: '暂无历史会话', enabled: false }]
    const groupItems = groups.length > 0
      ? groups.slice(0, 30).map(group => ({
        label: `${String(group.name || '未命名分组').slice(0, 80)}（${tabs.filter(task => task.groupId === group.id).length} 个标签）`,
        click: () => { void referenceTabGroup(group) },
      }))
      : [{ label: '暂无标签组', enabled: false }]
    return [
      { label: '浏览标签', submenu: tabItems },
      { label: '智能体空间', submenu: spaceItems },
      { label: '历史会话', submenu: sessionItems },
      { label: '引用标签组', submenu: groupItems },
      { type: 'separator' },
      { label: '多选标签并总结…', click: () => { showContextPanel('pages') } },
      { label: '找回浏览历史…', click: () => { showContextPanel('history') } },
      { type: 'separator' },
      ...(includeScreenshot ? [{ label: '引用当前截图', click: () => { void captureScreenshotAsk(false) } }] : []),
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
      { label: '页内查找（Ctrl+F）', click: () => { showFindBar() } },
      { label: '总结当前页面', click: () => { void askPagePreset('summarize') } },
      { label: '翻译当前页面', click: () => { void askPagePreset('translate') } },
      { label: '改写选中内容', click: () => { void askPagePreset('rewrite') } },
      { label: '校验最近答案出处', click: () => { void verifyCitations() } },
      { type: 'separator' },
      { label: '截图提问（当前页面）', click: () => { void captureScreenshotAsk(false) } },
      { label: '区域截图提问', click: () => { void captureScreenshotAsk(true) } },
      { type: 'separator' },
      { label: '@ 引用标签 / 标签组 / 空间 / 历史会话 / 文件', submenu: buildMentionItems({ includeScreenshot: false }) },
      { label: '多选标签并总结…', click: () => { showContextPanel('pages') } },
      { label: '找回浏览历史…', click: () => { showContextPanel('history') } },
      { type: 'separator' },
      { label: railVisible() ? '隐藏左侧栏（Ctrl+Shift+L）' : '显示左侧栏（Ctrl+Shift+L）', click: () => { toggleRailVisibility() } },
      { type: 'separator' },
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
    const menu = Menu.buildFromTemplate(items)
    menu.popup()
    return { ok: true }
  }

  ipcMain.handle('workbench:ask-ai', async (event, value) => {
    if (event.sender !== topbarView.webContents) return { ok: false, error: 'unauthorized' }
    return askAiWithPage(value)
  })
  ipcMain.handle('workbench:topbar-command', (event, value) => {
    if (event.sender !== topbarView.webContents) return { ok: false, error: 'unauthorized' }
    return showTopbarCommandMenu(value)
  })
  ipcMain.handle('workbench:topbar-mention', (event) => {
    if (event.sender !== topbarView.webContents) return { ok: false, error: 'unauthorized' }
    return showMentionMenu()
  })
  ipcMain.handle('workbench:open-context-panel', (event, mode) => {
    if (event.sender !== topbarView.webContents) return { ok: false, error: 'unauthorized' }
    showContextPanel(mode)
    return { ok: true }
  })
  ipcMain.handle('workbench:verify-citations', (event) => {
    if (event.sender !== topbarView.webContents && event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return verifyCitations()
  })
  ipcMain.on('workbench:find-query', (event, value) => {
    if (!findView || event.sender !== findView.webContents) return
    findController.setQuery(String(value ?? ''))
  })
  ipcMain.on('defo:find-open', (event) => {
    if (!viewHost || event.sender !== activePageContents()) return
    showFindBar()
  })
  ipcMain.on('workbench:find-next', (event, forward) => {
    if (!findView || event.sender !== findView.webContents) return
    findController.next(forward === true)
  })
  ipcMain.on('workbench:find-close', (event) => {
    if (!findView || event.sender !== findView.webContents) return
    hideFindBar()
  })
  ipcMain.handle('workbench:downloads', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return { ok: true, items: downloadManager?.snapshot() ?? [] }
  })
  ipcMain.handle('workbench:download-open', async (event, id) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return await downloadManager?.open(id) ?? { ok: false, error: '下载管理不可用' }
  })
  ipcMain.handle('workbench:download-show', (event, id) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return downloadManager?.showInFolder(id) ?? { ok: false, error: '下载管理不可用' }
  })
  ipcMain.handle('workbench:download-remove', (event, id) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    const result = downloadManager?.remove(id) ?? { ok: false, error: '下载管理不可用' }
    return { ...result, items: downloadManager?.snapshot() ?? [] }
  })
  ipcMain.handle('workbench:downloads-clear', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    const result = downloadManager?.clear() ?? { ok: false, error: '下载管理不可用' }
    return { ...result, items: downloadManager?.snapshot() ?? [] }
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
  ipcMain.on('workbench:dsh-view-changed', (event, state) => {
    if (!rightView || event.sender !== rightView.webContents) return
    publishDshViewState(state)
  })
  ipcMain.handle('workbench:dsh-view-state', (event) => {
    if (event.sender !== topbarView.webContents) return { ready: false, mode: 'chat', available: false }
    return dshViewState
  })
  ipcMain.handle('workbench:dsh-view-toggle', (event) => {
    if (event.sender !== topbarView.webContents) return { ok: false, error: 'unauthorized' }
    return toggleDshView()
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
  ipcMain.handle('workbench:agent-audit-clear', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    const removed = agentAudit.length
    agentAudit.length = 0
    return { ok: true, removed }
  })
  ipcMain.handle('workbench:agent-audit-export', async (event, payload) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    const format = String(payload?.format ?? 'json').toLowerCase() === 'csv' ? 'csv' : 'json'
    const input = payload?.filters && typeof payload.filters === 'object' ? payload.filters : {}
    const filters = {
      site: String(input.site ?? '').trim(),
      category: String(input.category ?? '').trim(),
      result: String(input.result ?? '').trim(),
    }
    const entries = filterAuditEntries(agentAudit, filters).slice().reverse()
    try {
      const defaultName = `defo-agent-audit-${new Date().toISOString().slice(0, 10)}.${format}`
      const selection = await dialog.showSaveDialog({
        title: '导出智能体调用记录',
        defaultPath: join(app.getPath('downloads'), defaultName),
        filters: format === 'csv'
          ? [{ name: 'CSV 表格', extensions: ['csv'] }]
          : [{ name: 'JSON 文件', extensions: ['json'] }],
      })
      if (selection.canceled || !selection.filePath) return { ok: false, canceled: true, error: '已取消导出' }
      if (format === 'csv') {
        writeCsv(selection.filePath, {
          columns: [
            { key: 'at', label: '时间' },
            { key: 'site', label: '站点' },
            { key: 'category', label: '动作' },
            { key: 'result', label: '结果' },
            { key: 'policy', label: '策略' },
            { key: 'tool', label: '工具' },
            { key: 'space', label: '空间' },
            { key: 'ok', label: '成功' },
            { key: 'requestId', label: '请求 ID' },
            { key: 'injectionCount', label: '可疑指令' },
            { key: 'pinpoint', label: '人工指认' },
            { key: 'imported', label: '导入方案' },
          ],
          rows: auditCsvRows(entries),
        })
      } else {
        writeFileSync(selection.filePath, `${JSON.stringify({
          exportedAt: new Date().toISOString(),
          filters,
          count: entries.length,
          entries: entries.map(entry => ({ ...entry, result: auditResult(entry) })),
        }, null, 2)}\n`, 'utf8')
      }
      return { ok: true, path: selection.filePath, count: entries.length }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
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
    const approvalId = String(id ?? '')
    if (agentApprovals.has(approvalId)) {
      finishAgentApproval(approvalId, response?.allow === true, response?.always === true, false, response?.global === true)
      return
    }
    const index = agentApprovalQueue.findIndex(entry => entry.id === approvalId)
    if (index >= 0) {
      const [entry] = agentApprovalQueue.splice(index, 1)
      entry.resolve(false)
      pumpAgentApprovals()
      return
    }
    railView.webContents.send('workbench:agent-approval-cancel', { id: approvalId })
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
    notifyRailRefresh('policy')
    return agentPolicyState()
  })
  ipcMain.handle('workbench:agent-policy-remove', (event, site) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    saveAgentPolicy(removeSitePolicy(loadAgentPolicy(), String(site ?? '')))
    notifyRailRefresh('policy')
    return agentPolicyState()
  })
  ipcMain.handle('workbench:agent-policy-reset', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    saveAgentPolicy(defaultPolicy())
    notifyRailRefresh('policy')
    return agentPolicyState()
  })
  ipcMain.handle('workbench:artifact-meta-set', (event, filePath, payload) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    if (!isAllowedArtifactPath(filePath)) return { ok: false, error: '文件不在产物目录中' }
    const meta = artifactMeta.set(filePath, payload && typeof payload === 'object' ? payload : {})
    notifyRailRefresh('artifacts')
    return { ok: true, meta }
  })
  ipcMain.handle('workbench:artifact-meta-clear', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    const removed = artifactMeta.clear()
    notifyRailRefresh('artifacts')
    return { ok: true, removed }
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
  ipcMain.handle('workbench:artifacts', async (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return { ok: true, artifacts: await listArtifacts() }
  })
  ipcMain.handle('workbench:artifact-remove', (event, filePath) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    const target = resolve(String(filePath ?? ''))
    const inArtifacts = isPathInside(ARTIFACTS_DIR, target)
    const inTrail = isPathInside(TRAIL_DIR, target)
    if (!inArtifacts && !inTrail) {
      return { ok: false, error: '只能删除下载产物与步骤截图' }
    }
    const meta = artifactMeta.get(target)
    const hasMeta = meta.tags.length > 0 || meta.note !== '' || meta.archive !== ''
    try {
      localTrash.add({
        type: 'artifact',
        name: basename(target),
        filePath: target,
        data: {
          kind: inArtifacts ? 'download' : 'trail',
          ...(hasMeta ? { meta } : {}),
        },
      })
    } catch (error) {
      return { ok: false, error: `文件移入回收站失败：${String(error?.message || error)}` }
    }
    // 步骤截图被删后，引用它的轨迹条目会变成打不开的记录，一并去掉。
    const removedEntries = inTrail ? dropTrailEntriesForScreenshots(trailHistory, [target]) : 0
    artifactMeta.remove(target)
    log(`artifact moved to trash: kind=${inArtifacts ? 'download' : 'trail'} trailEntries=${removedEntries}`)
    notifyRailRefresh('artifacts')
    notifyRailRefresh('trail')
    return { ok: true, kind: inArtifacts ? 'download' : 'trail', removedEntries }
  })
  ipcMain.handle('workbench:artifacts-clear', async (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    // 逐个移入回收站；失败的留在原目录，返回数量让左栏提示。
    const moveToTrash = (dir, kind) => {
      const records = listFilesInDirectory(dir).map((file) => {
        const meta = artifactMeta.get(file)
        const hasMeta = meta.tags.length > 0 || meta.note !== '' || meta.archive !== ''
        return {
          type: 'artifact',
          name: basename(file),
          filePath: file,
          data: { kind, ...(hasMeta ? { meta } : {}) },
        }
      })
      const result = localTrash.addMany(records)
      return { removed: result.items.length, failed: result.failed, error: result.error || '文件移入回收站失败' }
    }
    const trailShots = listFilesInDirectory(TRAIL_DIR)
    const downloads = moveToTrash(ARTIFACTS_DIR, 'download')
    const trailFiles = moveToTrash(TRAIL_DIR, 'trail')
    const removedEntries = dropTrailEntriesForScreenshots(trailHistory, trailShots)
    artifactMeta.prune([...listFilesInDirectory(ARTIFACTS_DIR), ...listFilesInDirectory(TRAIL_DIR)])
    log(`artifacts moved to trash: downloads=${downloads.removed} screenshots=${trailFiles.removed} trailEntries=${removedEntries} failed=${downloads.failed + trailFiles.failed}`)
    const failed = downloads.failed + trailFiles.failed
    if (failed) {
      return {
        ok: false,
        error: `有 ${failed} 个文件移入回收站失败（${trailFiles.error || downloads.error || '未知原因'}）`,
        removed: downloads.removed + trailFiles.removed,
        downloads: downloads.removed,
        screenshots: trailFiles.removed,
        trailEntries: removedEntries,
        failed,
      }
    }
    notifyRailRefresh('artifacts')
    notifyRailRefresh('trail')
    return {
      ok: true,
      removed: downloads.removed + trailFiles.removed,
      downloads: downloads.removed,
      screenshots: trailFiles.removed,
      trailEntries: removedEntries,
    }
  })
  ipcMain.handle('workbench:diagnostics', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return { ok: true, report: diagnosticsState() }
  })
  ipcMain.handle('workbench:diagnostics-export', async (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    const report = diagnosticsState()
    const leaks = findSensitiveLeaks(report)
    if (leaks.length > 0) {
      log(`diagnostics export refused: sensitive=${leaks.join(',')}`)
      return { ok: false, error: `诊断报告仍含敏感字段（${leaks.join('、')}），已拒绝导出` }
    }
    try {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
      const result = await dialog.showSaveDialog({
        title: '导出诊断报告',
        defaultPath: join(app.getPath('downloads'), `defo-diagnostics-${stamp}.json`),
        filters: [{ name: 'JSON 文件', extensions: ['json'] }],
      })
      if (result.canceled || !result.filePath) return { ok: false, canceled: true, error: '已取消导出' }
      const text = diagnosticsText(report)
      const finalLeaks = findSensitiveLeaks(text)
      if (finalLeaks.length > 0) return { ok: false, error: `诊断报告仍含敏感字段（${finalLeaks.join('、')}），已拒绝导出` }
      writeFileSync(result.filePath, text, 'utf8')
      return { ok: true, path: result.filePath }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:trash-list', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    localTrash.prune()
    const items = localTrash.list()
    return { ok: true, items, count: items.length }
  })
  ipcMain.handle('workbench:trash-empty', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    const removed = localTrash.clear()
    notifyRailRefresh('trash')
    log(`trash emptied: removed=${removed}`)
    return { ok: true, removed }
  })
  ipcMain.handle('workbench:trash-restore', (event, id) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    const item = localTrash.get(id)
    if (!item) return { ok: false, error: '回收站条目不存在' }
    try {
      if (item.type === 'artifact') {
        const target = localTrash.restoreFile(item.id)
        if (!target) return { ok: false, error: '回收站里的文件已丢失' }
        if (item.data?.meta) artifactMeta.set(target, item.data.meta)
        localTrash.drop(item.id)
        notifyRailRefresh('artifacts')
        notifyRailRefresh('trail')
      } else if (item.type === 'bookmark') {
        const source = item.data?.item
        const result = bookmarkStore.importItems(source ? [source] : [])
        if (result.imported === 0) return { ok: false, error: '书签已存在或数据无效' }
        syncBookmarkIndex()
        localTrash.drop(item.id)
        notifyRailRefresh('bookmarks')
      } else if (item.type === 'workspace') {
        const info = item.data?.item
        if (!info) return { ok: false, error: '工作区数据无效' }
        const restored = workspaceStore.restore(info)
        for (const group of Array.isArray(item.data?.groups) ? item.data.groups : []) {
          try { tabGroupStore.restore({ ...group, workspaceId: restored.id }) } catch {}
        }
        for (const tab of Array.isArray(item.data?.tabs) ? item.data.tabs : []) {
          if (!tab?.key) continue
          viewHost?.setHumanWorkspace(tab.key, restored.id)
          if (tab.groupId) viewHost?.setHumanGroup(tab.key, tab.groupId)
        }
        localTrash.drop(item.id)
        sendWorkspaceState()
        scheduleHumanTabsSave()
        notifyRailRefresh('workspaces')
        notifyRailRefresh('tab-groups')
      } else if (item.type === 'workflow') {
        const data = item.data ?? {}
        const name = String(data.name ?? item.name ?? '')
        const file = join(AGENT_WORKFLOW_DIR, workflowFileName(name))
        if (existsSync(file)) return { ok: false, error: '同名妙招已存在，请先处理后再恢复' }
        let workflow
        try { workflow = JSON.parse(String(data.content ?? '')) } catch { return { ok: false, error: '妙招内容不是合法 JSON' } }
        if (!workflow || typeof workflow !== 'object' || Array.isArray(workflow)) return { ok: false, error: '妙招内容不完整' }
        workflow.steps = sanitizePlanSteps(workflow.steps, 'workflow.steps')
        writeFileSync(file, `${JSON.stringify(workflow, null, 2)}\n`, 'utf8')
        const schedules = loadWorkflowSchedules()
        const existing = new Set(schedules.map(entry => `${entry.name}::${entry.mode ?? ''}::${entry.at ?? ''}`))
        for (const schedule of Array.isArray(data.schedules) ? data.schedules : []) {
          if (!schedule?.name) continue
          const key = `${schedule.name}::${schedule.mode ?? ''}::${schedule.at ?? ''}`
          if (existing.has(key)) continue
          schedules.push(schedule)
          existing.add(key)
        }
        saveWorkflowSchedules(schedules)
        localTrash.drop(item.id)
        notifyRailRefresh('workflows')
        notifyWorkflowSchedules()
      } else if (item.type === 'toolkit') {
        const source = item.data?.item
        if (!source) return { ok: false, error: '工具包数据无效' }
        if (siteLearningStore.list(source.site).some(entry => entry.name === source.name)) {
          return { ok: false, error: '同名站点工具包已存在，请先处理后再恢复' }
        }
        siteLearningStore.save({
          site: source.site,
          name: source.name,
          steps: sanitizePlanSteps(source.steps, 'toolkit.steps'),
          notes: source.notes,
          sourceWorkflow: source.sourceWorkflow,
          enabled: source.enabled,
        })
        localTrash.drop(item.id)
        notifyRailRefresh('site-toolkits')
      } else {
        return { ok: false, error: '不支持的回收站类型' }
      }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
    notifyRailRefresh('trash')
    log(`trash restored: type=${item.type}`)
    return { ok: true, type: item.type }
  })
  ipcMain.handle('workbench:trail-clear', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    const result = clearTrailState(trailHistory, TRAIL_DIR)
    log(`trail cleared: entries=${result.entries} files=${result.files}`)
    notifyRailRefresh('trail')
    notifyRailRefresh('artifacts')
    return { ok: true, ...result }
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
  ipcMain.handle('workbench:plan-export', async (event, payload) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    try {
      const plans = planExportPlans(payload)
      const text = encodePlanFile(plans, { appVersion: APP_VERSION })
      const name = plans.length === 1 ? plans[0].name : `defo-plans-${new Date().toISOString().slice(0, 10)}`
      const selection = await dialog.showSaveDialog({
        title: '导出方案文件',
        defaultPath: join(app.getPath('downloads'), `${String(name).replace(/[\\/:*?"<>|]+/g, '-')}.defo-plan.json`),
        filters: [{ name: 'Defo 方案文件', extensions: ['json'] }],
      })
      if (selection.canceled || !selection.filePath) return { ok: false, canceled: true, error: '已取消导出' }
      writeFileSync(selection.filePath, text, 'utf8')
      return { ok: true, path: selection.filePath, count: plans.length }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:plan-import-pick', async (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    try {
      const selection = await dialog.showOpenDialog({
        title: '导入方案文件',
        properties: ['openFile'],
        filters: [{ name: 'Defo 方案文件', extensions: ['json'] }],
      })
      if (selection.canceled || selection.filePaths.length === 0) return { ok: false, canceled: true, error: '已取消导入' }
      const decoded = decodePlanFile(readFileSync(selection.filePaths[0], 'utf8'))
      const importId = `plan-import-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`
      const plans = planConflictMap(decoded.plans)
      pendingPlanImports.set(importId, { plans, createdAt: Date.now(), path: selection.filePaths[0] })
      return {
        ok: true,
        importId,
        path: selection.filePaths[0],
        plans: plans.map(plan => ({ type: plan.type, site: plan.site ?? '', name: plan.name, conflict: plan.conflict })),
        conflicts: plans.filter(plan => plan.conflict).length,
      }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:plan-import-apply', (event, payload) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    const importId = String(payload?.importId ?? '')
    const strategy = String(payload?.strategy ?? '')
    const pending = pendingPlanImports.get(importId)
    if (!pending) return { ok: false, error: '导入会话已失效，请重新选择文件' }
    if (Date.now() - pending.createdAt > PLAN_IMPORT_TTL_MS) {
      pendingPlanImports.delete(importId)
      return { ok: false, error: '导入会话已过期，请重新选择文件' }
    }
    if (!PLAN_CONFLICT_STRATEGIES.includes(strategy)) return { ok: false, error: '冲突处理方式无效' }
    try {
      const counts = applyImportedPlans(pending.plans, strategy)
      pendingPlanImports.delete(importId)
      recordPlanImportAudit(counts)
      notifyRailRefresh('site-toolkits')
      notifyRailRefresh('workflows')
      notifyWorkflowSchedules()
      return { ok: true, ...counts }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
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
      const file = join(AGENT_WORKFLOW_DIR, workflowFileName(name))
      const content = readFileSync(file, 'utf8')
      const schedules = loadWorkflowSchedules().filter(item => item.name !== name)
      localTrash.add({
        type: 'workflow',
        name: String(name ?? ''),
        data: { name: String(name ?? ''), content, schedules },
      })
      unlinkSync(file)
      saveWorkflowSchedules(schedules)
      notifyWorkflowSchedules()
      notifyRailRefresh('workflows')
      notifyRailRefresh('trash')
      return { ok: true }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:site-toolkits', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return { ok: true, items: siteLearningStore.list() }
  })
  ipcMain.handle('workbench:site-toolkit-save-workflow', (event, name) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    try {
      const workflow = readAgentWorkflow(name)
      let site = String(workflow.site ?? '').trim()
      if (!site) {
        const openStep = workflow.steps.find(step => step?.tool === 'browser_open' && step?.args?.url)
        if (openStep) {
          try { site = new URL(String(openStep.args.url)).hostname } catch {}
        }
      }
      if (!site) return { ok: false, error: '该妙招没有站点信息，无法保存为站点工具包' }
      const steps = workflow.steps
        .filter(step => typeof step?.tool === 'string' && step.tool.startsWith('browser_') && step.tool !== 'browser_workflow')
        .map(step => ({ tool: step.tool, args: step.args && typeof step.args === 'object' ? step.args : {} }))
      if (steps.length === 0) return { ok: false, error: '该妙招没有可保存的浏览器步骤' }
      const existing = siteLearningStore.list({ site }).find(item => item.name === String(workflow.name ?? name))
      const saved = siteLearningStore.save({
        ...(existing ? { id: existing.id } : {}),
        site,
        name: String(workflow.name ?? name),
        steps,
        notes: `从妙招「${String(workflow.name ?? name)}」保存`,
        sourceWorkflow: String(workflow.name ?? name),
      })
      notifyRailRefresh('site-toolkits')
      return { ok: true, item: saved, items: siteLearningStore.list() }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:site-toolkit-toggle', (event, id, enabled) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    try {
      const item = siteLearningStore.setEnabled(id, enabled === true)
      notifyRailRefresh('site-toolkits')
      return { ok: true, item, items: siteLearningStore.list() }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:site-toolkit-run', async (event, id, params) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    if (!agentServer) return { ok: false, error: '智能体接入未开启' }
    const item = siteLearningStore.get(String(id ?? ''))
    if (!item) return { ok: false, error: '站点工具包不存在' }
    if (item.enabled === false) return { ok: false, error: `站点工具包已停用：${item.name}` }
    try {
      const result = await agentServer.runToolkit({ id: item.id, name: item.name }, params && typeof params === 'object' ? params : {})
      return { ok: true, ...result }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:site-toolkit-remove', (event, id) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    const item = siteLearningStore.get(id)
    if (!item) return { ok: false, error: '站点工具包不存在' }
    try {
      localTrash.add({ type: 'toolkit', name: item.name, data: { item } })
    } catch (error) {
      return { ok: false, error: `移入回收站失败：${String(error?.message || error)}` }
    }
    const removed = siteLearningStore.remove(id)
    if (removed) notifyRailRefresh('site-toolkits')
    if (removed) notifyRailRefresh('trash')
    return removed ? { ok: true, items: siteLearningStore.list() } : { ok: false, error: '站点工具包不存在' }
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
      notifyRailRefresh('login')
      return { ok: true, account, ...loginProfiles.list() }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:login-update', (event, payload) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    try {
      loginProfiles.update(payload ?? {})
      notifyRailRefresh('login')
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
      notifyRailRefresh('login')
      return { ok: true, ...loginProfiles.list() }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:passwords-status', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    let available = false
    try { available = getPasswordVault().isAvailable() } catch {}
    return {
      ok: true,
      supported: isChromiumPasswordImportAvailable(),
      available,
      sources: resolvePasswordRoots().map(root => root.name),
    }
  })
  ipcMain.handle('workbench:passwords-import', async (event, browsers) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    if (!isChromiumPasswordImportAvailable()) return { ok: false, error: '仅支持在 Windows 导入 Chrome / Edge 已保存密码' }
    if (passwordImporting) return { ok: false, error: '正在导入密码，请稍候' }
    const allowed = new Map([['chrome', 'Chrome'], ['edge', 'Edge']])
    const wanted = [...new Set((Array.isArray(browsers) ? browsers : [])
      .map(name => allowed.get(String(name ?? '').trim().toLowerCase()))
      .filter(Boolean))]
    passwordImporting = true
    try {
      const roots = resolvePasswordRoots({ browsers: wanted })
      if (roots.length === 0) return { ok: false, error: '未找到 Chrome 或 Edge 的用户数据目录' }
      const result = importPasswordsToVault({
        vault: getPasswordVault(),
        roots,
        dpapi: createPowerShellDpapi(),
      })
      log(`passwords imported: added=${result.added} updated=${result.updated} invalid=${result.invalid} skipped=${result.skipped} scanned=${result.scanned} browsers=${roots.map(root => root.name).join(',')}`)
      notifyRailRefresh('passwords')
      return { ok: true, ...result }
    } catch (error) {
      return { ok: false, error: String(error?.message || error).slice(0, 300) }
    } finally {
      passwordImporting = false
    }
  })
  ipcMain.handle('workbench:passwords-list', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, available: false, error: 'unauthorized', groups: [] }
    try {
      const groups = groupVaultEntries(getPasswordVault().list())
      return { ok: true, available: true, groups, total: groups.reduce((sum, group) => sum + group.count, 0) }
    } catch (error) {
      return { ok: false, available: false, error: String(error?.message || VAULT_UNAVAILABLE_MESSAGE).slice(0, 300), groups: [] }
    }
  })
  ipcMain.handle('workbench:passwords-remove', (event, id) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    if (typeof id !== 'string' || !id.trim()) return { ok: false, error: '无效的密码条目' }
    try {
      const removed = getPasswordVault().remove(id)
      if (!removed) return { ok: false, error: '密码条目不存在' }
      log('password entry removed')
      notifyRailRefresh('passwords')
      return { ok: true }
    } catch (error) {
      return { ok: false, error: String(error?.message || error).slice(0, 300) }
    }
  })
  ipcMain.handle('workbench:passwords-clear', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    try {
      const result = getPasswordVault().clear()
      log(`password vault cleared: removed=${result.removed}`)
      notifyRailRefresh('passwords')
      return { ok: true, ...result }
    } catch (error) {
      return { ok: false, error: String(error?.message || error).slice(0, 300) }
    }
  })
  ipcMain.handle('workbench:dismiss-task', (event, key) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    const result = viewHost.dismissTask(key)
    if (result?.ok) {
      const value = String(key ?? '')
      pausedTasks.delete(value)
      pausedPreviousStatus.delete(value)
      internalActionLimit.clear(value)
    }
    return result
  })
  ipcMain.handle('workbench:dismiss-finished-tasks', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    const keys = selectDismissableTaskKeys(viewHost.listTasks())
    let dismissed = 0
    for (const key of keys) {
      const result = viewHost.dismissTask(key)
      if (!result?.ok) continue
      pausedTasks.delete(key)
      pausedPreviousStatus.delete(key)
      internalActionLimit.clear(key)
      dismissed += 1
    }
    return { ok: true, dismissed, scanned: keys.length }
  })
  ipcMain.handle('workbench:switch-task-tab', (event, key, viewId) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return viewHost.switchTaskTab(key, viewId)
  })
  ipcMain.handle('workbench:promote-task', (event, key) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return viewHost.promoteTaskTab(key, undefined, workspaceStore.get().activeId)
  })
  ipcMain.handle('workbench:stop-task', (event, key) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return viewHost.stopTask(key)
  })
  ipcMain.handle('workbench:pause-task', (event, key, paused) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    if (typeof key !== 'string' || key === '') return { ok: false, error: '无效的任务' }
    const task = viewHost.getTask(key)
    if (!task || task.kind === 'human') return { ok: false, error: '任务不存在' }
    const nextPaused = paused === true
    if (nextPaused) {
      pausedTasks.add(key)
      pausedPreviousStatus.set(key, task.status)
      viewHost.updateTask(key, { paused: true, control: 'human', status: 'waiting-user', latestAction: '用户已暂停' })
      viewHost.setVisibleTask(key)
    } else {
      pausedTasks.delete(key)
      const previousStatus = pausedPreviousStatus.get(key) || 'idle'
      pausedPreviousStatus.delete(key)
      viewHost.updateTask(key, {
        paused: false,
        control: 'agent',
        status: previousStatus === 'waiting-user' ? 'running' : previousStatus,
        latestAction: '用户已继续',
      })
    }
    win?.show()
    win?.focus()
    return { ok: true, paused: nextPaused, task: viewHost.getTask(key) }
  })
  ipcMain.handle('workbench:workspaces', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return { ok: true, ...workspaceSummaries() }
  })
  ipcMain.handle('workbench:workspace-create', (event, name) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    try {
      const item = workspaceStore.create(String(name ?? ''))
      const result = switchWorkspace(item.id)
      return result.ok ? { ok: true, item, ...result } : result
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:workspace-switch', (event, id) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return switchWorkspace(String(id ?? ''))
  })
  ipcMain.handle('workbench:workspace-assign', (event, id) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return assignActiveToWorkspace(String(id ?? ''))
  })
  ipcMain.handle('workbench:workspace-rename', (event, id, name) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    try {
      workspaceStore.rename(String(id ?? ''), String(name ?? ''))
      sendWorkspaceState()
      return { ok: true, ...workspaceSummaries() }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:workspace-remove', (event, id) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return removeWorkspaceById(id)
  })
  ipcMain.handle('workbench:workspaces-clear-empty', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    const counts = new Map()
    for (const task of viewHost.listHumanTabs()) {
      const workspaceId = task.workspaceId || 'default'
      counts.set(workspaceId, (counts.get(workspaceId) || 0) + 1)
    }
    const targets = selectEmptyWorkspaceIds(workspaceStore.get().items, counts)
    let removed = 0
    let failed = 0
    for (const id of targets) {
      const result = removeWorkspaceById(id)
      if (result?.ok) removed += 1
      else failed += 1
    }
    return { ok: true, removed, failed, scanned: targets.length, ...workspaceSummaries() }
  })
  ipcMain.handle('workbench:tab-groups', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return { ok: true, ...tabGroupState() }
  })
  ipcMain.handle('workbench:tab-group-create', (event, name, color) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    try {
      const group = tabGroupStore.create(workspaceStore.get().activeId, String(name ?? ''), String(color ?? ''))
      sendTabGroupsState()
      return { ok: true, group, ...tabGroupState() }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:tab-group-rename', (event, id, name, color) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    try {
      const group = tabGroupStore.rename(String(id ?? ''), String(name ?? ''), color === undefined ? undefined : String(color))
      viewHost.publishTasks()
      sendTabGroupsState()
      return { ok: true, group, ...tabGroupState() }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:tab-group-remove', (event, id) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    const groupId = String(id ?? '')
    const group = tabGroupStore.get(groupId)
    if (!group) return { ok: false, error: '分组不存在' }
    for (const task of viewHost.listHumanTabs()) {
      if (task.groupId === groupId) viewHost.setHumanGroup(task.key, '')
    }
    tabGroupStore.remove(groupId)
    viewHost.publishTasks()
    scheduleHumanTabsSave()
    sendTabGroupsState()
    return { ok: true, ...tabGroupState() }
  })
  ipcMain.handle('workbench:tab-group-assign', (event, groupId) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    const record = viewHost.activeRecord()
    if (!record || record.kind !== 'human') return { ok: false, error: '当前没有可移动的浏览标签' }
    const next = String(groupId ?? '').trim()
    if (next) {
      const group = tabGroupStore.get(next)
      if (!group) return { ok: false, error: '分组不存在' }
      if (group.workspaceId !== (record.workspaceId || 'default')) return { ok: false, error: '分组不属于当前工作区' }
    }
    const result = viewHost.setHumanGroup(record.key, next)
    if (!result.ok) return result
    scheduleHumanTabsSave()
    sendTabGroupsState()
    return { ok: true, ...tabGroupState() }
  })
  ipcMain.handle('workbench:tab-organizer-preview', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    try {
      return previewTabGroups()
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:tab-organizer-apply', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    try {
      return applyTabGroups()
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:tab-organizer-undo', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    try {
      return undoTabGroups()
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:ui-settings', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return { ok: true, settings: uiSettings.get() }
  })
  ipcMain.handle('workbench:ui-setting-set', (event, key, value) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    if (!['selectionEntry', 'aiPanel', 'railVisible', 'verticalTabs', 'deepIndex'].includes(key)) return { ok: false, error: '未知设置' }
    const settings = uiSettings.set(key, value === true)
    if (key === 'deepIndex' && value !== true) historyIndex.scrubText()
    applyUiSettings()
    return { ok: true, settings }
  })
  ipcMain.handle('workbench:deep-index-clear', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return { ok: true, removed: historyIndex.scrubText() }
  })
  ipcMain.handle('workbench:bookmarks-list', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return { ok: true, bookmarks: bookmarkStore.list() }
  })
  ipcMain.handle('workbench:unified-search', async (event, query) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    try {
      return { ok: true, ...(await unifiedSearch(query)) }
    } catch (error) {
      return { ok: false, error: String(error?.message || error), query: '', bookmarks: [], history: [], sessions: [] }
    }
  })
  ipcMain.handle('workbench:history-open', (event, id) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return openContextPanelHistory(id)
  })
  ipcMain.handle('workbench:extensions-preview', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    try {
      const discovery = discoverExtensions()
      if (discovery.roots.length === 0) return { ok: false, error: '未找到 Chrome 或 Edge 的用户配置' }
      return { ok: true, ...discovery, sources: [...new Set(discovery.roots.map(root => root.name.split(' · ')[0]))], report: buildImportReport({ kind: 'extensions', items: discovery.extensions.map(item => ({ ok: item.loadable, label: item.name, reason: item.reason })) }) }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:extensions-load', async (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    try {
      const discovery = discoverExtensions()
      if (discovery.roots.length === 0) return { ok: false, error: '未找到 Chrome 或 Edge 的用户配置' }
      const loadable = discovery.extensions.filter(item => item.loadable)
      if (loadable.length === 0) return { ok: false, error: '没有可加载的扩展' }
      const partitions = new Set(['persist:workbench-default'])
      for (const group of loginProfiles.list().sites ?? []) {
        for (const account of group.accounts ?? []) {
          const key = String(account.profileKey ?? '').replace(/[^A-Za-z0-9_-]/g, '-')
          if (key) partitions.add(`persist:workbench-${key}`)
        }
      }
      const loaded = new Map()
      const skipped = []
      const failed = []
      for (const partition of partitions) {
        const result = await loadBrowserExtensions({
          session: session.fromPartition(partition),
          extensions: discovery.extensions,
        })
        for (const item of result.loaded) loaded.set(item.id || item.path, item)
        skipped.push(...result.skipped.map(item => ({ ...item, partition })))
        failed.push(...result.failed.map(item => ({ ...item, partition })))
      }
      log(`extensions loaded: ok=${loaded.size} skipped=${skipped.length} failed=${failed.length} partitions=${partitions.size}`)
      return { ok: failed.length === 0, loaded: [...loaded.values()], skipped, failed, scanned: discovery.scanned, loadable: loadable.length, partitions: partitions.size }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:bookmarks-import', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    const roots = defaultBrowserRoots()
    if (roots.length === 0) return { ok: false, error: '未找到 Chrome、Edge 或 Firefox 的用户配置' }
    const items = readBrowserBookmarks(roots)
    const result = bookmarkStore.importItems(items)
    syncBookmarkIndex()
    log(`bookmarks imported: ${result.imported}/${items.length}`)
    notifyRailRefresh('bookmarks')
    return { ok: true, ...result, scanned: items.length, sources: roots.map(root => root.name) }
  })
  ipcMain.handle('workbench:bookmarks-open', (event, id) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    const item = bookmarkStore.get(id)
    if (!item) return { ok: false, error: '书签不存在' }
    const humanId = viewHost.createHumanTab({ url: item.url, label: item.title, forceNew: true })
    if (!humanId) return { ok: false, error: '无法打开书签' }
    win?.show()
    win?.focus()
    return { ok: true, id: humanId }
  })
  ipcMain.handle('workbench:bookmarks-remove', (event, id) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    const item = bookmarkStore.get(id)
    if (!item) return { ok: false, error: '书签不存在' }
    try {
      localTrash.add({ type: 'bookmark', name: item.title || item.url, data: { item } })
    } catch (error) {
      return { ok: false, error: `移入回收站失败：${String(error?.message || error)}` }
    }
    const ok = bookmarkStore.remove(id)
    if (ok) syncBookmarkIndex()
    if (ok) notifyRailRefresh('bookmarks')
    if (ok) notifyRailRefresh('trash')
    return ok ? { ok: true } : { ok: false, error: '书签不存在' }
  })
  ipcMain.handle('workbench:bookmarks-clear', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    const trashed = localTrash.addMany(bookmarkStore.list().map(item => ({ type: 'bookmark', name: item.title || item.url, data: { item } })))
    if (trashed.failed > 0) return { ok: false, error: `有 ${trashed.failed} 个书签移入回收站失败，已保留原列表` }
    const result = bookmarkStore.clear()
    syncBookmarkIndex()
    log(`bookmarks cleared: removed=${result.removed}`)
    notifyRailRefresh('bookmarks')
    notifyRailRefresh('trash')
    return { ok: true, ...result }
  })
  ipcMain.handle('workbench:history-import', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    const roots = defaultBrowserRoots()
    if (roots.length === 0) return { ok: false, error: '未找到 Chrome、Edge 或 Firefox 的用户配置' }
    const items = readBrowserHistory(roots, { limit: 1000 })
    let imported = 0
    for (const item of items) {
      if (historyIndex.record(item)) imported += 1
    }
    historyIndex.flush()
    log(`history imported: ${imported}/${items.length}`)
    return { ok: true, imported, scanned: items.length, sources: roots.map(root => root.name) }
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
  ipcMain.handle('workbench:model-options', async (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    try {
      return await sessionModelState()
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:model-select', async (event, payload) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    try {
      return await selectSessionModel(payload)
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  // 模型相关 IPC 同时服务左栏和"模型设置"独立窗口，两边都只读本机状态，不外发。
  const modelUiSender = (event) => {
    if (railView && event.sender === railView.webContents) return true
    if (modelSettingsWindow && event.sender === modelSettingsWindow.webContents) return true
    return false
  }
  const modelPresetsPayload = async ({ force = false } = {}) => {
    const discovery = await currentLocalDiscovery({ force })
    const presets = mergeDiscoveredModels(listModelPresets(), discovery)
    return { ok: true, presets, local: discovery }
  }
  const modelPresetApplyPayload = async (payload) => {
    const presetId = String(payload?.preset ?? payload?.id ?? '').trim()
    const preset = findModelPreset(presetId)
    if (!preset) return { ok: false, error: '未知的模型预设' }
    const discovery = await currentLocalDiscovery()
    const target = discovery.targets.find(item => item.id === preset.discover)
    const models = target?.available && target.models.length > 0 ? target.models : undefined
    const provider = presetToProvider(presetId, { models, route: String(payload?.route ?? '').trim() || undefined })
    return { ok: true, provider }
  }
  const modelTestPayload = async (payload) => {
    const result = await testModelConnection({
      protocol: String(payload?.api ?? 'openai-completions'),
      baseURL: String(payload?.baseURL ?? ''),
      apiKey: String(payload?.apiKey ?? ''),
    })
    return { ok: true, ...result }
  }
  ipcMain.handle('workbench:model-presets', async (event, payload) => {
    if (!modelUiSender(event)) return { ok: false, error: 'unauthorized' }
    try {
      return await modelPresetsPayload({ force: payload?.force === true })
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:model-preset-apply', async (event, payload) => {
    if (!modelUiSender(event)) return { ok: false, error: 'unauthorized' }
    try {
      return await modelPresetApplyPayload(payload)
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:model-test', async (event, payload) => {
    if (!modelUiSender(event)) return { ok: false, error: 'unauthorized' }
    try {
      return await modelTestPayload(payload)
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:data-flow', (event, payload) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    const limit = Number(payload?.limit) || 50
    return { ok: true, records: dataFlowLog.list({ limit }), summary: dataFlowLog.summary() }
  })
  ipcMain.handle('workbench:data-flow-export', async (event, payload) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    const format = String(payload?.format ?? 'json').toLowerCase() === 'csv' ? 'csv' : 'json'
    try {
      const defaultName = `defo-data-flow-${new Date().toISOString().slice(0, 10)}.${format}`
      const result = await dialog.showSaveDialog({
        title: '导出数据去向记录',
        defaultPath: join(app.getPath('downloads'), defaultName),
        filters: format === 'csv'
          ? [{ name: 'CSV 表格', extensions: ['csv'] }]
          : [{ name: 'JSON 文件', extensions: ['json'] }],
      })
      if (result.canceled || !result.filePath) return { ok: false, canceled: true, error: '已取消导出' }
      writeFileSync(result.filePath, dataFlowLog.toText(format), 'utf8')
      return { ok: true, path: result.filePath }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:data-flow-clear', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    const removed = dataFlowLog.clear()
    return { ok: true, removed, summary: dataFlowLog.summary() }
  })
  ipcMain.handle('workbench:about', (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return { ok: true, name: app.getName(), version: APP_VERSION, developer: '览平科技工作室' }
  })
  ipcMain.handle('workbench:rail-toggle', (event) => {
    if (event.sender !== railView.webContents && event.sender !== topbarView.webContents) return { ok: false, error: 'unauthorized' }
    return { ok: true, visible: toggleRailVisibility() }
  })
  ipcMain.handle('workbench:open-artifacts-dir', async (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    try {
      mkdirSync(ARTIFACTS_DIR, { recursive: true })
      const error = await shell.openPath(ARTIFACTS_DIR)
      return error ? { ok: false, error } : { ok: true }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:focus-chat', async (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    if (!rightView || rightView.webContents.isDestroyed()) return { ok: false, error: '对话面板尚未就绪' }
    try {
      if (uiSettings.get().aiPanel === false) {
        uiSettings.set('aiPanel', true)
        applyUiSettings()
      }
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
      return focused ? { ok: true } : { ok: false, error: '对话输入框尚未就绪' }
    } catch (error) {
      return { ok: false, error: String(error?.message || error) }
    }
  })
  ipcMain.handle('workbench:workflow-save-hint', async (event) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return insertIntoChat('请把刚才完成的操作保存为妙招，并告诉我在左栏哪里运行。', '妙招引导')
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
  ipcMain.handle('workbench:human-cancel', (event, id) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    if (!pendingHumans.has(String(id ?? ''))) return { ok: false, error: '该请求已经结束' }
    return cancelHuman(id)
  })
  ipcMain.handle('workbench:export-result', (event, format) => {
    if (event.sender !== railView.webContents) return { ok: false, error: 'unauthorized' }
    return exportResult(format)
  })

  // 所有 IPC 都注册完了，现在才加载左栏与顶栏。
  // 这两个页面在启动时就会调用 model-options / data-flow / workspaces 等接口，
  // 放在注册之前加载会全部撞上 "No handler registered"，界面只能显示空态。
  await railView.webContents.loadFile(RAIL_HTML)
  if (lastResult) railView.webContents.send('workbench:result', lastResult)
  for (const request of pendingHumans.values()) railView.webContents.send('workbench:human', request)
  await findView.webContents.loadFile(FIND_BAR_HTML).catch((error) => {
    log(`find bar load failed: ${String(error)}`)
  })
  findView.setVisible(false)
  await topbarView.webContents.loadFile(TOPBAR_HTML)
  topbarView.webContents.send('workbench:address-state', viewHost.addressState())
  sendWindowState()
  layout()
  recoverApplicationState()
  if (!recoverySnapshotInterval) {
    recoverySnapshotInterval = setInterval(() => { scheduleRecoverySnapshot(0) }, 60_000)
    recoverySnapshotInterval.unref?.()
  }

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
    onBeforeCommand: ({ viewId, method }) => {
      const record = viewHost.getRecord(String(viewId ?? ''))
      if (!record) return ''
      if (pausedTasks.has(record.key)) return '任务已被用户暂停，请在左侧任务列表点击“继续”后再操作'
      const hit = internalActionLimit.hit(record.key, method)
      if (hit.counted && !hit.allowed) return `动作次数已达上限（${internalActionLimit.limit}），请检查进度后新建任务继续`
      return ''
    },
    onApproval: async ({ viewId, category, summary, reason }) => {
      const record = viewHost.getRecord(String(viewId ?? ''))
      let site = ''
      try { site = new URL(String(record?.url ?? '')).hostname } catch {}
      return await requestAgentApproval({
        site,
        category,
        categories: category ? [category] : [],
        tool: 'dsh-browser',
        space: record?.label || record?.key || '',
        summary: summary || '网页操作',
        hardConfirm: true,
        reason: reason || '敏感操作必须人工确认',
      })
    },
  })
  log(`bridge listening at ${bridge.url}`)

  try {
    await startAgentAccess()
  } catch (error) {
    log(`agent bridge failed: ${String(error)}`)
  }

  void startDsh(bridge.url, token)

  if (process.env.DEFO_QA_EVIDENCE === '1' || process.env.DEFO_QA_RAIL === '1' || process.env.DEFO_QA_CRASH === '1') {
    const qaContext = {
      root: ROOT,
      version: APP_VERSION,
      log,
      railView,
      topbarView,
      win,
      viewHost,
      workspaceStore,
      recoverySnapshotFile: RECOVERY_SNAPSHOT_FILE,
      getRecoveryInfo: () => lastRecoveryInfo,
      showContextPanel,
      closeContextPanel,
      getContextPanelWindow: () => contextPanelWindow,
      getRailWidth: () => railWidth,
      setRailWidth: (value) => {
        const next = Number(value)
        if (!Number.isFinite(next)) return
        railWidth = Math.round(next)
        layout()
      },
      getThemeSource: () => nativeTheme.themeSource,
      setThemeSource: (value) => {
        nativeTheme.themeSource = value === 'dark' || value === 'light' ? value : 'system'
        applyThemeBackgrounds()
      },
      createWorkspace: (name) => workspaceStore.create(name),
      switchWorkspace,
      removeWorkspaceById,
      createDemoTab: (url, label) => {
        const id = viewHost.createHumanTab({ url, label, forceNew: true })
        const record = viewHost.getRecord(id)
        if (!record) return ''
        viewHost.setVisibleTask(record.key)
        return record.key
      },
      closeHumanTab: (key) => viewHost.closeHumanTab(key),
      listHumanTabs: () => viewHost.listHumanTabs(),
      // 回归脚本要能造数据、验数据，所以把底层存储和目录都交出去。
      dataPaths: {
        artifactsDir: ARTIFACTS_DIR,
        trailDir: TRAIL_DIR,
        workflowDir: AGENT_WORKFLOW_DIR,
      },
      seedBookmark: (title, url) => {
        const result = bookmarkStore.importItems([{ title, url, source: 'QA' }])
        syncBookmarkIndex()
        notifyRailRefresh('bookmarks')
        return result
      },
      seedWorkflow: (workflow) => {
        const file = join(AGENT_WORKFLOW_DIR, workflowFileName(workflow.name))
        mkdirSync(AGENT_WORKFLOW_DIR, { recursive: true })
        writeFileSync(file, `${JSON.stringify(workflow, null, 2)}\n`, 'utf8')
        notifyRailRefresh('workflows')
        return file
      },
      removeWorkflowFile: (name) => {
        try { unlinkSync(join(AGENT_WORKFLOW_DIR, workflowFileName(name))) } catch {}
      },
      seedToolkit: (item) => {
        const saved = siteLearningStore.save(item)
        notifyRailRefresh('site-toolkits')
        return saved
      },
      removeToolkit: (id) => {
        const removed = siteLearningStore.remove(id)
        notifyRailRefresh('site-toolkits')
        return removed
      },
      planExportToPath: (payload, filePath) => {
        const plans = planExportPlans(payload)
        writeFileSync(filePath, encodePlanFile(plans, { appVersion: APP_VERSION }), 'utf8')
        return { ok: true, count: plans.length, path: filePath }
      },
      planImportFromPath: (filePath, strategy = 'rename') => {
        try {
          const decoded = decodePlanFile(readFileSync(filePath, 'utf8'))
          const plans = planConflictMap(decoded.plans)
          if (!PLAN_CONFLICT_STRATEGIES.includes(strategy)) return { ok: false, error: '冲突处理方式无效' }
          const counts = applyImportedPlans(plans, strategy)
          recordPlanImportAudit(counts)
          notifyRailRefresh('site-toolkits')
          notifyRailRefresh('workflows')
          notifyWorkflowSchedules()
          return { ok: true, ...counts }
        } catch (error) {
          return { ok: false, error: String(error?.message || error) }
        }
      },
      setArtifactMeta: (filePath, payload) => {
        const meta = artifactMeta.set(filePath, payload)
        notifyRailRefresh('artifacts')
        return meta
      },
      getArtifactMeta: (filePath) => artifactMeta.get(filePath),
      setDeepIndex: (value) => {
        const settings = uiSettings.set('deepIndex', value === true)
        if (value !== true) historyIndex.scrubText()
        applyUiSettings()
        return settings
      },
      recordHistory: (entry) => historyIndex.record(entry),
      historyEntry: (url) => historyIndex.entries.find(entry => entry.url === url),
      seedPassword: (entry) => {
        const result = getPasswordVault().upsert([entry])
        notifyRailRefresh('passwords')
        return result
      },
      removePasswordEntry: (id) => {
        try { return getPasswordVault().remove(id) } catch { return undefined }
      },
      ensureAgentTask: (key, label) => {
        viewHost.ensureTask(key, label, 'agent')
        viewHost.publishTasks()
        return key
      },
      dismissAgentTask: (key) => viewHost.dismissTask(key),
      notifyArtifacts: () => {
        notifyRailRefresh('artifacts')
        notifyRailRefresh('trail')
      },
      runFindScenario: async () => {
        let key = ''
        let record
        try {
          const url = 'data:text/html;charset=utf-8,' + encodeURIComponent('<meta charset="utf-8"><p>alpha alpha alpha</p>')
          key = viewHost.createHumanTab({ url, label: 'QA 查找页', forceNew: true })
          record = viewHost.getRecord(key)
          if (!record) return { ok: false, error: '查找页没有创建成功' }
          viewHost.setVisibleTask(record.key)
          const contents = record.view.webContents
          if (contents.isLoading()) {
            await new Promise((resolve) => {
              const timer = setTimeout(resolve, 1500)
              contents.once('did-finish-load', () => { clearTimeout(timer); resolve() })
            })
          }
          if (!showFindBar()) return { ok: false, error: '查找条没有打开' }
          findController.setQuery('alpha')
          let count = ''
          for (let attempt = 0; attempt < 30; attempt += 1) {
            count = String(await findView.webContents.executeJavaScript("document.getElementById('find-count').textContent", true))
            if (count === '1/3') break
            await new Promise(resolve => setTimeout(resolve, 100))
          }
          hideFindBar()
          return { ok: count === '1/3', count }
        } finally {
          if (key) {
            try { viewHost.closeHumanTab(record?.key ?? key) } catch {}
          }
        }
      },
      runDownloadScenario: async () => {
        const server = createServer((req, res) => {
          if (req.url === '/file.txt') {
            res.writeHead(200, { 'content-type': 'text/plain', 'content-disposition': 'attachment; filename="qa-download.txt"' })
            res.end('qa download fixture\n')
            return
          }
          res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
          res.end('<!doctype html><meta charset="utf-8"><a id="dl" href="/file.txt" download>下载测试文件</a>')
        })
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
        let key = ''
        try {
          const port = server.address().port
          key = viewHost.createHumanTab({ url: `http://127.0.0.1:${port}/`, label: 'QA 下载页', forceNew: true })
          const record = viewHost.getRecord(key)
          if (!record) return { ok: false, error: '下载页没有创建成功' }
          viewHost.setVisibleTask(record.key)
          const contents = record.view.webContents
          if (contents.isLoading()) {
            await new Promise((resolve) => {
              const timer = setTimeout(resolve, 1500)
              contents.once('did-finish-load', () => { clearTimeout(timer); resolve() })
            })
          }
          await contents.executeJavaScript("document.getElementById('dl').click()", true)
          let item = null
          for (let attempt = 0; attempt < 50; attempt += 1) {
            item = downloadManager?.snapshot().find(entry => entry.filename === 'qa-download.txt') ?? null
            if (item?.state === 'completed') break
            await new Promise(resolve => setTimeout(resolve, 100))
          }
          await new Promise(resolve => setTimeout(resolve, 300))
          const railCount = String(await railView.webContents.executeJavaScript("document.getElementById('download-count')?.textContent ?? ''", true))
          const path = item ? downloadManager.pathOf(item.id) : ''
          const fileExists = Boolean(path && existsSync(path))
          if (item) downloadManager.remove(item.id)
          if (path && fileExists) { try { unlinkSync(path) } catch {} }
          const ok = item?.state === 'completed' && fileExists && railCount === '1'
          return { ok, state: item?.state ?? 'missing', fileExists, railCount }
        } finally {
          if (key) { try { viewHost.closeHumanTab(viewHost.getRecord(key)?.key ?? key) } catch {} }
          await new Promise(resolve => server.close(resolve))
        }
      },
    }
    void import('../scripts/qa-ui-evidence.mjs')
      .then(({ runUiEvidence }) => runUiEvidence(qaContext))
      .catch((error) => log(`QA evidence failed: ${String(error?.message || error)}`))
    if (process.env.DEFO_QA_RAIL === '1') {
      void import('../scripts/qa-rail-regression.mjs')
        .then(({ runRailRegression }) => runRailRegression(qaContext))
        .catch((error) => log(`QA rail regression failed: ${String(error?.message || error)}`))
    }
    if (process.env.DEFO_QA_CRASH === '1') {
      void import('../scripts/qa-crash-recovery.mjs')
        .then(({ runCrashRecoveryQa }) => runCrashRecoveryQa(qaContext))
        .catch((error) => log(`QA crash recovery failed: ${String(error?.message || error)}`))
    }
  }
}

async function shutdown(code) {
  if (shuttingDown) return
  shuttingDown = true
  failPendingConfirms()
  failPendingAgentApprovals()
  try { clearInterval(recoverySnapshotInterval) } catch {}
  recoverySnapshotInterval = undefined
  try { writeRecoverySnapshot({ cleanExit: true }) } catch {}
  try { clearInterval(dshSessionsTimer) } catch {}
  try { clearInterval(dataFlowTimer) } catch {}
  if (pinpointPending) finishPinpoint(pinpointPending.id, null)
  try { if (humanTabsSaveTimer) { clearTimeout(humanTabsSaveTimer); humanTabsSaveTimer = undefined } if (viewHost) saveHumanTabs(HUMAN_TABS_FILE, humanTabsFromRecords([...viewHost.views.values()], workspaceStore.get().activeId)) } catch {}
  try { historyIndex.close() } catch {}
  try { searchHost?.close() } catch {}
  try { downloadManager?.dispose() } catch {}
  try { closeContextPanel() } catch {}
  try { dshChild?.kill() } catch {}
  try { await stopAgentAccess() } catch {}
  try { await bridge?.close() } catch {}
  try { logStream?.end() } catch {}
  try { clearInterval(instanceHeartbeat); instanceLock.release() } catch {}
  app.exit(code)
}

if (canStart) {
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
    nativeTheme.on('updated', () => applyThemeBackgrounds())
    registerLocalPreviewProtocol()
    watchRailDataDirs()
    createWindow().catch((error) => {
      console.error(redactSensitive(String(error?.stack || error)))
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