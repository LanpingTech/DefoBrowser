import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { closeSync, mkdirSync, openSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, extname, join } from 'node:path'
import { ElectronBrowserProvider } from 'dsh-browser-plus/browser-electron'
import { hardConfirmAction } from './hard-confirm.js'
import { POLICY_LABELS } from './agent-policy.js'
import { SelectorCache } from './selector-cache.js'
import { answerPageQuestion, evaluateStatement } from './page-query.js'
import { KeyedSerialQueue } from './serial-queue.js'
import { withRetry } from './retry-policy.js'
import { restrictFileToCurrentUser } from './secure-file.js'
import { detectPromptInjection, summarizeInjectionReport } from './untrusted-content.js'
import {
  TOOLKIT_ACTIONS,
  buildToolkitSteps,
  checkToolkitRunnable,
  findToolkit,
  inferToolkitSite,
  normalizeToolkitAction,
  normalizeToolkitSite,
  summarizeToolkit,
  toolkitActionCategory,
} from './toolkit-runner.js'

const MAX_BODY = 1024 * 1024
const TOOL_PREFIX = 'external:'
const MAX_SPACES = Math.max(1, Number(process.env.DEFO_AGENT_MAX_SPACES) || 8)
const MAX_TABS_PER_SPACE = Math.max(1, Number(process.env.DEFO_AGENT_MAX_TABS) || 8)
const SPACE_IDLE_TTL_MS = Math.max(60_000, Number(process.env.DEFO_AGENT_SPACE_TTL_MS) || 2 * 60 * 60 * 1000)
const MAX_WORKFLOW_STEPS = 50

function scanInjection(value) {
  let text
  if (typeof value === 'string') text = value
  else {
    try { text = JSON.stringify(value ?? '') } catch { text = String(value ?? '') }
  }
  const report = detectPromptInjection(text)
  return report.detected ? report : undefined
}

function injectionView(report) {
  return {
    detected: true,
    count: report.count,
    categories: (report.categories ?? []).map(category => ({
      id: category.id,
      label: category.label,
      count: category.count,
    })),
    summary: summarizeInjectionReport(report),
  }
}

function attachInjection(value, report, meta) {
  if (!report) return value
  const view = injectionView(report)
  if (meta) {
    meta.injectionCount = view.count
    meta.injectionCategories = view.categories.map(category => category.label)
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value
  return { ...value, injection: view }
}

function attachPageInjection(value, page, meta) {
  if (!page?.injection) return value
  if (meta) {
    meta.injectionCount = page.injection.count
    meta.injectionCategories = (page.injection.categories ?? []).map(category => category.label)
  }
  return { ...value, injection: page.injection }
}
const RECORDABLE_TOOLS = new Set([
  'browser_open',
  'browser_back',
  'browser_forward',
  'browser_reload',
  'browser_click',
  'browser_click_ref',
  'browser_double_click',
  'browser_hover',
  'browser_drag',
  'browser_fill',
  'browser_type',
  'browser_press_key',
  'browser_scroll',
  'browser_select_option',
  'browser_upload_file',
  'browser_download',
  'browser_wait_for',
  'browser_execute',
  'browser_pdf',
  'browser_screenshot',
])

function tokenMatches(actual, expected) {
  if (typeof actual !== 'string' || typeof expected !== 'string') return false
  const a = Buffer.from(actual)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY) {
        reject(new Error('request body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (chunks.length === 0) return resolve({})
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch (error) {
        reject(new Error(`invalid JSON: ${String(error)}`))
      }
    })
    req.on('error', reject)
  })
}

function loopback(req) {
  const address = req.socket.remoteAddress ?? ''
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1'
}

function send(res, status, value) {
  const body = JSON.stringify(value)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  })
  res.end(body)
}

function spaceKeyOf(space) {
  const text = typeof space === 'string' ? space.trim() : ''
  if (!text || text.length > 80) throw new Error('space must be 1-80 characters')
  // encodeURIComponent keeps the task key free of the view host's "::" separator.
  return `${TOOL_PREFIX}${encodeURIComponent(text)}`
}

function assertHttpUrl(value) {
  if (typeof value !== 'string' || value.trim() === '') throw new Error('url is required')
  let parsed
  try { parsed = new URL(value) } catch { throw new Error('url must be a valid HTTP(S) URL') }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('url must use HTTP(S)')
  }
  return parsed.toString()
}

class AgentViewHost {
  constructor(viewHost) {
    this.viewHost = viewHost
    this.handles = new Map()
  }

  createView(key, label) {
    const id = `agent-view:${randomUUID()}`
    this.viewHost.createView(id, key, label ?? '')
    const host = this
    const handle = {
      id,
      sendCommand(method, params) {
        return host.viewHost.sendCommand(id, method, params)
      },
      capture() {
        return host.viewHost.capture(id)
      },
      printToPdf(options) {
        return host.viewHost.printToPdf(id, options)
      },
      readConsole(clear) {
        return Promise.resolve({ messages: host.viewHost.readConsole(id, clear) })
      },
      readNetwork(clear) {
        return Promise.resolve({ requests: host.viewHost.readNetwork(id, clear) })
      },
      clearCookies(filter) {
        return host.viewHost.clearCookies(id, filter)
      },
      setDialogPolicy(policy) {
        return host.viewHost.setDialogPolicy(id, policy)
      },
      clearDialog() {
        return host.viewHost.clearDialog(id)
      },
      async label(value) {
        host.viewHost.setLabel(id, value)
      },
      async snapshotFrames() {
        return host.viewHost.snapshotFrames(id)
      },
      async clickFrame(frameToken, selector) {
        return host.viewHost.clickFrame(id, frameToken, selector)
      },
      async focusWindow() {
        host.viewHost.focus(id)
      },
      download(url, target) {
        return host.viewHost.download(id, url, target)
      },
      async reinstallChrome() {},
    }
    this.handles.set(id, handle)
    return handle
  }

  destroyView(handle) {
    if (!handle) return
    this.handles.delete(handle.id)
    this.viewHost.destroyView(handle.id)
  }

  showView(handle) {
    if (handle) this.viewHost.showById(handle.id)
  }

  isAvailable() {
    return true
  }

  listTasks() {
    return this.viewHost.listTasks()
  }

  getTask(key) {
    return this.viewHost.getTask(key)
  }

  updateTask(key, update) {
    return this.viewHost.updateTask(key, update)
  }

  setTaskTodos(key, todos) {
    this.viewHost.setTaskTodos(key, todos)
  }

  trace(viewId, entry) {
    this.viewHost.trace(viewId, entry)
  }
}

function toolError(error) {
  const message = String(error?.message || error)
  return { error: message.slice(0, 1200) }
}

function createProvider(host, roots) {
  return new ElectronBrowserProvider(host, {
    httpOnly: true,
    snapshotMaxElements: 80,
    contentMaxChars: 100_000,
    readRoots: roots.read,
    writeRoots: roots.write,
  })
}

function sanitizeFilePart(value) {
  return String(value || 'file').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, '-').slice(0, 80) || 'file'
}

function downloadFileName(url) {
  try {
    const parsed = new URL(url)
    const name = sanitizeFilePart(decodeURIComponent(basename(parsed.pathname)))
    if (name !== 'file') return name
  } catch {}
  return `download-${Date.now()}.bin`
}

function reserveDownloadPath(dir, url) {
  const preferred = join(dir, downloadFileName(url))
  const ext = extname(preferred)
  const base = ext ? preferred.slice(0, -ext.length) : preferred
  for (let index = 0; index < 100; index += 1) {
    const candidate = index === 0 ? preferred : `${base}-${index}${ext}`
    try {
      closeSync(openSync(candidate, 'wx'))
      return candidate
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error
    }
  }
  return join(dir, `download-${Date.now()}-${randomUUID().slice(0, 8)}${ext}`)
}

function siteOfUrl(url) {
  const text = String(url ?? '')
  // 只认 http/https：新建空间时的错误页（chrome-error://…）不能当成站点。
  if (!/^https?:\/\//i.test(text)) return ''
  try { return new URL(text).hostname.toLowerCase() } catch { return '' }
}

// 读标签失败不应该让工具包整体不可用，退化成“当前站点未知”。
async function listSessionTabs(provider, session) {
  try {
    const tabs = await provider.listTabs(session)
    return Array.isArray(tabs) ? tabs : []
  } catch {
    return []
  }
}

function memoryFile(dir, site) {
  return join(dir, `${sanitizeFilePart(site || 'unknown')}.json`)
}

function readSiteMemory(dir, site) {
  if (!site) return []
  try {
    const value = JSON.parse(readFileSync(memoryFile(dir, site), 'utf8'))
    return Array.isArray(value?.notes) ? value.notes.filter(note => note && typeof note.text === 'string') : []
  } catch {
    return []
  }
}

function writeSiteMemory(dir, site, notes) {
  mkdirSync(dir, { recursive: true })
  writeFileSync(memoryFile(dir, site), `${JSON.stringify({ version: 1, site, notes }, null, 2)}\n`)
}

function withSiteMemory(state, snapshot) {
  const site = siteOfUrl(snapshot?.url)
  const notes = readSiteMemory(state.memoryDir, site)
  if (notes.length === 0) return snapshot
  return { ...snapshot, siteMemory: notes.slice(-5).map(note => note.text) }
}

function workflowPath(dir, name) {
  return join(dir, `${sanitizeFilePart(name)}.json`)
}

function readWorkflow(dir, name) {
  try {
    const value = JSON.parse(readFileSync(workflowPath(dir, name), 'utf8'))
    if (!value || !Array.isArray(value.steps)) return undefined
    return value
  } catch {
    return undefined
  }
}

function listWorkflows(dir) {
  let files = []
  try { files = readdirSync(dir).filter(file => file.endsWith('.json')) } catch {}
  const items = []
  for (const file of files) {
    try {
      const value = JSON.parse(readFileSync(join(dir, file), 'utf8'))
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

function applyWorkflowParams(value, params) {
  if (typeof value === 'string') {
    return value.replace(/\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g, (match, key) => {
      const replacement = params?.[key]
      return replacement === undefined || replacement === null ? match : String(replacement)
    })
  }
  if (Array.isArray(value)) return value.map(item => applyWorkflowParams(item, params))
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, applyWorkflowParams(item, params)]))
  }
  return value
}

function recordWorkflowStep(state, body) {
  if (!RECORDABLE_TOOLS.has(body.tool)) {
    if (body.tool === 'browser_batch' && Array.isArray(body.args?.steps)) {
      for (const step of body.args.steps) {
        if (step && RECORDABLE_TOOLS.has(step.tool)) {
          state.history.push({ tool: step.tool, args: applyWorkflowParams(step.args ?? {}, {}) })
        }
      }
    }
    return
  }
  let tool = body.tool
  let args = { ...(body.args ?? {}) }
  if (tool === 'browser_click_ref') {
    const element = state.lastSnapshot?.elements?.find(item => Number(item.ref) === Number(args.ref))
    const selector = element?.selector || element?.loc || ''
    if (!selector || typeof selector !== 'string' || selector.startsWith('ref=')) return
    tool = 'browser_click'
    args = { selector }
  }
  if (tool === 'browser_open') delete args.newTab
  state.history.push({ tool, args })
  if (state.history.length > 80) state.history.splice(0, state.history.length - 80)
}

function elementKey(element) {
  return `${element.kind}\u001f${element.loc ?? ''}\u001f${element.label ?? ''}`
}

function rememberSnapshot(state, snapshot) {
  state.lastSnapshot = {
    snapshotId: snapshot.snapshotId,
    url: snapshot.url,
    title: snapshot.title,
    elements: snapshot.elements,
  }
}

function diffSnapshot(previous, current) {
  const previousElements = new Map(previous.elements.map(element => [elementKey(element), element]))
  const currentElements = new Map(current.elements.map(element => [elementKey(element), element]))
  const added = []
  const changed = []
  const removed = []
  for (const [key, element] of currentElements) {
    const old = previousElements.get(key)
    if (!old) {
      added.push(element)
      continue
    }
    if (Math.abs((old.x ?? 0) - (element.x ?? 0)) > 1 || Math.abs((old.y ?? 0) - (element.y ?? 0)) > 1) {
      changed.push({ ...element, previousRef: old.ref })
    }
  }
  for (const [key, element] of previousElements) {
    if (currentElements.has(key)) continue
    removed.push({
      ref: element.ref,
      kind: element.kind,
      label: element.label,
      loc: element.loc,
    })
  }
  return {
    added,
    changed,
    removed,
    unchanged: currentElements.size - added.length - changed.length,
  }
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function waitForCondition(state, input) {
  const { provider, session } = state
  const timeoutMs = Math.max(250, Math.min(Number(input.timeoutMs) || 15_000, 120_000))
  const intervalMs = 250
  const deadline = Date.now() + timeoutMs
  const kind = String(input.kind ?? '').toLocaleLowerCase()

  if (kind === 'delay' || (kind === '' && typeof input.ms === 'number' && input.selector === undefined)) {
    const ms = Math.max(0, Math.min(Number(input.ms) || 0, 60_000))
    await sleep(ms)
    return { waitedMs: ms }
  }

  if (kind === 'url' || (kind === '' && (input.urlContains !== undefined || input.url !== undefined))) {
    const wanted = String(input.urlContains ?? input.url ?? '')
    if (!wanted) throw new Error('browser_wait_for: url or urlContains is required')
    const exact = input.match === 'exact'
    let lastUrl = ''
    while (Date.now() < deadline) {
      const tabs = await provider.listTabs(session)
      const active = tabs.find(tab => tab.active) ?? tabs[0]
      lastUrl = String(active?.url ?? '')
      const hit = exact ? lastUrl === wanted : lastUrl.includes(wanted)
      if (hit) return { matched: true, url: lastUrl }
      await sleep(intervalMs)
    }
    throw new Error(`browser_wait_for: url did not become ${exact ? '' : '*'}${wanted}* (last: ${lastUrl})`)
  }

  if (kind === 'function' || typeof input.expression === 'string' || typeof input.script === 'string') {
    const expression = input.script !== undefined
      ? String(input.script)
      : `return Boolean((${String(input.expression ?? 'true')}))`
    let lastError = ''
    while (Date.now() < deadline) {
      const result = await provider.execute(session, { script: expression, timeoutMs: 5000 }).catch((error) => {
        lastError = String(error?.message || error)
        return undefined
      })
      if (result?.ok === false) lastError = result.exception ?? 'evaluate failed'
      if (result?.ok === true && result.value) return { matched: true, value: result.value }
      await sleep(intervalMs)
    }
    throw new Error(`browser_wait_for: function did not become truthy${lastError ? ` (${lastError})` : ''}`)
  }

  return await provider.waitForElement(session, { ...input, timeoutMs })
}

async function assertCondition(state, input) {
  const timeoutMs = Math.max(0, Math.min(Number(input.timeoutMs) || 3000, 30_000))
  const deadline = Date.now() + timeoutMs
  const mode = input.mode === 'equals' ? 'equals' : 'contains'
  if (input.urlContains === undefined && input.expression === undefined && input.script === undefined && !input.selector) {
    throw new Error('browser_assert: selector, urlContains or expression is required')
  }
  let last = ''
  while (true) {
    try {
      if (input.urlContains !== undefined) {
        const tabs = await state.provider.listTabs(state.session)
        const active = tabs.find(tab => tab.active) ?? tabs[0]
        const actual = String(active?.url ?? '')
        if (actual.includes(String(input.urlContains))) return { ok: true, matched: true, actual }
        last = `url=${actual}`
      } else if (input.expression !== undefined || input.script !== undefined) {
        const script = input.script !== undefined ? String(input.script) : `return Boolean((${String(input.expression)}))`
        const result = await state.provider.execute(state.session, { script, timeoutMs: 5000 })
        if (!result.ok) {
          last = result.exception ?? 'evaluate failed'
        } else if (result.value) {
          return { ok: true, matched: true, actual: result.value }
        } else {
          last = 'expression is falsy'
        }
      } else {
        const selector = String(input.selector)
        const script = `(() => {
          const el = document.querySelector(${JSON.stringify(selector)})
          if (!el) return { found: false }
          const rect = el.getBoundingClientRect()
          const style = getComputedStyle(el)
          return {
            found: true,
            visible: rect.width >= 4 && rect.height >= 4 && style.visibility !== 'hidden' && style.display !== 'none',
            text: String(el.innerText ?? el.textContent ?? '').replace(/\\s+/g, ' ').trim().slice(0, 2000),
            value: 'value' in el ? String(el.value ?? '') : undefined,
          }
        })()`
        const result = await state.provider.execute(state.session, { script, timeoutMs: 5000 })
        if (!result.ok) {
          last = result.exception ?? 'evaluate failed'
        } else {
          const actual = result.value ?? { found: false }
          let pass = actual.found === true
          const wantedState = input.state
          if (wantedState === 'exists') pass = actual.found === true
          else if (wantedState === 'visible') pass = actual.found === true && actual.visible === true
          else if (wantedState === 'hidden') pass = actual.found !== true || actual.visible !== true
          else if (wantedState === 'detached') pass = actual.found !== true
          else if (input.text !== undefined || input.textContains !== undefined || input.value !== undefined) pass = actual.found === true
          if (input.text !== undefined || input.textContains !== undefined) {
            const wanted = String(input.text ?? input.textContains)
            const text = String(actual.text ?? '')
            pass = pass && (mode === 'equals' ? text === wanted : text.includes(wanted))
          }
          if (input.value !== undefined) {
            const wanted = String(input.value)
            const value = String(actual.value ?? '')
            pass = pass && (mode === 'equals' ? value === wanted : value.includes(wanted))
          }
          if (pass) return { ok: true, matched: true, actual, selector }
          last = JSON.stringify(actual)
        }
      }
    } catch (error) {
      last = String(error?.message || error)
    }
    if (Date.now() >= deadline) throw new Error(`browser_assert failed after ${timeoutMs}ms: ${last}`)
    await sleep(250)
  }
}

async function selectOption(state, input) {
  const selector = await resolveSelectSelector(state, input)
  const payload = {
    selector,
    value: input.value,
    label: input.label,
    index: input.index,
    values: Array.isArray(input.values) ? input.values : undefined,
  }
  const script = `(() => {
    const opts = ${JSON.stringify(payload)}
    const select = document.querySelector(opts.selector)
    if (!select) return { ok: false, error: 'select not found: ' + opts.selector }
    if (!(select instanceof HTMLSelectElement)) return { ok: false, error: 'element is not a native select: ' + opts.selector }
    const options = [...select.options]
    let chosen = []
    if (Array.isArray(opts.values)) {
      chosen = options.filter(option => opts.values.includes(option.value) || opts.values.includes(option.text))
    } else if (typeof opts.value === 'string') {
      chosen = options.filter(option => option.value === opts.value)
      if (chosen.length === 0) chosen = options.filter(option => option.text === opts.value)
    } else if (typeof opts.label === 'string') {
      chosen = options.filter(option => option.text === opts.label)
    } else if (Number.isInteger(opts.index)) {
      const option = options[opts.index]
      if (option) chosen = [option]
    }
    if (chosen.length === 0) return { ok: false, error: 'no option matched' }
    if (!select.multiple && chosen.length > 1) chosen = [chosen[0]]
    for (const option of options) option.selected = chosen.includes(option)
    select.dispatchEvent(new Event('input', { bubbles: true }))
    select.dispatchEvent(new Event('change', { bubbles: true }))
    return {
      ok: true,
      values: chosen.map(option => option.value),
      labels: chosen.map(option => option.text),
    }
  })()`
  const result = await state.provider.execute(state.session, { script })
  if (!result.ok) throw new Error(result.exception ?? 'select failed')
  if (!result.value?.ok) throw new Error(result.value?.error ?? 'select failed')
  return result.value
}

function checkpointFile(dir, key) {
  return join(String(dir ?? ''), `${createHash('sha1').update(String(key ?? '')).digest('hex')}.json`)
}

function loadStateCheckpoint(dir, key) {
  if (!dir || !key) return null
  try {
    const value = JSON.parse(readFileSync(checkpointFile(dir, key), 'utf8'))
    if (!value || value.key !== key || !Array.isArray(value.history)) return null
    return value
  } catch {
    return null
  }
}

function saveStateCheckpoint(state) {
  if (!state?.checkpointDir || !state.key) return
  const history = Array.isArray(state.history) ? state.history.slice(-50) : []
  let url = ''
  try {
    const task = state.host?.getTask?.(state.key)
    if (task && typeof task.url === 'string' && /^https?:\/\//i.test(task.url)) url = task.url
  } catch {}
  if (!url) {
    const lastOpen = [...history].reverse().find(step => step.tool === 'browser_open' && /^https?:\/\//i.test(String(step.args?.url ?? '')))
    url = lastOpen ? String(lastOpen.args.url) : ''
  }
  try {
    mkdirSync(state.checkpointDir, { recursive: true })
    writeFileSync(checkpointFile(state.checkpointDir, state.key), `${JSON.stringify({
      version: 1,
      key: state.key,
      label: state.label,
      updatedAt: new Date().toISOString(),
      url,
      history,
    }, null, 2)}\n`)
  } catch {}
}

const ACTION_CATEGORIES = {
  browser_snapshot: 'read',
  browser_content: 'read',
  browser_screenshot: 'read',
  browser_pdf: 'read',
  browser_console: 'read',
  browser_network: 'read',
  browser_list_tabs: 'read',
  browser_list_tasks: 'read',
  browser_assert: 'read',
  browser_wait_for: 'read',
  browser_ai_query: 'read',
  browser_ai_assert: 'read',
  browser_memory: 'read',
  browser_workflow: 'execute',
  browser_handoff: 'interact',
  browser_open: 'navigate',
  browser_back: 'navigate',
  browser_forward: 'navigate',
  browser_reload: 'navigate',
  browser_stop: 'navigate',
  browser_switch_tab: 'navigate',
  browser_close_tab: 'navigate',
  browser_checkpoint: 'read',
  browser_click: 'interact',
  browser_click_ref: 'interact',
  browser_double_click: 'interact',
  browser_hover: 'interact',
  browser_drag: 'interact',
  browser_fill: 'interact',
  browser_type: 'interact',
  browser_press_key: 'interact',
  browser_scroll: 'interact',
  browser_select_option: 'interact',
  browser_dialog: 'interact',
  browser_execute: 'execute',
  browser_download: 'download',
  browser_upload_file: 'upload',
}

export function actionCategory(tool) {
  return ACTION_CATEGORIES[String(tool ?? '')] ?? ''
}

function batchCategories(args) {
  const steps = Array.isArray(args?.steps) ? args.steps : []
  const categories = steps.flatMap(step => toolCategories(step?.tool, step?.args))
  return [...new Set(categories)]
}

function usesScript(args) {
  return Boolean(args) && (args.expression !== undefined || args.script !== undefined)
}

export function toolCategories(tool, args) {
  if (tool === 'browser_toolkit') return [toolkitActionCategory(args?.action)]
  if (tool === 'browser_batch') return batchCategories(args)
  if (tool === 'browser_assert') return usesScript(args) ? ['execute'] : ['read']
  if (tool === 'browser_wait_for') {
    const functionWait = String(args?.kind ?? '').toLowerCase() === 'function'
    return functionWait || usesScript(args) ? ['execute'] : ['read']
  }
  const category = actionCategory(tool)
  return category ? [category] : []
}

function needsApproval(tool, args) {
  const categories = toolCategories(tool, args)
  return categories.some(category => category === 'execute' || category === 'download' || category === 'upload')
}

function approvalSummary(tool, args) {
  if (tool === 'browser_execute') return `执行脚本：${String(args?.script ?? '').replace(/\s+/g, ' ').slice(0, 120)}`
  if (tool === 'browser_assert' && typeof args?.expression === 'string') return `执行断言脚本：${args.expression.replace(/\s+/g, ' ').slice(0, 120)}`
  if (tool === 'browser_wait_for' && typeof args?.expression === 'string') return `执行等待脚本：${args.expression.replace(/\s+/g, ' ').slice(0, 120)}`
  if (tool === 'browser_upload_file') return `上传文件：${basename(String(args?.filePath ?? 'file'))}`
  if (tool === 'browser_download') {
    try { return `下载文件：${new URL(String(args?.url ?? '')).hostname}` } catch { return '下载文件' }
  }
  if (tool === 'browser_batch') {
    const labels = toolCategories(tool, args).map(category => POLICY_LABELS[category] ?? category)
    return `批量操作：${labels.join('；') || '网页操作'}`
  }
  if (tool === 'browser_toolkit') {
    const action = normalizeToolkitAction(args?.action)
    const label = POLICY_LABELS[toolkitActionCategory(action)] ?? '站点工具包'
    const name = String(args?.name ?? args?.id ?? '').trim()
    return name ? `${label}：${name}` : `${label}（${action || '未知动作'}）`
  }
  const category = toolCategories(tool, args)[0] ?? actionCategory(tool)
  return category ? `${POLICY_LABELS[category] ?? '网页操作'}：${tool}` : String(tool)
}

async function approvalSite(state, tool, args) {
  if (tool === 'browser_download' || tool === 'browser_open') {
    try { return new URL(String(args?.url ?? '')).hostname } catch {}
  }
  try {
    const tabs = await state.provider.listTabs(state.session)
    const active = tabs.find(tab => tab.active) ?? tabs[0]
    return siteOfUrl(active?.url)
  } catch {
    return ''
  }
}

export async function authorizeToolCall(state, tool, input, meta) {
  const categories = toolCategories(tool, input)
  if (categories.length === 0) return { site: '', categories, decision: 'allow' }
  const site = await approvalSite(state, tool, input)
  const label = tool === 'browser_click_ref'
    ? String(state.lastSnapshot?.elements?.find(item => Number(item.ref) === Number(input?.ref))?.label ?? '')
    : ''
  const hard = hardConfirmAction(tool, input, categories, label)
  let decision = 'allow'
  if (typeof state.onAuthorize === 'function') {
    for (const category of categories) {
      const next = await state.onAuthorize({
        site,
        category,
        tool,
        space: state.label,
        summary: approvalSummary(tool, input),
      })
      if (next === 'block') {
        if (meta) {
          meta.site = site
          meta.category = categories.join(',')
          meta.policy = 'block'
        }
        throw new Error(`站点策略禁止：${POLICY_LABELS[category] ?? category}`)
      }
      if (next === 'ask') decision = 'ask'
    }
  } else if (needsApproval(tool, input)) {
    decision = 'ask'
  }
  if (hard.required) decision = 'ask'
  if (decision === 'ask') {
    if (typeof state.onApproval !== 'function') throw new Error('需要人工确认，但审批通道不可用')
    const allowed = await state.onApproval({
      site,
      tool,
      space: state.label,
      summary: hard.required ? `${hard.reason}：${approvalSummary(tool, input)}` : approvalSummary(tool, input),
      category: categories[0],
      categories,
      hardConfirm: hard.required,
      ...(hard.reason ? { reason: hard.reason } : {}),
    })
    if (allowed !== true) {
      if (meta) meta.policy = 'ask-denied'
      throw new Error('用户拒绝了该操作')
    }
    if (meta) meta.policy = 'ask-allowed'
  } else if (meta) {
    meta.policy = decision
  }
  if (meta) {
    meta.site = site
    meta.category = categories.join(',')
    if (hard.required) meta.hardConfirm = true
  }
  return { site, categories, decision }
}

const ROLE_CANDIDATES = {
  button: 'button, input[type="button"], input[type="submit"], input[type="reset"], [role="button"]',
  link: 'a[href], [role="link"]',
  textbox: 'input:not([type]), input[type="text"], input[type="email"], input[type="password"], input[type="search"], input[type="tel"], input[type="url"], textarea, [contenteditable="true"], [role="textbox"]',
  searchbox: 'input[type="search"], [role="searchbox"]',
  checkbox: 'input[type="checkbox"], [role="checkbox"]',
  radio: 'input[type="radio"], [role="radio"]',
  combobox: 'select, [role="combobox"]',
  option: 'option, [role="option"]',
  heading: 'h1, h2, h3, h4, h5, h6, [role="heading"]',
  img: 'img, [role="img"]',
  tab: '[role="tab"]',
  menuitem: '[role="menuitem"]',
  dialog: 'dialog, [role="dialog"]',
  switch: '[role="switch"]',
  slider: 'input[type="range"], [role="slider"]',
}

function extractLocator(input) {
  if (typeof input?.role === 'string' && input.role.trim()) {
    return { role: input.role.trim().toLowerCase(), name: String(input.name ?? input.text ?? '').trim() }
  }
  const locator = typeof input?.locator === 'string' ? input.locator.trim() : ''
  if (locator) {
    const roleMatch = locator.match(/^role\s*=\s*([a-z-]+)\s*(?:\[\s*name\s*=\s*["']?([^"'\]]*)["']?\s*\])?$/i)
    if (roleMatch) return { role: roleMatch[1].toLowerCase(), name: String(roleMatch[2] ?? input.name ?? '').trim() }
    if (/^text\s*=/i.test(locator)) return { text: locator.replace(/^text\s*=/i, '') }
    if (/^css\s*=/i.test(locator)) return { selector: locator.replace(/^css\s*=/i, '') }
    if (/^[#.\[]/.test(locator) || locator.includes('>')) return { selector: locator }
    return { text: locator }
  }
  if (typeof input?.text === 'string' && input.text.trim()) return { text: input.text }
  if (typeof input?.selector === 'string' && input.selector.trim()) return { selector: input.selector }
  return null
}

async function resolveRoleTarget(state, role, name = '') {
  const key = String(role ?? '').trim().toLowerCase()
  const selector = ROLE_CANDIDATES[key]
  if (!selector) throw new Error(`browser: unsupported role "${role}"`)
  const script = `/*defo-internal*/ (async () => {
    const roleLabel = ${JSON.stringify(key)};
    const wanted = ${JSON.stringify(String(name ?? '').trim().toLowerCase())};
    const candidates = [...document.querySelectorAll(${JSON.stringify(selector)})];
    const clean = (value) => String(value ?? '').replace(/\\s+/g, ' ').trim();
    const nameOf = (el) => {
      const aria = clean(el.getAttribute('aria-label'));
      if (aria) return aria;
      const labelledby = el.getAttribute('aria-labelledby');
      if (labelledby) {
        const text = labelledby.split(/\\s+/).map(id => document.getElementById(id)?.textContent ?? '').join(' ');
        if (clean(text)) return clean(text);
      }
      if (el.labels && el.labels.length) {
        const text = [...el.labels].map(label => label.textContent ?? '').join(' ');
        if (clean(text)) return clean(text);
      }
      const placeholder = clean(el.getAttribute('placeholder'));
      if (placeholder) return placeholder;
      const title = clean(el.getAttribute('title'));
      if (title) return title;
      if (el.tagName === 'INPUT' && ['button', 'submit', 'reset'].includes(el.type)) return clean(el.value);
      return clean(el.innerText ?? el.textContent ?? el.value ?? '');
    };
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width >= 4 && r.height >= 4 && cs.visibility !== 'hidden' && cs.display !== 'none';
    };
    const enabled = (el) => !el.disabled
      && el.getAttribute('aria-disabled') !== 'true'
      && !el.closest('[aria-disabled="true"]')
      && !el.closest('fieldset[disabled]');
    const named = wanted ? candidates.filter(el => nameOf(el).toLowerCase().includes(wanted)) : candidates;
    if (named.length === 0) return { ok: false, reason: 'no visible element with role ' + roleLabel + (wanted ? ' and name containing "' + wanted + '"' : '') };
    const usable = named.filter(el => visible(el) && enabled(el));
    if (usable.length === 0) return { ok: false, reason: named.some(visible) ? 'the matched element is disabled' : 'the matched element is hidden' };
    const el = usable[0];
    el.scrollIntoView({ block: 'center', inline: 'nearest' });
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const first = el.getBoundingClientRect();
    await new Promise(resolve => setTimeout(resolve, 60));
    const second = el.getBoundingClientRect();
    if (Math.abs(first.left - second.left) > 0.5 || Math.abs(first.top - second.top) > 0.5
      || Math.abs(first.width - second.width) > 0.5 || Math.abs(first.height - second.height) > 0.5) {
      return { ok: false, reason: 'the matched element is moving' };
    }
    let stableSelector = '';
    if (el.id) {
      stableSelector = '#' + CSS.escape(el.id);
    } else {
      const path = [];
      let node = el;
      while (node && node.nodeType === 1 && path.length < 6) {
        let part = node.tagName.toLowerCase();
        const nameAttr = node.getAttribute('name');
        if (nameAttr) {
          part += '[name=' + JSON.stringify(nameAttr) + ']';
          path.unshift(part);
          break;
        }
        const parent = node.parentElement;
        if (parent) {
          const siblings = [...parent.children].filter(item => item.tagName === node.tagName);
          if (siblings.length > 1) part += ':nth-of-type(' + (siblings.indexOf(node) + 1) + ')';
        }
        path.unshift(part);
        node = parent;
      }
      stableSelector = path.join(' > ');
    }
    return { ok: true, selector: stableSelector, matched: nameOf(el).slice(0, 100) };
  })()`
  const result = await state.provider.execute(state.session, { script, timeoutMs: 6000 })
  if (!result?.ok) throw new Error(`browser: role lookup failed: ${result?.exception ?? 'unknown error'}`)
  return result.value
}

async function checkSelectorActionability(state, selector) {
  const script = `/*defo-internal*/ (async () => {
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width >= 4 && r.height >= 4 && cs.visibility !== 'hidden' && cs.display !== 'none';
    };
    const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find(visible);
    if (!el) return { ok: false, reason: 'no visible element matches selector' };
    if (el.disabled || el.getAttribute('aria-disabled') === 'true' || el.closest('[aria-disabled="true"]') || el.closest('fieldset[disabled]')) {
      return { ok: false, reason: 'the matched element is disabled' };
    }
    el.scrollIntoView({ block: 'center', inline: 'nearest' });
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const first = el.getBoundingClientRect();
    await new Promise(resolve => setTimeout(resolve, 60));
    const second = el.getBoundingClientRect();
    if (Math.abs(first.left - second.left) > 0.5 || Math.abs(first.top - second.top) > 0.5
      || Math.abs(first.width - second.width) > 0.5 || Math.abs(first.height - second.height) > 0.5) {
      return { ok: false, reason: 'the matched element is moving' };
    }
    const label = String(el.getAttribute('aria-label') || el.innerText || el.value || '').replace(/\\s+/g, ' ').trim().slice(0, 120);
    return { ok: true, label, tag: el.tagName };
  })()`
  const result = await state.provider.execute(state.session, { script, timeoutMs: 6000 })
  if (!result?.ok) throw new Error(`browser: actionability check failed: ${result?.exception ?? 'unknown error'}`)
  return result.value
}

async function activeSite(state) {
  try {
    const tabs = await state.provider.listTabs(state.session)
    const active = tabs.find(tab => tab.active) ?? tabs[0]
    return new URL(String(active?.url ?? '')).hostname
  } catch {
    return ''
  }
}

async function resolveLabelTarget(state, label) {
  const wanted = String(label ?? '').trim()
  if (!wanted) return { ok: false, reason: 'empty cached label' }
  const script = `/*defo-internal*/ (() => {
    const wanted = ${JSON.stringify(wanted)}.toLowerCase();
    const clean = (value) => String(value ?? '').replace(/\\s+/g, ' ').trim();
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width >= 4 && r.height >= 4 && cs.visibility !== 'hidden' && cs.display !== 'none';
    };
    const enabled = (el) => !el.disabled
      && el.getAttribute('aria-disabled') !== 'true'
      && !el.closest('[aria-disabled="true"]')
      && !el.closest('fieldset[disabled]');
    let best = null;
    for (const el of document.querySelectorAll('a, button, input, select, textarea, [role], summary, [onclick]')) {
      if (!visible(el) || !enabled(el)) continue;
      const aria = clean(el.getAttribute('aria-label'));
      const text = clean(el.innerText ?? el.textContent ?? '');
      const value = clean(el.value);
      const labels = [aria, text, value].filter(Boolean);
      if (!labels.some(candidate => candidate.toLowerCase().includes(wanted))) continue;
      const labelText = aria || text || value;
      let depth = 0;
      for (let node = el; node !== null; node = node.parentElement) depth += 1;
      if (best === null || labelText.length < best.label.length
        || (labelText.length === best.label.length && depth > best.depth)) {
        best = { el, label: labelText, depth };
      }
    }
    if (best === null) return { ok: false, reason: 'no visible element matches the cached label' };
    const el = best.el;
    let selector = '';
    if (el.id) {
      selector = '#' + CSS.escape(el.id);
    } else {
      const path = [];
      let node = el;
      while (node && node.nodeType === 1 && path.length < 6) {
        let part = node.tagName.toLowerCase();
        const nameAttr = node.getAttribute('name');
        if (nameAttr) {
          part += '[name=' + JSON.stringify(nameAttr) + ']';
          path.unshift(part);
          break;
        }
        const parent = node.parentElement;
        if (parent) {
          const siblings = [...parent.children].filter(item => item.tagName === node.tagName);
          if (siblings.length > 1) part += ':nth-of-type(' + (siblings.indexOf(node) + 1) + ')';
        }
        path.unshift(part);
        node = parent;
      }
      selector = path.join(' > ');
    }
    return { ok: true, selector, matched: best.label.slice(0, 100) };
  })()`
  const result = await state.provider.execute(state.session, { script, timeoutMs: 5000 })
  if (!result?.ok) return { ok: false, reason: result?.exception ?? 'label lookup failed' }
  return result.value ?? { ok: false }
}

function locatorCacheKey(locator) {
  if (!locator) return ''
  if (locator.selector) return String(locator.selector)
  if (locator.role) {
    return `role=${locator.role}${locator.name ? `[name=${locator.name}]` : ''}`
  }
  if (locator.text !== undefined) return `text=${locator.text}`
  return ''
}

function raceWithNull(promise, timeoutMs) {
  return new Promise((resolve) => {
    let settled = false
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true
        resolve(null)
      }
    }, timeoutMs)
    Promise.resolve(promise).then((value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(value)
    }).catch(() => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(null)
    })
  })
}

async function tryCachedLocator(state, locator) {
  if (!state.selectorCache || !locator) return null
  const key = locatorCacheKey(locator)
  if (!key) return null
  const site = await activeSite(state)
  if (!site) return null
  const cached = state.selectorCache.get(site, key)
  if (!cached) return null
  if (cached.selector) {
    try {
      const checked = await checkSelectorActionability(state, cached.selector)
      if (checked?.ok) {
        return {
          ok: true,
          selector: cached.selector,
          label: cached.label ?? checked.label ?? '',
          ...(cached.point ? { point: cached.point } : {}),
        }
      }
    } catch {}
  }
  if (cached.label) {
    const healed = await resolveLabelTarget(state, cached.label)
    if (healed?.ok) {
      state.selectorCache.set(site, key, { label: cached.label, selector: healed.selector })
      return {
        ok: true,
        selector: healed.selector,
        label: cached.label,
        ...(cached.point ? { point: cached.point } : {}),
      }
    }
  }
  return null
}

async function capturePinpointShot(state) {
  const screenshotPath = join(state.artifactDir, `pinpoint-${Date.now()}-${randomUUID().slice(0, 8)}.png`)
  let shot
  try {
    shot = await state.provider.screenshot(state.session, { savePath: screenshotPath })
  } catch {}
  let viewport = { width: 0, height: 0 }
  try {
    const result = await state.provider.execute(state.session, {
      script: '/*defo-internal*/ ({ width: window.innerWidth, height: window.innerHeight })',
      timeoutMs: 3000,
    })
    if (result?.ok && Number.isFinite(result.value?.width) && Number.isFinite(result.value?.height)) {
      viewport = { width: result.value.width, height: result.value.height }
    }
  } catch {}
  return {
    image: typeof shot?.dataUrl === 'string' ? shot.dataUrl : '',
    screenshotPath: typeof shot?.path === 'string' ? shot.path : '',
    viewport,
  }
}

async function resolvePointElement(state, point) {
  const x = Number(point?.x)
  const y = Number(point?.y)
  if (!Number.isFinite(x) || !Number.isFinite(y)) return { ok: false, reason: '指认坐标无效' }
  const script = `/*defo-internal*/ (() => {
    const x = ${JSON.stringify(x)};
    const y = ${JSON.stringify(y)};
    let el = document.elementFromPoint(x, y);
    if (!el) return { ok: false, reason: '该位置没有页面元素' };
    const interactive = el.closest('a,button,input,select,textarea,label,summary,[role="button"],[role="link"],[role="textbox"],[role="combobox"],[role="checkbox"],[role="switch"],[contenteditable="true"],[onclick]');
    if (interactive) el = interactive;
    if (el.tagName === 'LABEL' && el.control) el = el.control;
    if (el === document.body || el === document.documentElement) {
      return { ok: false, reason: '该位置不是可交互元素' };
    }
    if (el.tagName === 'IFRAME') {
      return { ok: false, reason: '目标位于 iframe 内，请在主文档内指定元素' };
    }
    const clean = (value) => String(value ?? '').replace(/\\s+/g, ' ').trim();
    const label = clean(el.getAttribute('aria-label'))
      || clean(el.getAttribute('alt'))
      || clean(el.value)
      || clean(el.innerText ?? el.textContent ?? '')
      || clean(el.getAttribute('placeholder'))
      || clean(el.getAttribute('title'));
    let selector = '';
    if (el.id) {
      selector = '#' + CSS.escape(el.id);
    } else {
      const path = [];
      let node = el;
      while (node && node.nodeType === 1 && path.length < 6) {
        let part = node.tagName.toLowerCase();
        const nameAttr = node.getAttribute('name');
        if (nameAttr) {
          part += '[name=' + JSON.stringify(nameAttr) + ']';
          path.unshift(part);
          break;
        }
        const parent = node.parentElement;
        if (parent) {
          const siblings = [...parent.children].filter(item => item.tagName === node.tagName);
          if (siblings.length > 1) part += ':nth-of-type(' + (siblings.indexOf(node) + 1) + ')';
        }
        path.unshift(part);
        node = parent;
      }
      selector = path.join(' > ');
    }
    const tag = el.tagName;
    const editable = (tag === 'INPUT' && String(el.type || '').toLowerCase() !== 'hidden')
      || tag === 'TEXTAREA'
      || tag === 'SELECT'
      || el.getAttribute('contenteditable') === 'true'
      || el.getAttribute('role') === 'textbox';
    return {
      ok: true,
      selector,
      label: label.slice(0, 120),
      tag,
      editable,
      coordinateOnly: ['CANVAS', 'IMG', 'AREA', 'MAP'].includes(tag) || selector === '',
    };
  })()`
  try {
    const result = await state.provider.execute(state.session, { script, timeoutMs: 5000 })
    if (!result?.ok) return { ok: false, reason: result?.exception || '指认位置无法解析' }
    return result.value ?? { ok: false, reason: '指认位置无法解析' }
  } catch (error) {
    return { ok: false, reason: String(error?.message || error) }
  }
}

function withScreenshotHint(message, fallback) {
  const base = String(message ?? '').trim() || '目标元素定位失败'
  return fallback?.screenshotPath ? `${base}；截图：${fallback.screenshotPath}` : base
}

function pinpointFailure(message, fallback) {
  const error = new Error(withScreenshotHint(message, fallback))
  error.pinpointFailed = true
  if (fallback?.screenshotPath) error.screenshotPath = fallback.screenshotPath
  return error
}

async function pinpointFallback(state, { tool, locator, reason, targetHint, meta } = {}) {
  const capture = await capturePinpointShot(state)
  const site = await activeSite(state)
  let point = null
  let source = 'human'
  let confidence
  if (capture.image && typeof state.onModelPinpoint === 'function') {
    const suggestion = await raceWithNull(state.onModelPinpoint({
      title: '模型指认',
      message: `Agent 找不到 ${tool || '操作'} 的目标，先让视觉模型给出位置建议。`,
      reason: String(reason ?? '').slice(0, 600),
      image: capture.image,
      viewportWidth: capture.viewport.width,
      viewportHeight: capture.viewport.height,
      screenshotPath: capture.screenshotPath,
      tool: String(tool ?? ''),
      site,
      locator,
      target: String(targetHint ?? '').slice(0, 300),
      timeoutMs: 15_000,
    }), 16_000)
    if (suggestion?.point && Number.isFinite(Number(suggestion.point.x)) && Number.isFinite(Number(suggestion.point.y))) {
      point = { x: Number(suggestion.point.x), y: Number(suggestion.point.y) }
      source = 'model'
      confidence = Number(suggestion.confidence)
    }
  }
  if (point) {
    const checked = await resolvePointElement(state, point)
    if (!checked?.ok || (tool === 'browser_fill' && checked.editable !== true)) {
      point = null
      source = 'human'
      confidence = undefined
    }
  }
  if (!point && capture.image && typeof state.onPinpoint === 'function') {
    point = await raceWithNull(state.onPinpoint({
      title: '需要你指一下目标',
      message: `Agent 找不到 ${tool || '操作'} 的目标。请在截图中点击它，然后确认指认。`,
      reason: String(reason ?? '').slice(0, 600),
      image: capture.image,
      viewportWidth: capture.viewport.width,
      viewportHeight: capture.viewport.height,
      screenshotPath: capture.screenshotPath,
      tool: String(tool ?? ''),
      site,
      target: String(targetHint ?? '').slice(0, 300),
      timeoutMs: 30_000,
    }), 32_000)
    source = 'human'
  }
  if (!point) {
    return { ok: false, screenshotPath: capture.screenshotPath, reason: '未获得人工指认' }
  }
  const resolved = await resolvePointElement(state, point)
  if (!resolved?.ok) {
    return { ok: false, screenshotPath: capture.screenshotPath, reason: resolved?.reason || '指认位置无法解析' }
  }
  if (tool === 'browser_fill' && resolved.editable !== true) {
    return { ok: false, screenshotPath: capture.screenshotPath, reason: '指认的位置不是可填写元素' }
  }
  const key = locatorCacheKey(locator)
  if (site && key && state.selectorCache) {
    state.selectorCache.set(site, key, {
      label: resolved.label || `${source === 'model' ? '模型' : '人工'}指认 ${tool || ''}`.trim(),
      selector: resolved.selector,
      ...(resolved.coordinateOnly === true
        ? { point: { x: Number(point.x), y: Number(point.y) } }
        : {}),
    })
  }
  if (meta) {
    meta.pinpoint = {
      site,
      selector: resolved.selector,
      label: resolved.label || '',
      screenshotPath: capture.screenshotPath,
      point: { x: Number(point.x), y: Number(point.y) },
      source,
      ...(Number.isFinite(confidence) ? { confidence } : {}),
    }
  }
  return {
    ok: true,
    selector: resolved.selector,
    label: resolved.label || '',
    point: { x: Number(point.x), y: Number(point.y) },
    coordinateOnly: resolved.coordinateOnly === true,
    screenshotPath: capture.screenshotPath,
    source,
  }
}

async function resolveInteractionTarget(state, input, { tool = 'browser_click', meta, allowPinpoint = true } = {}) {
  const locator = extractLocator(input)
  const target = {}
  if (!locator) {
    if (typeof input?.x === 'number') target.x = input.x
    if (typeof input?.y === 'number') target.y = input.y
  } else {
    try {
      if (locator.role) {
        let checked
        let lastReason = ''
        for (let attempt = 0; attempt < 3; attempt += 1) {
          checked = await resolveRoleTarget(state, locator.role, locator.name)
          if (checked?.ok) break
          lastReason = checked?.reason ?? 'role target not found'
          if (!/moving/.test(lastReason)) break
          await new Promise(resolve => setTimeout(resolve, 150))
        }
        if (!checked?.ok) throw new Error(`browser: ${lastReason}`)
        target.selector = checked.selector
      } else if (locator.selector) {
        const checked = await checkSelectorActionability(state, locator.selector)
        if (checked?.ok) {
          target.selector = locator.selector
          if (state.selectorCache && checked.label) {
            const site = await activeSite(state)
            if (site) state.selectorCache.set(site, locator.selector, { label: checked.label, selector: locator.selector })
          }
        } else {
          let healed = null
          if (state.selectorCache) {
            const site = await activeSite(state)
            const cached = site ? state.selectorCache.get(site, locator.selector) : null
            if (cached?.label) {
              healed = await resolveLabelTarget(state, cached.label)
              if (healed?.ok && site) {
                state.selectorCache.set(site, locator.selector, { label: cached.label, selector: healed.selector })
              }
            }
          }
          if (!healed?.ok) throw new Error(`browser: ${checked?.reason ?? 'element is not actionable'}`)
          target.selector = healed.selector
        }
      } else {
        target.text = locator.text
      }
    } catch (error) {
      const cached = await tryCachedLocator(state, locator)
      if (cached?.ok && cached.point && tool !== 'browser_fill') {
        target.x = cached.point.x
        target.y = cached.point.y
      } else if (cached?.ok) {
        target.selector = cached.selector
      } else {
        if (!allowPinpoint) throw error
        const fallback = await pinpointFallback(state, {
          tool,
          locator,
          reason: String(error?.message || error),
          targetHint: String(input?.targetHint ?? input?.target ?? ''),
          meta,
        })
        if (!fallback?.ok) throw pinpointFailure(String(error?.message || error), fallback)
        if (tool === 'browser_fill') {
          target.selector = fallback.selector
          delete target.text
        } else if (fallback.point && fallback.coordinateOnly) {
          target.x = fallback.point.x
          target.y = fallback.point.y
          delete target.text
        } else {
          target.selector = fallback.selector
          delete target.text
        }
      }
    }
  }
  if (typeof input?.button === 'string') target.button = input.button
  if (Array.isArray(input?.modifiers)) target.modifiers = input.modifiers
  return target
}

async function pageQueryData(state) {
  const tabs = await state.provider.listTabs(state.session)
  const active = tabs.find(tab => tab.active) ?? tabs[0]
  let title = String(active?.title ?? '')
  let url = String(active?.url ?? '')
  try {
    const meta = await state.provider.execute(state.session, {
      script: '/*defo-internal*/ ({ title: document.title, url: location.href })',
      timeoutMs: 3000,
    })
    if (meta?.ok && meta.value && typeof meta.value === 'object') {
      if (typeof meta.value.title === 'string') title = meta.value.title
      if (typeof meta.value.url === 'string' && meta.value.url !== '') url = meta.value.url
    }
  } catch {}
  const content = await state.provider.content(state.session, { format: 'txt', maxChars: 8000 })
  const text = String(content?.content ?? '')
  const page = { title, url, text }
  const report = detectPromptInjection(`${title}\n${text}`)
  if (report.detected) page.injection = injectionView(report)
  return page
}

async function resolveFieldLocator(state, field, { meta } = {}) {
  const locator = extractLocator(field)
  if (!locator) return field
  try {
    let resolved
    if (locator.role) {
      resolved = await resolveRoleTarget(state, locator.role, locator.name)
    } else if (locator.selector) {
      resolved = await checkSelectorActionability(state, locator.selector).then(value => value?.ok ? { ok: true, selector: locator.selector } : value)
    } else if (locator.text) {
      resolved = await resolveRoleTarget(state, 'textbox', locator.text)
    }
    if (!resolved?.ok) throw new Error(`browser: ${resolved?.reason ?? 'field locator not found'}`)
    return { ...field, selector: resolved.selector, role: undefined, locator: undefined, text: undefined }
  } catch (error) {
    const cached = await tryCachedLocator(state, locator)
    if (cached?.ok) {
      return { ...field, selector: cached.selector, role: undefined, locator: undefined, text: undefined }
    }
    const fallback = await pinpointFallback(state, {
      tool: 'browser_fill',
      locator,
      reason: String(error?.message || error),
      targetHint: String(field?.targetHint ?? field?.target ?? ''),
      meta,
    })
    if (!fallback?.ok) throw pinpointFailure(String(error?.message || error), fallback)
    return { ...field, selector: fallback.selector, role: undefined, locator: undefined, text: undefined }
  }
}

async function applyConditionLocator(state, input, { allowText = false } = {}) {
  if (typeof input?.role !== 'string' && typeof input?.locator !== 'string') return input
  const locator = extractLocator({ role: input.role, locator: input.locator, name: input.name })
  if (!locator) return input
  if (locator.role) {
    const resolved = await resolveRoleTarget(state, locator.role, locator.name)
    if (!resolved?.ok) throw new Error(`browser: ${resolved?.reason ?? 'role target not found'}`)
    return { ...input, selector: resolved.selector, role: undefined, locator: undefined }
  }
  if (locator.selector) return { ...input, selector: locator.selector, locator: undefined }
  if (allowText && locator.text !== undefined) return { ...input, text: locator.text, locator: undefined }
  return input
}

async function resolveSelectSelector(state, input) {
  const selector = String(input?.selector ?? '').trim()
  if (selector) return selector
  if (typeof input?.role !== 'string' && typeof input?.locator !== 'string') return 'select'
  const locator = extractLocator({ role: input.role, locator: input.locator, name: input.name })
  if (!locator) return 'select'
  if (locator.role) {
    const resolved = await resolveRoleTarget(state, locator.role, locator.name)
    if (!resolved?.ok) throw new Error(`browser: ${resolved?.reason ?? 'select not found'}`)
    return resolved.selector
  }
  if (locator.selector) return locator.selector
  if (locator.text) {
    const resolved = await resolveRoleTarget(state, 'combobox', locator.text)
    if (!resolved?.ok) throw new Error(`browser: ${resolved?.reason ?? 'select not found'}`)
    return resolved.selector
  }
  return 'select'
}

async function callTool(state, viewHost, { space, tool, args }, options = {}) {
  if (typeof tool !== 'string' || tool === '') throw new Error('tool is required')
  const { provider, session } = state
  const input = args && typeof args === 'object' ? args : {}

  const meta = options.meta
  const categories = toolCategories(tool, input)
  if (tool === 'browser_batch') {
    if (meta && categories.length > 0) meta.category = categories.join(',')
  } else if (tool === 'browser_toolkit') {
    // 工具包的每一步都会各自走站点策略与人工审批，这里不重复拦截，避免同一次操作弹两次确认。
    if (meta) meta.category = categories.join(',')
  } else {
    await authorizeToolCall(state, tool, input, meta)
  }

  switch (tool) {
    case 'browser_open': {
      const url = assertHttpUrl(input.url)
      if (input.newTab === true) {
        const tabs = await provider.listTabs(session)
        if (tabs.length >= MAX_TABS_PER_SPACE) {
          throw new Error(`space tab limit reached (${MAX_TABS_PER_SPACE}); close a tab first`)
        }
      }
      await provider.openUrl(session, { url, ...(input.newTab === true ? { newTab: true } : {}) })
      const snapshot = await provider.snapshot(session, { limit: input.limit ?? 60 })
      rememberSnapshot(state, snapshot)
      const value = withSiteMemory(state, snapshot)
      return attachInjection(value, scanInjection(value), meta)
    }
    case 'browser_snapshot': {
      const snapshot = await provider.snapshot(session, {
        ...(typeof input.query === 'string' ? { query: input.query } : {}),
        ...(typeof input.limit === 'number' ? { limit: input.limit } : {}),
      })
      const previous = state.lastSnapshot
      rememberSnapshot(state, snapshot)
      if (input.diff !== true || !previous) {
        const value = withSiteMemory(state, snapshot)
        return attachInjection(value, scanInjection(value), meta)
      }
      const diff = diffSnapshot(previous, snapshot)
      const value = withSiteMemory(state, {
        ...snapshot,
        elements: [...diff.added, ...diff.changed],
        diff: {
          ...diff,
          previousSnapshotId: previous.snapshotId,
          urlChanged: previous.url !== snapshot.url,
        },
      })
      return attachInjection(value, scanInjection(value), meta)
    }
    case 'browser_click_ref': {
      const hasLocator = Boolean(input.locator || input.role || input.selector || input.text)
      if ((input.ref === undefined || Number.isNaN(Number(input.ref))) && hasLocator) {
        return await provider.click(session, await resolveInteractionTarget(state, input, { tool: 'browser_click_ref', meta }))
      }
      const snapshotId = String(input.snapshotId ?? state.lastSnapshot?.snapshotId ?? '')
      if (!snapshotId) throw new Error('browser_click_ref: take a snapshot first, or pass snapshotId')
      return await provider.clickRef(session, {
        snapshotId,
        ref: Number(input.ref),
      })
    }
    case 'browser_click':
      return await provider.click(session, await resolveInteractionTarget(state, input, { tool: 'browser_click', meta }))
    case 'browser_fill': {
      const fields = []
      for (const field of Array.isArray(input.fields) ? input.fields : []) {
        if (!field || typeof field !== 'object') {
          fields.push(field)
          continue
        }
        fields.push(await resolveFieldLocator(state, field, { meta }))
      }
      return await provider.fillForm(session, {
        fields,
        ...(input.submit === true ? { submit: true } : {}),
      })
    }
    case 'browser_type':
      return await provider.type(session, { text: String(input.text ?? '') })
    case 'browser_press_key':
      return await provider.pressKey(session, {
        key: String(input.key ?? ''),
        ...(Array.isArray(input.modifiers) ? { modifiers: input.modifiers } : {}),
      })
    case 'browser_scroll':
      return await provider.scroll(session, input)
    case 'browser_content': {
      const value = await provider.content(session, {
        format: input.format ?? 'markdown',
        ...(typeof input.selector === 'string' ? { selector: input.selector } : {}),
        ...(typeof input.maxChars === 'number' ? { maxChars: input.maxChars } : {}),
      })
      return attachInjection(value, scanInjection(value?.content ?? value), meta)
    }
    case 'browser_execute':
      return await provider.execute(session, {
        script: String(input.script ?? ''),
        ...(Array.isArray(input.args) ? { args: input.args } : {}),
      })
    case 'browser_wait_for':
      return await waitForCondition(state, await applyConditionLocator(state, input, { allowText: true }))
    case 'browser_assert':
      return await assertCondition(state, await applyConditionLocator(state, input))
    case 'browser_ai_query': {
      const question = String(input.question ?? input.query ?? '').trim()
      if (!question) throw new Error('browser_ai_query: question is required')
      const page = await pageQueryData(state)
      const answer = answerPageQuestion(question, page)
      return attachPageInjection({
        ...answer,
        title: page.title,
        url: page.url,
        ...(answer.needsModel
          ? { note: 'rule-based check could not answer; judge the excerpt with your own model' }
          : {}),
      }, page, meta)
    }
    case 'browser_ai_assert': {
      const statement = String(input.statement ?? input.expectation ?? '').trim()
      if (!statement) throw new Error('browser_ai_assert: statement is required')
      const timeoutMs = Math.max(1_000, Math.min(30_000, Math.round(Number(input.timeoutMs) || 8_000)))
      const deadline = Date.now() + timeoutMs
      let last = null
      do {
        const page = await pageQueryData(state)
        last = attachPageInjection({ ...evaluateStatement(statement, page), title: page.title, url: page.url, statement }, page, meta)
        if (last.needsModel) break
        if (last.ok && last.passed) return last
        await sleep(300)
      } while (Date.now() < deadline)
      if (!last) return { ok: false, passed: false, needsModel: true, statement }
      if (last.needsModel) {
        return { ...last, note: 'rule-based check could not decide; judge the excerpt with your own model' }
      }
      return { ...last, passed: false }
    }
    case 'browser_back':
      return await provider.back(session)
    case 'browser_forward':
      return await provider.forward(session)
    case 'browser_reload':
      return await provider.reload(session)
    case 'browser_stop':
      return await provider.stopLoading(session)
    case 'browser_hover':
      return await provider.hover(session, await resolveInteractionTarget(state, input, { tool: 'browser_hover', meta }))
    case 'browser_double_click':
      return await provider.doubleClick(session, await resolveInteractionTarget(state, input, { tool: 'browser_double_click', meta }))
    case 'browser_drag':
      return await provider.drag(session, {
        from: await resolveInteractionTarget(state, input.from ?? {}, { tool: 'browser_drag', meta, allowPinpoint: false }),
        to: await resolveInteractionTarget(state, input.to ?? {}, { tool: 'browser_drag', meta, allowPinpoint: false }),
        ...(typeof input.steps === 'number' ? { steps: input.steps } : {}),
      })
    case 'browser_screenshot': {
      const savePath = input.savePath ? String(input.savePath) : join(state.artifactDir, `shot-${Date.now()}.png`)
      const shot = await provider.screenshot(session, {
        ...(input.fullPage === true ? { fullPage: true } : {}),
        savePath,
      })
      const value = { path: shot.path ?? savePath }
      try { value.bytes = statSync(value.path).size } catch {}
      if (input.inline === true && typeof shot.dataUrl === 'string') value.dataUrl = shot.dataUrl
      return value
    }
    case 'browser_pdf': {
      const savePath = input.savePath ? String(input.savePath) : join(state.artifactDir, `page-${Date.now()}.pdf`)
      return await provider.pdf(session, {
        savePath,
        ...(input.landscape === true ? { landscape: true } : {}),
        ...(input.printBackground === false ? { printBackground: false } : {}),
        ...(typeof input.paperWidth === 'number' ? { paperWidth: input.paperWidth } : {}),
        ...(typeof input.paperHeight === 'number' ? { paperHeight: input.paperHeight } : {}),
      })
    }
    case 'browser_download': {
      const url = assertHttpUrl(input.url)
      const savePath = input.savePath ? String(input.savePath) : reserveDownloadPath(state.artifactDir, url)
      const result = await provider.download(session, { url, savePath })
      try { result.bytes = statSync(result.path).size } catch {}
      return result
    }
    case 'browser_upload_file':
      return await provider.uploadFile(session, {
        filePath: String(input.filePath ?? ''),
        ...(typeof input.selector === 'string' ? { selector: input.selector } : {}),
      })
    case 'browser_console':
      return await provider.consoleMessages(session, {
        ...(typeof input.level === 'string' ? { level: input.level } : {}),
        ...(typeof input.limit === 'number' ? { limit: input.limit } : {}),
        ...(input.clear === true ? { clear: true } : {}),
      })
    case 'browser_network':
      return await provider.networkRequests(session, {
        ...(typeof input.urlContains === 'string' ? { urlContains: input.urlContains } : {}),
        ...(input.failedOnly === true ? { failedOnly: true } : {}),
        ...(typeof input.limit === 'number' ? { limit: input.limit } : {}),
        ...(input.clear === true ? { clear: true } : {}),
      })
    case 'browser_dialog': {
      const action = String(input.action ?? 'inspect')
      const stateValue = action === 'inspect'
        ? await provider.inspectDialog(session)
        : await provider.setDialogPolicy(session, {
            behavior: action === 'dismiss' ? 'dismiss' : 'accept',
            ...(typeof input.promptText === 'string' ? { promptText: input.promptText } : {}),
          })
      return {
        ...(stateValue.dialog ? { dialog: stateValue.dialog } : {}),
        policy: stateValue.policy ?? { behavior: action === 'dismiss' ? 'dismiss' : 'accept' },
      }
    }
    case 'browser_select_option':
      return await selectOption(state, input)
    case 'browser_memory': {
      const action = String(input.action ?? 'get').toLowerCase()
      let site = String(input.site ?? '').trim().toLowerCase()
      if (!site) {
        const tabs = await provider.listTabs(session)
        const active = tabs.find(tab => tab.active) ?? tabs[0]
        site = siteOfUrl(active?.url)
      }
      if (!site) throw new Error('browser_memory: no active site and no site argument')
      let notes = readSiteMemory(state.memoryDir, site)
      if (action === 'add') {
        const text = String(input.text ?? '').trim().slice(0, 800)
        if (!text) throw new Error('browser_memory: text is required for add')
        if (!notes.some(note => note.text === text)) notes.push({ text, at: new Date().toISOString() })
        notes = notes.slice(-20)
        writeSiteMemory(state.memoryDir, site, notes)
      } else if (action === 'clear') {
        notes = []
        writeSiteMemory(state.memoryDir, site, notes)
      } else if (action !== 'get') {
        throw new Error('browser_memory: action must be get, add or clear')
      }
      return { site, notes: notes.map(note => note.text) }
    }
    case 'browser_workflow': {
      const action = String(input.action ?? 'list').toLowerCase()
      if (action === 'list') return { workflows: listWorkflows(state.workflowDir) }
      if (action === 'reset') {
        state.history = []
        return { cleared: true }
      }
      const name = String(input.name ?? '').trim().slice(0, 60)
      if (!name) throw new Error('browser_workflow: name is required')
      const file = workflowPath(state.workflowDir, name)
      if (action === 'save') {
        const supplied = Array.isArray(input.steps) ? input.steps : state.history
        const steps = supplied
          .filter(step => step && typeof step.tool === 'string' && step.tool !== 'browser_workflow')
          .slice(0, MAX_WORKFLOW_STEPS)
          .map(step => ({ tool: step.tool, args: step.args && typeof step.args === 'object' ? step.args : {} }))
        if (steps.length === 0) throw new Error('browser_workflow: no steps recorded; run the task first or pass steps')
        const site = steps.find(step => step.tool === 'browser_open')?.args?.url
        mkdirSync(state.workflowDir, { recursive: true })
        writeFileSync(file, `${JSON.stringify({
          version: 1,
          name,
          site: site ? siteOfUrl(site) : '',
          updatedAt: new Date().toISOString(),
          steps,
        }, null, 2)}\n`)
        return { name, steps: steps.length, site: site ? siteOfUrl(site) : '' }
      }
      if (action === 'get') {
        const workflow = readWorkflow(state.workflowDir, name)
        if (!workflow) throw new Error(`browser_workflow: "${name}" not found`)
        return workflow
      }
      if (action === 'delete') {
        try { unlinkSync(file) } catch { throw new Error(`browser_workflow: "${name}" not found`) }
        return { deleted: true, name }
      }
      if (action === 'run') {
        const workflow = readWorkflow(state.workflowDir, name)
        if (!workflow) throw new Error(`browser_workflow: "${name}" not found`)
        const params = input.params && typeof input.params === 'object' ? input.params : {}
        const results = []
        for (let index = 0; index < workflow.steps.length; index += 1) {
          const step = workflow.steps[index]
          if (!step || typeof step.tool !== 'string' || step.tool === 'browser_workflow') {
            throw new Error(`browser_workflow: invalid step ${index + 1}`)
          }
          const args = applyWorkflowParams(step.args ?? {}, params)
          try {
            await callTool(state, viewHost, { space: state.label, tool: step.tool, args })
            results.push({ step: index + 1, tool: step.tool, ok: true })
          } catch (error) {
            throw new Error(`browser_workflow: step ${index + 1} (${step.tool}) failed: ${String(error?.message || error)}`)
          }
        }
        return { name, steps: results.length, results }
      }
      throw new Error('browser_workflow: action must be list, get, save, run, delete or reset')
    }
    case 'browser_toolkit': {
      const store = state.toolkitStore
      if (!store || typeof store.list !== 'function') {
        throw new Error('browser_toolkit: 站点工具包功能不可用')
      }
      const action = normalizeToolkitAction(input.action ?? 'list')
      if (!action) {
        throw new Error(`browser_toolkit: action must be one of ${TOOLKIT_ACTIONS.join(', ')}`)
      }
      const tabs = await listSessionTabs(provider, session)
      const active = tabs.find(tab => tab.active) ?? tabs[0]
      const activeSite = normalizeToolkitSite(siteOfUrl(active?.url))
      // 新开的 Agent 空间会继承人类当前页面的地址，所以这里拿到的就是"当前站点"。
      const rawSite = String(input.site ?? '').trim()
      const listAll = rawSite === '*'
      const wantedSite = listAll ? '' : (normalizeToolkitSite(rawSite) || activeSite)

      if (action === 'list') {
        const all = store.list()
        const items = listAll
          ? all
          : (wantedSite ? all.filter(item => normalizeToolkitSite(item.site) === wantedSite) : all)
        return {
          site: wantedSite,
          currentSite: activeSite,
          toolkits: items.map(summarizeToolkit),
        }
      }
      if (action === 'get') {
        const item = findToolkit(store.list(), { id: input.id, name: input.name, site: wantedSite })
        if (!item) throw new Error(`browser_toolkit: 未找到工具包 "${String(input.name ?? input.id ?? '').trim()}"`)
        return {
          toolkit: {
            ...summarizeToolkit(item),
            tools: item.steps.map(step => step.tool),
          },
        }
      }
      if (action === 'save') {
        const name = String(input.name ?? '').trim().slice(0, 40)
        if (!name) throw new Error('browser_toolkit: name is required')
        const supplied = Array.isArray(input.steps) ? input.steps : state.history
        const steps = buildToolkitSteps(supplied)
        if (steps.length === 0) {
          throw new Error('browser_toolkit: 没有可保存的步骤；先执行一次任务，或直接传入 steps')
        }
        const site = inferToolkitSite(steps, wantedSite)
        if (!site) throw new Error('browser_toolkit: 无法确定站点，请显式传入 site')
        const saved = store.save({ site, name, steps })
        try { state.onToolkitChange?.({ action: 'save', toolkit: summarizeToolkit(saved) }) } catch {}
        return { toolkit: summarizeToolkit(saved) }
      }
      if (action === 'enable' || action === 'disable') {
        const item = findToolkit(store.list(), { id: input.id, name: input.name, site: wantedSite })
        if (!item) throw new Error(`browser_toolkit: 未找到工具包 "${String(input.name ?? input.id ?? '').trim()}"`)
        const updated = store.setEnabled(item.id, action === 'enable')
        try { state.onToolkitChange?.({ action, toolkit: summarizeToolkit(updated) }) } catch {}
        return { toolkit: summarizeToolkit(updated) }
      }
      if (action === 'delete') {
        const item = findToolkit(store.list(), { id: input.id, name: input.name, site: wantedSite })
        if (!item) throw new Error(`browser_toolkit: 未找到工具包 "${String(input.name ?? input.id ?? '').trim()}"`)
        store.remove(item.id)
        try { state.onToolkitChange?.({ action: 'delete', id: item.id, name: item.name }) } catch {}
        return { deleted: true, id: item.id, name: item.name }
      }
      // action === 'run'
      const item = findToolkit(store.list(), { id: input.id, name: input.name, site: wantedSite })
      if (!item) throw new Error(`browser_toolkit: 未找到工具包 "${String(input.name ?? input.id ?? '').trim()}"`)
      const check = checkToolkitRunnable(item, { activeSite })
      if (!check.ok) throw new Error(`browser_toolkit: ${check.reason}`)
      const stepCategories = [...new Set(item.steps.flatMap(step => toolCategories(step.tool, step.args)))]
      if (meta) meta.category = (stepCategories.length > 0 ? stepCategories : categories).join(',')
      if (meta) meta.site = item.site
      const params = input.params && typeof input.params === 'object' ? input.params : {}
      const results = []
      for (let index = 0; index < item.steps.length; index += 1) {
        const step = item.steps[index]
        if (!step || typeof step.tool !== 'string') {
          throw new Error(`browser_toolkit: 第 ${index + 1} 步无效`)
        }
        const args = applyWorkflowParams(step.args ?? {}, params)
        try {
          await callTool(state, viewHost, { space: state.label, tool: step.tool, args })
          results.push({ step: index + 1, tool: step.tool, ok: true })
          recordWorkflowStep(state, { tool: step.tool, args })
        } catch (error) {
          throw new Error(`browser_toolkit: 第 ${index + 1} 步 (${step.tool}) 失败：${String(error?.message || error)}`)
        }
      }
      return { site: item.site, name: item.name, steps: results.length, results }
    }
    case 'browser_checkpoint': {
      const action = String(input.action ?? 'get').toLowerCase()
      if (action === 'clear') {
        if (state.checkpointDir) {
          try { unlinkSync(checkpointFile(state.checkpointDir, state.key)) } catch {}
        }
        state.history = []
        state.skipCheckpointOnce = true
        return { cleared: true, key: state.key }
      }
      if (action !== 'get') throw new Error('browser_checkpoint: action must be get or clear')
      const checkpoint = state.checkpointDir ? loadStateCheckpoint(state.checkpointDir, state.key) : null
      return {
        checkpoint: checkpoint ?? {
          version: 1,
          key: state.key,
          label: state.label,
          url: '',
          history: state.history.slice(-50),
        },
      }
    }
    case 'browser_list_tabs':
      return { tabs: await provider.listTabs(session) }
    case 'browser_switch_tab':
      return await provider.switchTab(session, String(input.tabId ?? ''))
    case 'browser_close_tab':
      return await provider.closeTab(session, String(input.tabId ?? ''))
    case 'browser_list_tasks':
      return { tasks: await viewHost.listTasks() }
    case 'browser_handoff':
      return await provider.updateTask(session, input.state === 'agent'
        ? { status: 'running', control: 'agent' }
        : { status: 'waiting-user', control: 'human' })
    case 'browser_batch': {
      const steps = Array.isArray(input.steps) ? input.steps.slice(0, 50) : []
      if (steps.length === 0) throw new Error('browser_batch: steps must be a non-empty array')
      const results = []
      for (const step of steps) {
        if (!step || typeof step.tool !== 'string' || step.tool === 'browser_batch') {
          results.push({ ok: false, error: 'invalid batch step' })
          if (input.stopOnError !== false) break
          continue
        }
        try {
          const value = await callTool(state, viewHost, {
            space,
            tool: step.tool,
            args: step.args,
          })
          results.push({ ok: true, value })
        } catch (error) {
          results.push({ ok: false, ...toolError(error) })
          if (input.stopOnError !== false) break
        }
      }
      return { results }
    }
    default:
      throw new Error(`unknown tool: ${tool}`)
  }
}

export async function executeWithReceipt(entry, execute) {
  let result
  try {
    result = await execute()
  } finally {
    entry.done = true
    entry.status = result?.status ?? 500
    entry.body = result?.body ?? { ok: false, error: 'request failed' }
    entry.at = Date.now()
    entry.resolve(entry)
  }
  return result
}

export async function startAgentServer({ viewHost, endpointFile, log, onAudit, onApproval, onAuthorize, beforeCall, maxActions, fileRoots, memoryDir, selectorCacheDir, checkpointDir, toolkitStore, onToolkitChange, onPinpoint, onModelPinpoint }) {
  if (!viewHost) throw new Error('startAgentServer: viewHost is required')
  if (!endpointFile) throw new Error('startAgentServer: endpointFile is required')
  const token = randomBytes(24).toString('hex')
  const spaces = new Map()
  const spaceQueue = new KeyedSerialQueue()
  const receipts = new Map()
  const selectorCache = selectorCacheDir ? new SelectorCache(selectorCacheDir) : null
  const RECEIPT_TTL_MS = 60 * 60 * 1000
  const MAX_RECEIPTS = 500
  const receiptFile = join(dirname(endpointFile), 'agent-receipts.json')
  const MAX_RECEIPT_BYTES = 200 * 1024

  function loadPersistedReceipts() {
    try {
      const value = JSON.parse(readFileSync(receiptFile, 'utf8'))
      const items = value?.items && typeof value.items === 'object' ? value.items : {}
      const now = Date.now()
      for (const [key, item] of Object.entries(items)) {
        if (!item || typeof key !== 'string' || !Number.isFinite(Number(item.at))) continue
        if (now - Number(item.at) > RECEIPT_TTL_MS) continue
        receipts.set(key, {
          done: true,
          status: Number(item.status) || 500,
          body: item.body ?? { ok: false, error: 'request failed' },
          at: Number(item.at),
        })
      }
    } catch {}
  }

  function savePersistedReceipts() {
    const now = Date.now()
    const items = {}
    let count = 0
    for (const [key, entry] of receipts) {
      if (!entry?.done || now - Number(entry.at ?? 0) > RECEIPT_TTL_MS) continue
      if (count >= MAX_RECEIPTS) break
      const body = entry.body ?? { ok: false, error: 'request failed' }
      let serialized = ''
      try { serialized = JSON.stringify(body) } catch { continue }
      if (serialized.length > MAX_RECEIPT_BYTES) continue
      items[key] = { status: Number(entry.status) || 500, body, at: Number(entry.at) || now }
      count += 1
    }
    try {
      mkdirSync(dirname(receiptFile), { recursive: true })
      writeFileSync(receiptFile, `${JSON.stringify({ version: 1, items }, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
    } catch {}
  }

  loadPersistedReceipts()
  const actionLimit = Math.max(1, Number(maxActions) || Number(process.env.DEFO_MAX_AGENT_ACTIONS) || 120)
  const writeRoots = (Array.isArray(fileRoots?.write) ? fileRoots.write : []).filter(Boolean)
  const readRoots = (Array.isArray(fileRoots?.read) && fileRoots.read.length > 0 ? fileRoots.read : writeRoots).filter(Boolean)
  const fallbackWrite = join(tmpdir(), 'defo-agent')
  if (writeRoots.length === 0) writeRoots.push(fallbackWrite)
  if (readRoots.length === 0) readRoots.push(...writeRoots)
  for (const root of writeRoots) mkdirSync(root, { recursive: true })
  const artifactDir = join(writeRoots[0], 'artifacts')
  mkdirSync(artifactDir, { recursive: true })
  const siteMemoryDir = memoryDir || join(dirname(endpointFile), 'agent-memory')
  mkdirSync(siteMemoryDir, { recursive: true })
  const workflowDir = join(dirname(endpointFile), 'workflows')
  mkdirSync(workflowDir, { recursive: true })
  const roots = { read: [...new Set(readRoots)], write: [...new Set(writeRoots)] }
  const checkpointTimers = new Set()

  function clearCheckpointTimer(state) {
    if (!state?.checkpointTimer) return
    clearTimeout(state.checkpointTimer)
    checkpointTimers.delete(state.checkpointTimer)
    state.checkpointTimer = undefined
  }

  function scheduleCheckpoint(state, delayMs = 1200) {
    clearCheckpointTimer(state)
    const timer = setTimeout(() => {
      checkpointTimers.delete(timer)
      if (state.checkpointTimer === timer) state.checkpointTimer = undefined
      if (state.closed) return
      saveStateCheckpoint(state)
    }, delayMs)
    state.checkpointTimer = timer
    checkpointTimers.add(timer)
  }

  async function openSpace(spaceName) {
    const key = spaceKeyOf(spaceName)
    const existing = spaces.get(key)
    if (existing) {
      existing.lastUsedAt = Date.now()
      return existing
    }
    await pruneSpaces()
    if (spaces.size >= MAX_SPACES) {
      throw new Error(`external space limit reached (${MAX_SPACES}); close an idle space first`)
    }
    const label = spaceName.trim()
    const host = new AgentViewHost(viewHost)
    const provider = createProvider(host, roots)
    const session = await provider.open({ key, label })
    const state = {
      key,
      label,
      host,
      provider,
      session,
      artifactDir,
      roots,
      memoryDir: siteMemoryDir,
      workflowDir,
      selectorCache,
      toolkitStore: toolkitStore ?? null,
      onToolkitChange,
      onPinpoint,
      onModelPinpoint,
      checkpointDir: checkpointDir ? String(checkpointDir) : '',
      history: [],
      onApproval,
      onAuthorize,
      inFlight: 0,
      actions: 0,
      closed: false,
      lastUsedAt: Date.now(),
      lastSnapshot: undefined,
    }
    const checkpoint = state.checkpointDir ? loadStateCheckpoint(state.checkpointDir, key) : null
    if (checkpoint && Array.isArray(checkpoint.history)) {
      state.history = checkpoint.history.slice(-50)
    }
    if (checkpoint && typeof checkpoint.url === 'string' && /^https?:\/\//i.test(checkpoint.url)) {
      try { await provider.openUrl(session, { url: checkpoint.url }) } catch {}
    }
    spaces.set(key, state)
    return state
  }

  async function closeSpace(spaceName) {
    const key = spaceKeyOf(spaceName)
    const state = spaces.get(key)
    if (!state) {
      try { viewHost.dismissTask(key) } catch {}
      return { closed: false }
    }
    state.closed = true
    clearCheckpointTimer(state)
    try { viewHost.updateTask(key, { status: 'idle', control: 'agent' }) } catch {}
    for (const handle of [...state.host.handles.values()]) {
      try { state.host.destroyView(handle) } catch {}
    }
    try { viewHost.dismissTask(key) } catch {}
    spaces.delete(key)
    return { closed: true }
  }

  async function pruneSpaces() {
    const now = Date.now()
    for (const [key, state] of spaces) {
      if (state.inFlight > 0) continue
      if (spaceQueue.has(key)) continue
      if (now - state.lastUsedAt < SPACE_IDLE_TTL_MS) continue
      const task = viewHost.getTask(key)
      if (task?.active) continue
      log?.(`agent space expired: ${state.label}`)
      await closeSpace(state.label).catch(() => {})
    }
  }

  const pruneTimer = setInterval(() => { void pruneSpaces() }, 60_000)
  if (typeof pruneTimer.unref === 'function') pruneTimer.unref()

  function pruneReceipts() {
    const now = Date.now()
    for (const [key, entry] of receipts) {
      if (entry.done && now - entry.at > RECEIPT_TTL_MS) receipts.delete(key)
    }
    while (receipts.size > MAX_RECEIPTS) {
      const firstKey = receipts.keys().next().value
      const first = receipts.get(firstKey)
      if (!first || !first.done) break
      receipts.delete(firstKey)
    }
  }

  async function executeCallNow(body, requestId) {
    if (typeof beforeCall === 'function' && body.tool !== 'browser_close_space') {
      try {
        await beforeCall({
          space: String(body.space ?? ''),
          key: spaceKeyOf(body.space),
          tool: String(body.tool ?? ''),
        })
      } catch (error) {
        return { status: 409, body: { ok: false, code: 'TASK_PAUSED', error: String(error?.message || error) } }
      }
    }
    const meta = {}
    const audit = (ok, state) => {
      try {
        onAudit?.({
          at: new Date().toISOString(),
          space: state?.label ?? String(body.space ?? ''),
          tool: String(body.tool ?? ''),
          ok,
          ...(requestId ? { requestId } : {}),
          ...(meta.site ? { site: meta.site } : {}),
          ...(meta.category ? { category: meta.category } : {}),
          ...(meta.policy ? { policy: meta.policy } : {}),
          ...(meta.pinpoint ? { pinpoint: meta.pinpoint } : {}),
          ...(meta.pinpointFailure ? { pinpointFailure: meta.pinpointFailure } : {}),
          ...(meta.retry ? { retry: meta.retry } : {}),
          ...(Number(meta.injectionCount) > 0 ? { injectionCount: Number(meta.injectionCount) } : {}),
          ...(Array.isArray(meta.injectionCategories) && meta.injectionCategories.length > 0
            ? { injectionCategories: meta.injectionCategories }
            : {}),
        })
      } catch {}
    }
    try {
      if (body.tool === 'browser_close_space') {
        const value = await closeSpace(body.space)
        audit(true, undefined)
        return { status: 200, body: { ok: true, value } }
      }
      const state = await openSpace(body.space)
      state.actions += 1
      if (state.actions > actionLimit) {
        return {
          status: 429,
          body: {
            ok: false,
            code: 'ACTION_LIMIT',
            error: `动作次数已达上限（${actionLimit}），请检查进度后新建空间继续`,
          },
        }
      }
      state.inFlight += 1
      state.lastUsedAt = Date.now()
      clearCheckpointTimer(state)
      try {
        const { value, attempts } = await withRetry(
          () => callTool(state, viewHost, body, { meta }),
          {
            tool: String(body.tool ?? ''),
            maxRetries: Number(process.env.DEFO_RETRY_MAX ?? 2),
            onRetry: ({ attempt, error }) => log?.(`agent retry: tool=${String(body.tool ?? '')} attempt=${attempt} error=${String(error?.message || error)}`),
          },
        )
        if (attempts > 1) meta.retry = { attempts, tool: String(body.tool ?? '') }
        recordWorkflowStep(state, { tool: body.tool, args: body.args })
        audit(true, state)
        return { status: 200, body: { ok: true, value } }
      } catch (error) {
        if (error?.pinpointFailed) {
          meta.pinpointFailure = { ...(error.screenshotPath ? { screenshotPath: error.screenshotPath } : {}) }
          try {
            viewHost.updateTask(state.key, {
              status: 'waiting-user',
              control: 'human',
              latestAction: '定位失败，需人工指认；该任务不阻塞后续任务',
            })
          } catch {}
        }
        audit(false, state)
        throw error
      } finally {
        state.inFlight -= 1
        state.lastUsedAt = Date.now()
        if (state.closed) {
          clearCheckpointTimer(state)
        } else if (state.skipCheckpointOnce) {
          state.skipCheckpointOnce = false
        } else {
          saveStateCheckpoint(state)
          scheduleCheckpoint(state)
        }
      }
    } catch (error) {
      log?.(`agent tool failed: ${String(error?.message || error)}`)
      return { status: 400, body: { ok: false, ...toolError(error) } }
    }
  }

  async function executeCall(body, requestId) {
    const key = spaceKeyOf(body?.space)
    return await spaceQueue.run(key, () => executeCallNow(body, requestId))
  }

  const server = createServer(async (req, res) => {
    try {
      if (!loopback(req)) return send(res, 403, { error: 'loopback only' })
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      if (req.method === 'GET' && url.pathname === '/health') {
        return send(res, 200, { ok: true, pid: process.pid })
      }
      const authorization = req.headers.authorization ?? ''
      const presented = authorization.startsWith('Bearer ') ? authorization.slice(7) : ''
      if (!tokenMatches(presented, token)) return send(res, 401, { error: 'unauthorized' })
      if (url.pathname === '/spaces') {
        if (req.method !== 'GET') return send(res, 405, { error: 'method not allowed' })
        return send(res, 200, {
          tasks: await viewHost.listTasks(),
          spaces: [...spaces.values()].map(state => ({
            space: state.label,
            key: state.key,
            lastUsedAt: new Date(state.lastUsedAt).toISOString(),
            tabs: state.host.handles.size,
          })),
        })
      }
      if (req.method !== 'POST') return send(res, 405, { error: 'method not allowed' })
      const body = await readJson(req)
      if (url.pathname === '/task/todos') {
        const key = String(body.key ?? '').trim() || spaceKeyOf(body.space)
        if (!viewHost.getTask(key)) return send(res, 404, { error: 'task not found' })
        viewHost.setTaskTodos(key, Array.isArray(body.todos) ? body.todos : [])
        return send(res, 200, { ok: true, task: viewHost.getTask(key) })
      }
      if (url.pathname !== '/call') return send(res, 404, { error: 'not found' })
      const requestId = typeof body.requestId === 'string' ? body.requestId.trim().slice(0, 120) : ''
      if (!requestId) {
        const result = await executeCall(body, '')
        return send(res, result.status, result.body)
      }
      const receiptKey = `${spaceKeyOf(body.space)}::${requestId}`
      const existing = receipts.get(receiptKey)
      if (existing) {
        if (existing.done) return send(res, existing.status, existing.body)
        const entry = await existing.promise
        return send(res, entry.status, entry.body)
      }
      const entry = { done: false, status: 0, body: null, at: Date.now(), promise: null, resolve: null }
      entry.promise = new Promise((resolve) => { entry.resolve = resolve })
      receipts.set(receiptKey, entry)
      pruneReceipts()
      const result = await executeWithReceipt(entry, () => executeCall(body, requestId))
      savePersistedReceipts()
      return send(res, result.status, result.body)
    } catch (error) {
      log?.(`agent server error: ${String(error)}`)
      return send(res, 500, { error: String(error) })
    }
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('agent server: no TCP address')
  const endpoint = {
    version: 1,
    url: `http://127.0.0.1:${address.port}`,
    token,
    pid: process.pid,
    startedAt: new Date().toISOString(),
    artifactDir,
  }
  mkdirSync(dirname(endpointFile), { recursive: true })
  writeFileSync(endpointFile, `${JSON.stringify(endpoint, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
  const acl = await restrictFileToCurrentUser(endpointFile)
  if (!acl.ok) {
    clearInterval(pruneTimer)
    await new Promise((resolve) => server.close(() => resolve()))
    try { unlinkSync(endpointFile) } catch {}
    throw new Error(`凭据文件权限收紧失败：${acl.error}`)
  }
  log?.(`agent bridge listening at ${endpoint.url}`)

  return {
    url: endpoint.url,
    endpointFile,
    debugCheckpointTimers: () => checkpointTimers.size,
    listWorkflows: () => listWorkflows(workflowDir),
    deleteWorkflow: (name) => {
      const file = workflowPath(workflowDir, String(name ?? ''))
      try { unlinkSync(file) } catch { throw new Error(`workflow "${name}" not found`) }
      return { name }
    },
    runWorkflow: async (name, params = {}) => {
      const label = `妙招 · ${String(name ?? '').trim()}`.slice(0, 80)
      return await spaceQueue.run(spaceKeyOf(label), async () => {
        const state = await openSpace(label)
        state.inFlight += 1
        state.lastUsedAt = Date.now()
        clearCheckpointTimer(state)
        let ok = false
        try {
          const value = await callTool(state, viewHost, {
            space: label,
            tool: 'browser_workflow',
            args: { action: 'run', name, params },
          })
          ok = true
          return { ...value, space: label }
        } finally {
          state.inFlight -= 1
          state.lastUsedAt = Date.now()
          try {
            onAudit?.({
              at: new Date().toISOString(),
              space: label,
              tool: 'workflow_run',
              ok,
            })
          } catch {}
        }
      })
    },
    runToolkit: async (target, params = {}) => {
      const id = String(target?.id ?? '').trim()
      const name = String(target?.name ?? (typeof target === 'string' ? target : '')).trim()
      const label = `工具包 · ${name || id}`.slice(0, 80)
      return await spaceQueue.run(spaceKeyOf(label), async () => {
        const state = await openSpace(label)
        state.inFlight += 1
        state.lastUsedAt = Date.now()
        clearCheckpointTimer(state)
        let ok = false
        try {
          const value = await callTool(state, viewHost, {
            space: label,
            tool: 'browser_toolkit',
            args: { action: 'run', ...(id ? { id } : { name }), params },
          })
          ok = true
          return { ...value, space: label }
        } finally {
          state.inFlight -= 1
          state.lastUsedAt = Date.now()
          try {
            onAudit?.({
              at: new Date().toISOString(),
              space: label,
              tool: 'toolkit_run',
              ok,
            })
          } catch {}
        }
      })
    },
    close: async () => {
      clearInterval(pruneTimer)
      for (const state of spaces.values()) {
        state.closed = true
        clearCheckpointTimer(state)
      }
      await Promise.all([...spaces.values()].map(state => closeSpace(state.label).catch(() => {})))
      await new Promise((resolve) => server.close(() => resolve()))
      try { unlinkSync(endpointFile) } catch {}
    },
  }
}