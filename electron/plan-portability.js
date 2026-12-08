import { normalizeToolkitSite } from './toolkit-runner.js'

export const PLAN_SCHEMA_VERSION = 1
export const PLAN_FILE_KIND = 'defo-plan'
export const MAX_PLAN_COUNT = 100
export const MAX_PLAN_STEPS = 40
export const MAX_PLAN_STEP_BYTES = 20 * 1024
export const PLAN_CONFLICT_STRATEGIES = ['overwrite', 'rename', 'skip']

// 导入是外部数据入口：只接受已知的 browser_* 工具，递归工具（如 batch）也按同一白名单检查。
export const KNOWN_PLAN_TOOLS = new Set([
  'browser_ai_assert',
  'browser_ai_query',
  'browser_assert',
  'browser_back',
  'browser_batch',
  'browser_checkpoint',
  'browser_click',
  'browser_click_ref',
  'browser_close_tab',
  'browser_console',
  'browser_content',
  'browser_dialog',
  'browser_double_click',
  'browser_download',
  'browser_drag',
  'browser_execute',
  'browser_fill',
  'browser_forward',
  'browser_handoff',
  'browser_hover',
  'browser_list_tabs',
  'browser_list_tasks',
  'browser_memory',
  'browser_network',
  'browser_open',
  'browser_pdf',
  'browser_press_key',
  'browser_reload',
  'browser_screenshot',
  'browser_scroll',
  'browser_select_option',
  'browser_snapshot',
  'browser_stop',
  'browser_switch_tab',
  'browser_type',
  'browser_upload_file',
  'browser_wait_for',
])

const APPROVAL_KEYS = new Set(['allow', 'approve', 'autoApprove', 'auto_approve', 'policy'])

function clean(value) {
  return String(value ?? '').trim()
}

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function stripApprovalFields(value) {
  if (Array.isArray(value)) return value.map(stripApprovalFields)
  if (!isPlainObject(value)) return value
  const output = {}
  for (const [key, entry] of Object.entries(value)) {
    if (APPROVAL_KEYS.has(key)) continue
    output[key] = stripApprovalFields(entry)
  }
  return output
}

function normalizeStep(raw, path) {
  if (!isPlainObject(raw)) throw new Error(`${path} 必须是对象`)
  const tool = clean(raw.tool)
  if (!KNOWN_PLAN_TOOLS.has(tool)) throw new Error(`${path} 使用了未允许的工具：${tool || '(空)'}`)
  const args = stripApprovalFields(isPlainObject(raw.args) ? raw.args : {})
  if (!isPlainObject(args)) throw new Error(`${path}.args 必须是对象`)
  // batch / workflow 风格的嵌套步骤同样必须过白名单。
  if (Array.isArray(args.steps)) {
    args.steps = args.steps.map((step, index) => normalizeStep(step, `${path}.args.steps[${index}]`))
  }
  const json = JSON.stringify(args)
  if (Buffer.byteLength(json, 'utf8') > MAX_PLAN_STEP_BYTES) throw new Error(`${path}.args 超过 20KB`)
  return { tool, args: JSON.parse(json) }
}

function normalizeSteps(value, path) {
  if (!Array.isArray(value) || value.length === 0) throw new Error(`${path} 必须是非空数组`)
  if (value.length > MAX_PLAN_STEPS) throw new Error(`${path} 最多 ${MAX_PLAN_STEPS} 步`)
  return value.map((step, index) => normalizeStep(step, `${path}[${index}]`))
}

function normalizePlan(raw, index) {
  if (!isPlainObject(raw)) throw new Error(`plans[${index}] 必须是对象`)
  const type = clean(raw.type)
  if (type !== 'toolkit' && type !== 'workflow') throw new Error(`plans[${index}].type 必须是 toolkit 或 workflow`)
  const name = clean(raw.name)
  if (!name || [...name].length > 80) throw new Error(`plans[${index}].name 不能为空且最多 80 字`)
  const steps = normalizeSteps(raw.steps, `plans[${index}].steps`)
  if (type === 'toolkit') {
    const site = normalizeToolkitSite(raw.site)
    if (!site) throw new Error(`plans[${index}].site 必须是合法站点`)
    return {
      type,
      site,
      name,
      enabled: raw.enabled !== false,
      steps,
      ...(clean(raw.notes) ? { notes: clean(raw.notes).slice(0, 1000) } : {}),
    }
  }
  const site = normalizeToolkitSite(raw.site)
  return {
    type,
    ...(site ? { site } : {}),
    name,
    enabled: raw.enabled !== false,
    steps,
  }
}

export function encodePlanFile(plans, { appVersion = '' } = {}) {
  const list = (Array.isArray(plans) ? plans : []).map((plan, index) => normalizePlan(plan, index))
  if (list.length === 0) throw new Error('没有可导出的方案')
  if (list.length > MAX_PLAN_COUNT) throw new Error(`一次最多导出 ${MAX_PLAN_COUNT} 个方案`)
  return `${JSON.stringify({
    kind: PLAN_FILE_KIND,
    schemaVersion: PLAN_SCHEMA_VERSION,
    appVersion: clean(appVersion),
    exportedAt: new Date().toISOString(),
    plans: list,
  }, null, 2)}\n`
}

export function decodePlanFile(text) {
  let value
  try { value = JSON.parse(String(text ?? '')) } catch { throw new Error('方案文件不是合法 JSON') }
  if (!isPlainObject(value)) throw new Error('方案文件顶层必须是对象')
  if (value.kind !== PLAN_FILE_KIND) throw new Error('不是 Defo 方案文件')
  if (Number(value.schemaVersion) !== PLAN_SCHEMA_VERSION) throw new Error(`不支持的方案版本：${value.schemaVersion ?? '(空)'}`)
  if (!Array.isArray(value.plans) || value.plans.length === 0) throw new Error('方案文件里没有方案')
  if (value.plans.length > MAX_PLAN_COUNT) throw new Error(`一次最多导入 ${MAX_PLAN_COUNT} 个方案`)
  return {
    appVersion: clean(value.appVersion),
    exportedAt: clean(value.exportedAt),
    plans: value.plans.map((plan, index) => normalizePlan(plan, index)),
  }
}

export function planConflictKey(plan) {
  return `${plan.type}:${plan.type === 'toolkit' ? plan.site : ''}:${plan.name}`
}

// 回收站恢复也走同一套白名单，避免被篡改的旧文件绕过方案校验。
export function sanitizePlanSteps(value, path = 'steps') {
  return normalizeSteps(value, path)
}
