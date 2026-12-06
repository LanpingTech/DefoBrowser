import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CATALOG_VERSION, REAL_TASK_MIN, buildRealBenchTasks } from '../benchmarks/real-tasks-catalog.mjs'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
const BENCH = join(REPO, 'benchmarks', 'real-tasks.mjs')

const FIXTURE_NAMES = [
  '订单筛选与异步结果',
  '悬停双击与下拉',
  '角色定位与自然语言断言',
  '上传校验',
  '下载对账单',
  '诊断与对话框',
]
const LIVE_NAMES = ['线上示例页', '线上搜索页']
const FIXTURE = 'http://127.0.0.1:43210/'
const UPLOAD = 'C:\\Temp\\defo-real-bench-upload.txt'

test('live=false 只返回本地 fixture 任务且不少于 30 个', () => {
  const tasks = buildRealBenchTasks({ fixture: FIXTURE, uploadPath: UPLOAD })
  assert.ok(tasks.length >= REAL_TASK_MIN, `expected >= ${REAL_TASK_MIN}, got ${tasks.length}`)
  assert.equal(tasks.length >= 30, true)
  for (const task of tasks) {
    for (const step of task.steps) {
      const url = step.args?.url
      if (typeof url === 'string') assert.ok(url.startsWith(FIXTURE), `${task.name} 混入了非 fixture URL: ${url}`)
    }
  }
  const names = new Set(tasks.map(task => task.name))
  for (const name of LIVE_NAMES) assert.equal(names.has(name), false, `live=false 不应包含 ${name}`)
})

test('live=true 追加 4 个公开页面任务且不少于 34 个', () => {
  const local = buildRealBenchTasks({ fixture: FIXTURE, uploadPath: UPLOAD })
  const live = buildRealBenchTasks({ fixture: FIXTURE, uploadPath: UPLOAD, live: true })
  assert.ok(live.length >= 34, `expected >= 34, got ${live.length}`)
  assert.equal(live.length - local.length, 4)
  const names = new Set(live.map(task => task.name))
  for (const name of LIVE_NAMES) assert.equal(names.has(name), true, `live=true 缺少 ${name}`)
  assert.deepEqual([...names].includes('线上百科页面'), true)
  assert.deepEqual([...names].includes('线上开发文档'), true)
})

test('任务结构合法：名字唯一、steps 非空、tool 前缀、args 为对象', () => {
  const tasks = buildRealBenchTasks({ fixture: FIXTURE, uploadPath: UPLOAD, live: true })
  const seen = new Set()
  for (const task of tasks) {
    assert.equal(typeof task.name, 'string')
    assert.ok(task.name.trim().length > 0, 'task name 不能为空')
    assert.equal(seen.has(task.name), false, `重复任务名: ${task.name}`)
    seen.add(task.name)
    assert.ok(Array.isArray(task.steps) && task.steps.length > 0, `${task.name} 的 steps 不能为空`)
    for (const step of task.steps) {
      assert.equal(typeof step.tool, 'string', `${task.name} 的 tool 必须是字符串`)
      assert.ok(step.tool.startsWith('browser_'), `${task.name} 的 tool 前缀错误: ${step.tool}`)
      assert.equal(typeof step.args, 'object', `${task.name} 的 args 必须是对象`)
      assert.notEqual(step.args, null)
      assert.equal(Array.isArray(step.args), false)
      if (step.check !== undefined) assert.equal(typeof step.check, 'string')
      if (step.custom !== undefined) assert.equal(typeof step.custom, 'string')
    }
  }
})

test('视觉兜底任务全部标记为 manual 且使用必失败选择器', () => {
  const tasks = buildRealBenchTasks({ fixture: FIXTURE, uploadPath: UPLOAD, live: true })
  const manual = tasks.filter(task => task.manual === true)
  assert.equal(manual.length, 10)
  for (const task of manual) {
    assert.match(task.name, /^视觉兜底 · /)
    const click = task.steps.find(step => step.tool === 'browser_click')
    assert.ok(click?.args?.selector?.startsWith('#pinpoint-missing-'), `${task.name} 缺少必失败选择器`)
    assert.equal(task.steps.some(step => step.tool === 'browser_assert'), true)
  }
})

test('现有 8 个任务名全部保留', () => {
  const local = new Set(buildRealBenchTasks({ fixture: FIXTURE, uploadPath: UPLOAD }).map(task => task.name))
  const live = new Set(buildRealBenchTasks({ fixture: FIXTURE, uploadPath: UPLOAD, live: true }).map(task => task.name))
  for (const name of FIXTURE_NAMES) assert.equal(local.has(name), true, `缺少原有任务 ${name}`)
  for (const name of [...FIXTURE_NAMES, ...LIVE_NAMES]) assert.equal(live.has(name), true, `缺少原有任务 ${name}`)
})

test('保留原有的 check/custom 字段', () => {
  const tasks = buildRealBenchTasks({ fixture: FIXTURE, uploadPath: UPLOAD })
  const byName = new Map(tasks.map(task => [task.name, task]))
  const checks = byName.get('角色定位与自然语言断言').steps.map(step => step.check).filter(Boolean)
  assert.deepEqual(checks, ['aiTitle', 'aiAssert', 'checkpoint'])
  assert.equal(byName.get('上传校验').steps.some(step => step.custom === 'upload'), true)
  assert.equal(byName.get('上传校验').steps.some(step => step.args?.filePath === UPLOAD), true)
  assert.equal(byName.get('下载对账单').steps.some(step => step.check === 'download'), true)
  const diag = byName.get('诊断与对话框').steps.map(step => step.check).filter(Boolean)
  assert.deepEqual(diag, ['console', 'network', 'dialog'])
})

test('覆盖关键能力：交互、等待、产物、诊断、批量、错误与多标签', () => {
  const tasks = buildRealBenchTasks({ fixture: FIXTURE, uploadPath: UPLOAD })
  const tools = new Set(tasks.flatMap(task => task.steps.map(step => step.tool)))
  for (const tool of [
    'browser_open',
    'browser_assert',
    'browser_fill',
    'browser_select_option',
    'browser_click',
    'browser_hover',
    'browser_double_click',
    'browser_scroll',
    'browser_wait_for',
    'browser_snapshot',
    'browser_content',
    'browser_screenshot',
    'browser_pdf',
    'browser_console',
    'browser_network',
    'browser_dialog',
    'browser_upload_file',
    'browser_download',
    'browser_batch',
    'browser_checkpoint',
    'browser_list_tabs',
  ]) {
    assert.equal(tools.has(tool), true, `任务目录缺少 ${tool}`)
  }
  const waits = tasks.flatMap(task => task.steps.filter(step => step.tool === 'browser_wait_for'))
  assert.equal(waits.some(step => typeof step.args.selector === 'string'), true, '缺少按 selector 等待')
  assert.equal(waits.some(step => step.args.kind === 'function'), true, '缺少按函数等待')
  assert.equal(waits.some(step => typeof step.args.urlContains === 'string'), true, '缺少按 URL 等待')
  const asserts = tasks.flatMap(task => task.steps.filter(step => step.tool === 'browser_assert'))
  assert.equal(asserts.some(step => step.args.state === 'detached'), true, '缺少错误/缺失断言')
  assert.equal(asserts.some(step => typeof step.args.urlContains === 'string'), true, '缺少 URL 变化断言')
})

function runNode(args, env = {}) {
  return new Promise(resolve => {
    execFile(process.execPath, args, {
      cwd: REPO,
      env: { ...process.env, ...env, DEFO_AGENT_ENDPOINT: '' },
      timeout: 60_000,
    }, (error, stdout, stderr) => {
      resolve({ code: error?.code ?? 0, stdout: String(stdout ?? ''), stderr: String(stderr ?? '') })
    })
  })
}

test('任务集版本号与 --list --json 输出的数量一致', async () => {
  assert.equal(Number.isInteger(CATALOG_VERSION), true)
  assert.ok(CATALOG_VERSION >= 1)
  const result = await runNode([BENCH, '--list', '--json'])
  assert.equal(result.code, 0, result.stderr)
  const catalog = JSON.parse(result.stdout)
  assert.equal(catalog.catalogVersion, CATALOG_VERSION)
  assert.equal(catalog.live, true)
  assert.equal(catalog.count, catalog.tasks.length)
  assert.ok(catalog.count >= 34)
  assert.equal(catalog.manualCount, 10)
  assert.equal(new Set(catalog.tasks).size, catalog.tasks.length, '任务集存在重复任务名')
})

test('--list --no-live --json 同样带版本号且不含线上任务', async () => {
  const result = await runNode([BENCH, '--list', '--no-live', '--json'])
  assert.equal(result.code, 0, result.stderr)
  const catalog = JSON.parse(result.stdout)
  assert.equal(catalog.catalogVersion, CATALOG_VERSION)
  assert.equal(catalog.live, false)
  assert.equal(catalog.count, catalog.tasks.length)
  assert.ok(catalog.count >= 30)
  assert.equal(catalog.manualCount, 10)
  for (const name of LIVE_NAMES) assert.equal(catalog.tasks.includes(name), false)
})

test('--list 不需要 endpoint，直接输出任务名 JSON 数组', async () => {
  const result = await runNode([BENCH, '--list'])
  assert.equal(result.code, 0, result.stderr)
  const names = JSON.parse(result.stdout)
  assert.equal(Array.isArray(names), true)
  assert.ok(names.length >= 34, `expected >= 34 names, got ${names.length}`)
  for (const name of names) assert.equal(typeof name, 'string')
  assert.equal(new Set(names).size, names.length, '--list 输出存在重复任务名')
})

test('--list --no-live 只列出本地任务且不少于 30 个', async () => {
  const result = await runNode([BENCH, '--list', '--no-live'])
  assert.equal(result.code, 0, result.stderr)
  const names = JSON.parse(result.stdout)
  assert.ok(names.length >= 30, `expected >= 30 names, got ${names.length}`)
  for (const name of LIVE_NAMES) assert.equal(names.includes(name), false, `--no-live 不应列出 ${name}`)
})
