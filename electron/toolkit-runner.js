// 站点工具包（site toolkit）的纯逻辑层。
//
// 这里只做判断和组装，不执行任何浏览器动作，因此可以脱离 Electron 单测覆盖。
// 真正的执行链路在 electron/agent-server.js 的 browser_toolkit 分支里，
// 每一步仍然走原有的站点策略与人工审批。

export const TOOLKIT_ACTIONS = ['list', 'get', 'run', 'save', 'enable', 'disable', 'delete']

// 工具包动作对应的策略类别，交给站点策略决定是否放行。
const ACTION_CATEGORY = {
  list: 'read',
  get: 'read',
  run: 'execute',
  save: 'interact',
  enable: 'interact',
  disable: 'interact',
  delete: 'interact',
}

// 只允许浏览器工具名，与 site-learnings.js 的校验保持一致。
const TOOL_NAME = /^browser_[a-z0-9_]+$/

export function normalizeToolkitAction(value) {
  const text = String(value ?? 'list').trim().toLowerCase()
  return TOOLKIT_ACTIONS.includes(text) ? text : ''
}

export function toolkitActionCategory(action) {
  return ACTION_CATEGORY[normalizeToolkitAction(action)] ?? 'read'
}

// 浏览器内部页面和本地文件不算站点。
const NON_SITE_SCHEME = /^(?:about|blob|chrome|chrome-error|chrome-extension|data|devtools|edge|file|filesystem|javascript|view-source):/i

// 统一站点写法：去协议、去 www、去端口、小写。
// 只认 http/https：浏览器错误页（chrome-error://…）不算站点。
export function normalizeToolkitSite(value) {
  const text = String(value ?? '').trim().toLowerCase()
  if (!text) return ''
  if (NON_SITE_SCHEME.test(text)) return ''
  let host = text
  if (/^[a-z][a-z0-9+.-]*:\/\//.test(host)) {
    if (!/^https?:\/\//.test(host)) return ''
    try {
      host = new URL(host).hostname
    } catch {
      return ''
    }
  } else {
    host = host.split(/[/?#]/)[0]
    if (!host.startsWith('[')) host = host.replace(/:\d+$/, '')
  }
  host = host.replace(/\.$/, '').replace(/^www\./, '')
  return host
}

// 列表输出不带步骤参数，避免把表单内容之类的数据塞进对话上下文。
export function summarizeToolkit(item) {
  return {
    id: item.id,
    site: item.site,
    name: item.name,
    version: item.version,
    enabled: item.enabled,
    steps: Array.isArray(item.steps) ? item.steps.length : 0,
    notes: item.notes ?? '',
    updatedAt: item.updatedAt ?? '',
  }
}

// 按 id 优先、其次按名称（可选按站点收窄）定位一个工具包。
export function findToolkit(items, { id, name, site } = {}) {
  const list = Array.isArray(items) ? items : []
  const key = String(id ?? '').trim()
  if (key) {
    const found = list.find(item => item?.id === key)
    if (found) return found
  }
  const label = String(name ?? '').trim()
  if (!label) return undefined
  const matched = list.filter(item => item?.name === label)
  if (matched.length === 0) return undefined
  const targetSite = normalizeToolkitSite(site)
  if (targetSite) {
    const scoped = matched.find(item => normalizeToolkitSite(item?.site) === targetSite)
    if (scoped) return scoped
  }
  return matched[0]
}

// 判断工具包是否会先导航到目标站点。
function opensToolkitSite(steps) {
  return steps.some(step => {
    if (step?.tool !== 'browser_open') return false
    const url = String(step?.args?.url ?? '')
    if (!/^https?:\/\//i.test(url)) return false
    return normalizeToolkitSite(url) !== ''
  })
}

// 调用前的三道闸：启用状态、步骤完整性、站点归属。
export function checkToolkitRunnable(toolkit, { activeSite = '' } = {}) {
  if (!toolkit) return { ok: false, code: 'not-found', reason: '站点工具包不存在' }
  if (toolkit.enabled !== true) {
    return { ok: false, code: 'disabled', reason: `站点工具包已停用：${toolkit.name}` }
  }
  const steps = Array.isArray(toolkit.steps) ? toolkit.steps : []
  if (steps.length === 0) {
    return { ok: false, code: 'empty', reason: `站点工具包没有可执行步骤：${toolkit.name}` }
  }
  const target = normalizeToolkitSite(toolkit.site)
  const host = normalizeToolkitSite(activeSite)
  if (host && host !== target) {
    // 工具包自带导航步骤时允许跨站执行，由该步骤负责跳转。
    if (opensToolkitSite(steps)) return { ok: true, code: 'ok', reason: '' }
    return {
      ok: false,
      code: 'site-mismatch',
      reason: `站点工具包只适用于 ${target || '(未知站点)'}，当前页面是 ${host}`,
    }
  }
  return { ok: true, code: 'ok', reason: '' }
}

// 把会话里录到的动作整理成工具包步骤。
export function buildToolkitSteps(history) {
  const list = Array.isArray(history) ? history : []
  return list
    .filter(step => step && typeof step.tool === 'string' && TOOL_NAME.test(step.tool) && step.tool !== 'browser_toolkit')
    .slice(0, 40)
    .map(step => ({
      tool: step.tool,
      args: step.args && typeof step.args === 'object' ? step.args : {},
    }))
}

// 从步骤里推断站点：优先 browser_open 的地址。
export function inferToolkitSite(steps, fallback = '') {
  const list = Array.isArray(steps) ? steps : []
  for (const step of list) {
    if (step?.tool !== 'browser_open') continue
    const site = normalizeToolkitSite(step?.args?.url)
    if (site) return site
  }
  return normalizeToolkitSite(fallback)
}
