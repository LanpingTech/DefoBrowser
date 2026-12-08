// 真实任务基准的任务目录（纯数据，不读写文件、无外部依赖）。
// 任务名唯一，steps 非空，tool 一律以 browser_ 开头，args 为对象。
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** 本地 fixture 任务的最小数量（不含线上任务）。 */
export const REAL_TASK_MIN = 30
/** live=true 时额外追加的公开页面任务数量。 */
export const REAL_TASK_LIVE_COUNT = 4
/** 任务集版本：任务增删或判定字段变化时递增，便于第三方对齐同一份口径。 */
export const CATALOG_VERSION = 3

const UPLOAD_NAME = 'defo-real-bench-upload.txt'

function siteRoot(fixture) {
  const base = String(fixture ?? '').trim()
  if (!base) return 'http://127.0.0.1/'
  return base.endsWith('/') ? base : `${base}/`
}

function uploadDefault(uploadPath) {
  const value = String(uploadPath ?? '').trim()
  return value || join(tmpdir(), UPLOAD_NAME)
}

// 现有 6 个本地任务原样保留（步骤与 check/custom 字段不变）。
function legacyFixtureTasks(root, uploadPath) {
  return [
    {
      name: '订单筛选与异步结果',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_fill', args: { fields: [{ selector: '#keyword', value: '咖啡杯' }] } },
        { tool: 'browser_select_option', args: { selector: '#status', value: 'paid' } },
        { tool: 'browser_click', args: { selector: '#filter' } },
        { tool: 'browser_click', args: { selector: '#later' } },
        { tool: 'browser_wait_for', args: { selector: '#later-ok', timeoutMs: 5000 } },
        { tool: 'browser_assert', args: { selector: '#later-ok', text: '结果已加载', timeoutMs: 3000 } },
        { tool: 'browser_assert', args: { selector: '#status', value: 'paid', timeoutMs: 2000 } },
      ],
    },
    {
      name: '悬停双击与下拉',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_hover', args: { selector: '#hover' } },
        { tool: 'browser_assert', args: { selector: '#hover-out', text: '已悬停' } },
        { tool: 'browser_double_click', args: { selector: '#dbl' } },
        { tool: 'browser_assert', args: { selector: '#dbl-out', text: '已双击' } },
      ],
    },
    {
      name: '角色定位与自然语言断言',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_click', args: { role: 'button', name: '筛选' } },
        { tool: 'browser_ai_query', args: { question: '标题是什么' }, check: 'aiTitle' },
        { tool: 'browser_ai_assert', args: { statement: '页面包含 订单工作台', timeoutMs: 1500 }, check: 'aiAssert' },
        { tool: 'browser_checkpoint', args: { action: 'get' }, check: 'checkpoint' },
      ],
    },
    {
      name: '上传校验',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_upload_file', args: { selector: '#file', filePath: uploadPath } },
        { tool: 'browser_assert', args: { selector: '#file', expression: undefined, timeoutMs: 2000 }, custom: 'upload' },
      ],
    },
    {
      name: '下载对账单',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_download', args: { url: `${root}file.txt` }, check: 'download' },
      ],
    },
    {
      name: '诊断与对话框',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_console', args: {}, check: 'console' },
        { tool: 'browser_network', args: { urlContains: '/missing', limit: 20 }, check: 'network' },
        { tool: 'browser_click', args: { selector: '#dialog' } },
        { tool: 'browser_dialog', args: { action: 'inspect' }, check: 'dialog' },
      ],
    },
  ]
}

// 新增的本地任务：覆盖 open/assert、交互、等待、读取、产物、诊断、批量、错误与多标签。
function extraFixtureTasks(root, uploadPath) {
  return [
    {
      name: '打开页面并断言标题表达式',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_assert', args: { expression: `document.title === 'Defo Real Benchmark'`, timeoutMs: 5000 } },
      ],
    },
    {
      name: '标题标签与主标题文本',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_assert', args: { selector: 'title', text: 'Defo Real Benchmark', timeoutMs: 3000 } },
        { tool: 'browser_assert', args: { selector: 'h1', text: '订单工作台', timeoutMs: 3000 } },
        { tool: 'browser_assert', args: { selector: 'h1', state: 'visible', timeoutMs: 2000 } },
      ],
    },
    {
      name: '关键词输入与值断言',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_fill', args: { fields: [{ selector: '#keyword', value: '咖啡杯' }] } },
        { tool: 'browser_assert', args: { selector: '#keyword', value: '咖啡杯', timeoutMs: 2000 } },
        { tool: 'browser_fill', args: { fields: [{ selector: '#keyword', value: '保温杯' }] } },
        { tool: 'browser_assert', args: { selector: '#keyword', value: '保温杯', timeoutMs: 2000 } },
      ],
    },
    {
      name: '键盘输入与回车提交',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_click', args: { selector: '#keyword' } },
        { tool: 'browser_type', args: { text: '键盘输入' } },
        { tool: 'browser_press_key', args: { key: 'Enter' } },
        { tool: 'browser_assert', args: { selector: '#keyword', value: '键盘输入', timeoutMs: 2000 } },
      ],
    },
    {
      name: '下拉选项全量切换',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_select_option', args: { selector: '#status', value: 'paid' } },
        { tool: 'browser_assert', args: { selector: '#status', value: 'paid', timeoutMs: 2000 } },
        { tool: 'browser_select_option', args: { selector: '#status', value: 'done' } },
        { tool: 'browser_assert', args: { selector: '#status', value: 'done', timeoutMs: 2000 } },
        { tool: 'browser_select_option', args: { selector: '#status', value: 'all' } },
        { tool: 'browser_assert', args: { selector: '#status', value: 'all', timeoutMs: 2000 } },
      ],
    },
    {
      name: '点击筛选按钮并断言可见',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_click', args: { selector: '#filter' } },
        { tool: 'browser_assert', args: { selector: '#filter', state: 'visible', timeoutMs: 2000 } },
        { tool: 'browser_assert', args: { selector: 'h1', text: '订单工作台', timeoutMs: 2000 } },
      ],
    },
    {
      name: '按文本定位点击',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_click', args: { text: '筛选' } },
        { tool: 'browser_assert', args: { selector: '#filter', state: 'visible', timeoutMs: 2000 } },
      ],
    },
    {
      name: '悬停反馈断言',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_hover', args: { selector: '#hover' } },
        { tool: 'browser_assert', args: { selector: '#hover-out', text: '已悬停', timeoutMs: 3000 } },
      ],
    },
    {
      name: '双击反馈断言',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_double_click', args: { selector: '#dbl' } },
        { tool: 'browser_assert', args: { selector: '#dbl-out', text: '已双击', timeoutMs: 3000 } },
      ],
    },
    {
      name: '页面滚动与位置断言',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_scroll', args: { deltaY: 600 } },
        { tool: 'browser_assert', args: { expression: `typeof window.scrollY === 'number'`, timeoutMs: 2000 } },
        { tool: 'browser_scroll', args: { deltaY: -600 } },
        { tool: 'browser_assert', args: { selector: 'h1', text: '订单工作台', timeoutMs: 2000 } },
      ],
    },
    {
      name: '等待异步元素出现',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_assert', args: { selector: '#later-ok', state: 'detached', timeoutMs: 1000 } },
        { tool: 'browser_click', args: { selector: '#later' } },
        { tool: 'browser_wait_for', args: { selector: '#later-ok', timeoutMs: 6000 } },
        { tool: 'browser_assert', args: { selector: '#later-ok', text: '结果已加载', timeoutMs: 2000 } },
      ],
    },
    {
      name: '等待函数条件成立',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_click', args: { selector: '#later' } },
        {
          tool: 'browser_wait_for',
          args: { kind: 'function', expression: `!!document.querySelector('#later-ok')`, timeoutMs: 6000 },
        },
        { tool: 'browser_assert', args: { selector: '#later-ok', text: '结果已加载', timeoutMs: 2000 } },
      ],
    },
    {
      name: 'URL 变化与等待 URL',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_execute', args: { script: `location.hash = '#/bench-step-2'; return location.href` } },
        { tool: 'browser_wait_for', args: { urlContains: '#/bench-step-2', timeoutMs: 5000 } },
        { tool: 'browser_assert', args: { urlContains: '#/bench-step-2', timeoutMs: 2000 } },
      ],
    },
    {
      name: '前进后退与刷新',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_execute', args: { script: `location.hash = '#/nav-a'; return location.href` } },
        { tool: 'browser_wait_for', args: { urlContains: '#/nav-a', timeoutMs: 5000 } },
        { tool: 'browser_back', args: {} },
        { tool: 'browser_assert', args: { expression: `!location.href.includes('#/nav-a')`, timeoutMs: 4000 } },
        { tool: 'browser_forward', args: {} },
        { tool: 'browser_wait_for', args: { urlContains: '#/nav-a', timeoutMs: 5000 } },
        { tool: 'browser_reload', args: {} },
        { tool: 'browser_assert', args: { selector: 'h1', text: '订单工作台', timeoutMs: 5000 } },
      ],
    },
    {
      name: '快照与差异快照',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_snapshot', args: { limit: 40 } },
        { tool: 'browser_snapshot', args: { diff: true, limit: 40 } },
        { tool: 'browser_assert', args: { selector: 'h1', text: '订单工作台', timeoutMs: 2000 } },
      ],
    },
    {
      name: '页面内容读取',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_content', args: { format: 'markdown' } },
        { tool: 'browser_content', args: { format: 'txt', selector: 'h1' } },
        { tool: 'browser_assert', args: { selector: 'h1', text: '订单工作台', timeoutMs: 2000 } },
      ],
    },
    {
      name: '整页与可视区截图',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_screenshot', args: {} },
        { tool: 'browser_screenshot', args: { fullPage: true } },
        { tool: 'browser_assert', args: { selector: 'h1', text: '订单工作台', timeoutMs: 2000 } },
      ],
    },
    {
      name: '导出页面 PDF',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_pdf', args: {} },
        { tool: 'browser_pdf', args: { landscape: true } },
      ],
    },
    {
      name: '控制台错误采集',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_console', args: {}, check: 'console' },
        { tool: 'browser_console', args: { level: 'error', limit: 20 } },
      ],
    },
    {
      name: '网络请求采集',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_network', args: { urlContains: '/missing', limit: 20 }, check: 'network' },
        { tool: 'browser_network', args: { limit: 30 } },
      ],
    },
    {
      name: '对话框检查',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_click', args: { selector: '#dialog' } },
        { tool: 'browser_dialog', args: { action: 'inspect' }, check: 'dialog' },
      ],
    },
    {
      name: '对话框策略后继续操作',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_dialog', args: { action: 'dismiss' } },
        { tool: 'browser_click', args: { selector: '#dialog' } },
        { tool: 'browser_assert', args: { selector: 'h1', text: '订单工作台', timeoutMs: 3000 } },
      ],
    },
    {
      name: '上传文件名校验',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_upload_file', args: { selector: '#file', filePath: uploadPath } },
        { tool: 'browser_assert', args: { selector: '#file', expression: undefined, timeoutMs: 2000 }, custom: 'upload' },
        { tool: 'browser_assert', args: { selector: '#file', state: 'exists', timeoutMs: 2000 } },
      ],
    },
    {
      name: '下载内容与大小校验',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_download', args: { url: `${root}file.txt` }, check: 'download' },
        { tool: 'browser_assert', args: { selector: 'h1', text: '订单工作台', timeoutMs: 2000 } },
      ],
    },
    {
      name: '批量操作表单',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        {
          tool: 'browser_batch',
          args: {
            steps: [
              { tool: 'browser_fill', args: { fields: [{ selector: '#keyword', value: '批量' }] } },
              { tool: 'browser_select_option', args: { selector: '#status', value: 'done' } },
              { tool: 'browser_click', args: { selector: '#filter' } },
            ],
          },
        },
        { tool: 'browser_assert', args: { selector: '#keyword', value: '批量', timeoutMs: 2000 } },
        { tool: 'browser_assert', args: { selector: '#status', value: 'done', timeoutMs: 2000 } },
      ],
    },
    {
      name: '批量容错断言',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        {
          tool: 'browser_batch',
          args: {
            stopOnError: false,
            steps: [
              { tool: 'browser_assert', args: { selector: '#not-here', state: 'exists', timeoutMs: 300 } },
              { tool: 'browser_assert', args: { selector: 'h1', text: '订单工作台', timeoutMs: 2000 } },
            ],
          },
        },
        { tool: 'browser_assert', args: { selector: 'h1', text: '订单工作台', timeoutMs: 2000 } },
      ],
    },
    {
      name: '检查点历史',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_click', args: { selector: '#filter' } },
        { tool: 'browser_checkpoint', args: { action: 'get' }, check: 'checkpoint' },
        { tool: 'browser_assert', args: { selector: 'h1', text: '订单工作台', timeoutMs: 2000 } },
      ],
    },
    {
      name: '错误状态断言',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_assert', args: { selector: '#never-exists', state: 'detached', timeoutMs: 1500 } },
        { tool: 'browser_assert', args: { expression: `!document.querySelector('#error-banner')`, timeoutMs: 2000 } },
        { tool: 'browser_assert', args: { expression: `document.title !== '无法访问'`, timeoutMs: 2000 } },
        { tool: 'browser_console', args: { level: 'error', limit: 20 }, check: 'console' },
      ],
    },
    {
      name: '多标签列表',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_open', args: { url: `${root}?tab=2`, newTab: true } },
        { tool: 'browser_list_tabs', args: {} },
        { tool: 'browser_assert', args: { urlContains: '127.0.0.1', timeoutMs: 3000 } },
        { tool: 'browser_list_tabs', args: {} },
      ],
    },
    {
      name: '角色定位异步加载',
      steps: [
        { tool: 'browser_open', args: { url: root } },
        { tool: 'browser_click', args: { role: 'button', name: '加载结果' } },
        { tool: 'browser_wait_for', args: { selector: '#later-ok', timeoutMs: 6000 } },
        { tool: 'browser_assert', args: { selector: '#later-ok', text: '结果已加载', timeoutMs: 2000 } },
      ],
    },
  ]
}

const PINPOINT_TARGETS = [
  ['画布左上', '#pinpoint-missing-1', 'pinpoint-1', '画布左上角蓝色圆圈，圈内写着 pinpoint-1'],
  ['画布中上', '#pinpoint-missing-2', 'pinpoint-2', '画布上排中间蓝色圆圈，圈内写着 pinpoint-2'],
  ['画布右上', '#pinpoint-missing-3', 'pinpoint-3', '画布右上角蓝色圆圈，圈内写着 pinpoint-3'],
  ['画布左下', '#pinpoint-missing-4', 'pinpoint-4', '画布左下角蓝色圆圈，圈内写着 pinpoint-4'],
  ['画布中下', '#pinpoint-missing-5', 'pinpoint-5', '画布下排中间蓝色圆圈，圈内写着 pinpoint-5'],
  ['画布右下', '#pinpoint-missing-6', 'pinpoint-6', '画布右下角蓝色圆圈，圈内写着 pinpoint-6'],
  ['图形图标 A', '#pinpoint-missing-7', 'pinpoint-7', '浅蓝色方块，文字是“图形 A”'],
  ['图形图标 B', '#pinpoint-missing-8', 'pinpoint-8', '浅黄色方块，文字是“图形 B”'],
  ['SVG 图标', '#pinpoint-missing-9', 'pinpoint-9', '绿色椭圆图形'],
  ['图片热点', '#pinpoint-missing-10', 'pinpoint-10', '紫色方块，文字是“热点”'],
]

// 这些任务刻意使用不存在的 DOM 选择器，只能通过人工指认完成；
// 默认无人值守基准不跑，加 --manual 且不设 DEFO_AGENT_AUTO_APPROVE 才执行。
// target 是给可选模型指认的可见描述，人工指认不依赖它。
function pinpointTasks(root) {
  return PINPOINT_TARGETS.map(([label, selector, expected, target]) => ({
    name: `视觉兜底 · ${label}`,
    manual: true,
    steps: [
      { tool: 'browser_open', args: { url: root } },
      { tool: 'browser_click', args: { selector, target } },
      { tool: 'browser_assert', args: { selector: '#pinpoint-out', text: expected, timeoutMs: 3000 } },
    ],
  }))
}

// live=true 时追加的公开页面任务。
function liveTasks() {
  return [
    {
      name: '线上示例页',
      steps: [
        { tool: 'browser_open', args: { url: 'https://example.com/' } },
        { tool: 'browser_assert', args: { expression: `document.title.toLowerCase().includes('example')`, timeoutMs: 8000 } },
      ],
    },
    {
      name: '线上搜索页',
      steps: [
        { tool: 'browser_open', args: { url: 'https://www.bing.com/search?q=Defo%E6%99%BA%E8%83%BD%E6%B5%8F%E8%A7%88%E5%99%A8' } },
        // Bing 会 302 到 cn.bing.com，容器在跳转前后两种形态都可能出现，放宽选择器并加长等待。
        { tool: 'browser_assert', args: { selector: '#b_results, #b_content, main', state: 'exists', timeoutMs: 15000 } },
      ],
    },
    {
      name: '线上百科页面',
      steps: [
        { tool: 'browser_open', args: { url: 'https://zh.wikipedia.org/wiki/Web%E6%B5%8F%E8%A7%88%E5%99%A8' } },
        { tool: 'browser_assert', args: { selector: '#firstHeading, h1', state: 'exists', timeoutMs: 15000 } },
      ],
    },
    {
      name: '线上开发文档',
      steps: [
        { tool: 'browser_open', args: { url: 'https://developer.mozilla.org/zh-CN/docs/Web/JavaScript' } },
        { tool: 'browser_assert', args: { selector: 'h1', state: 'exists', timeoutMs: 15000 } },
      ],
    },
  ]
}

/**
 * 构建真实任务基准的任务列表。
 * @param {{ fixture?: string, uploadPath?: string, live?: boolean }} [options]
 * @returns {Array<{ name: string, steps: Array<{ tool: string, args: object, check?: string, custom?: string }> }>}
 */
export function buildRealBenchTasks({ fixture, uploadPath, live = false } = {}) {
  const root = siteRoot(fixture)
  const upload = uploadDefault(uploadPath)
  const tasks = [...legacyFixtureTasks(root, upload), ...extraFixtureTasks(root, upload), ...pinpointTasks(root)]
  if (live === true) tasks.push(...liveTasks())
  return tasks
}
