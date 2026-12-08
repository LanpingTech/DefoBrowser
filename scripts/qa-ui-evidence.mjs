import { desktopCapturer, screen, webContents } from 'electron'
import { createServer } from 'node:http'
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const DEMO_HTML = (version) => `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>Defo 示例商城</title>
<style>
  :root { color-scheme: light; }
  body { margin: 0; background: #f6f8fb; color: #1f2937; font: 14px/1.6 "Segoe UI", "Microsoft YaHei", sans-serif; }
  .wrap { max-width: 1040px; margin: 0 auto; padding: 28px 32px 48px; }
  .hero { display: flex; align-items: center; justify-content: space-between; gap: 24px; padding: 22px 24px; background: #fff; border: 1px solid #e3e8ef; border-radius: 14px; }
  .hero h1 { margin: 0 0 6px; font-size: 22px; }
  .hero p { margin: 0; color: #6b7280; }
  .pill { flex: none; padding: 6px 12px; border-radius: 999px; background: #eef9f2; color: #146c3a; font-size: 12px; font-weight: 600; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin-top: 18px; }
  .card { background: #fff; border: 1px solid #e3e8ef; border-radius: 12px; padding: 16px; }
  .card .k { color: #6b7280; font-size: 12px; }
  .card .v { margin-top: 6px; font-size: 22px; font-weight: 700; }
  table { width: 100%; margin-top: 18px; border-collapse: collapse; background: #fff; border: 1px solid #e3e8ef; border-radius: 12px; overflow: hidden; }
  th, td { padding: 10px 14px; border-bottom: 1px solid #eef1f5; text-align: left; font-size: 13px; }
  th { color: #6b7280; background: #f9fbfe; font-weight: 600; }
  tr:last-child td { border-bottom: 0; }
  .ok { color: #146c3a; font-weight: 600; }
  .wait { color: #7a4a00; font-weight: 600; }
</style>
</head>
<body>
<div class="wrap">
  <div class="hero">
    <div>
      <h1>示例商城 · 订单工作台</h1>
      <p>这是一个本地演示页面，用于展示 Defo 智能浏览器 ${version} 的三栏界面。</p>
    </div>
    <span class="pill">本地演示数据</span>
  </div>
  <div class="grid">
    <div class="card"><div class="k">今日订单</div><div class="v">128</div></div>
    <div class="card"><div class="k">待发货</div><div class="v">36</div></div>
    <div class="card"><div class="k">已完成</div><div class="v">92</div></div>
  </div>
  <table>
    <thead><tr><th>订单号</th><th>客户</th><th>金额</th><th>状态</th></tr></thead>
    <tbody>
      <tr><td>D20261205001</td><td>示例客户 A</td><td>¥ 268.00</td><td class="ok">已完成</td></tr>
      <tr><td>D20261205002</td><td>示例客户 B</td><td>¥ 1,024.00</td><td class="wait">待发货</td></tr>
      <tr><td>D20261205003</td><td>示例客户 C</td><td>¥ 59.90</td><td class="ok">已完成</td></tr>
    </tbody>
  </table>
</div>
</body>
</html>`

function round(value) {
  return Math.round(Number(value) * 10) / 10
}

function percentile(samples, p) {
  const values = samples.filter(value => Number.isFinite(value)).slice().sort((a, b) => a - b)
  if (values.length === 0) return null
  const index = Math.min(values.length - 1, Math.max(0, Math.ceil((p / 100) * values.length) - 1))
  return round(values[index])
}

function stats(samples) {
  const values = samples.filter(value => Number.isFinite(value))
  if (values.length === 0) return { n: 0, p50: null, p95: null, max: null, avg: null }
  return {
    n: values.length,
    p50: percentile(values, 50),
    p95: percentile(values, 95),
    max: round(Math.max(...values)),
    avg: round(values.reduce((sum, value) => sum + value, 0) / values.length),
  }
}

async function waitUntil(check, timeoutMs = 8000, intervalMs = 50) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      if (await check()) return true
    } catch {}
    await delay(intervalMs)
  }
  return false
}

async function waitForContents(contents, timeoutMs = 15000) {
  return waitUntil(async () => {
    if (!contents || contents.isDestroyed()) return false
    if (contents.isLoading()) return false
    return await contents.executeJavaScript('document.readyState', true) === 'complete'
  }, timeoutMs)
}

async function railEval(railView, expression) {
  return railView.webContents.executeJavaScript(expression, true)
}

function layoutProbeScript() {
  return `(() => {
    const specs = [
      ['task-clear-finished', '清理已完成'],
      ['workspace-clear-empty', '清理空工作区（12）'],
      ['workspace-rename', '重命名当前工作区'],
      ['workspace-remove', '删除当前工作区'],
      ['tabgroup-clear-empty', '清理空分组（12）'],
      ['workflow-clear-unscheduled', '清理未定时的妙招（12）'],
      ['password-clear', '清空'],
      ['artifact-clear', '清空下载'],
      ['agent-audit-clear', '清空调用记录'],
      ['human-cancel-all', '全部忽略'],
      ['refresh-artifacts', '刷新产物'],
      ['agent-policy', '站点权限'],
      ['agent-clear-approvals', '清除站点授权'],
      ['diag-refresh', '刷新'],
      ['diag-export', '导出'],
      ['trash-clear', '清空'],
    ]
    const buttons = {}
    for (const [id, label] of specs) {
      const element = document.getElementById(id)
      if (!element) {
        buttons[id] = { missing: true }
        continue
      }
      const previousHidden = element.hidden
      const previousText = element.textContent
      const humanSection = document.getElementById('human-section')
      const previousHumanHidden = humanSection ? humanSection.hidden : undefined
      if (id === 'human-cancel-all' && humanSection) humanSection.hidden = false
      element.hidden = false
      element.textContent = label
      const rect = element.getBoundingClientRect()
      const style = getComputedStyle(element)
      buttons[id] = {
        label,
        forcedVisible: previousHidden || previousHumanHidden === true,
        width: Math.round(rect.width * 10) / 10,
        height: Math.round(rect.height * 10) / 10,
        scrollWidth: element.scrollWidth,
        clientWidth: element.clientWidth,
        whiteSpace: style.whiteSpace,
        singleLine: rect.height <= 40,
        fits: element.scrollWidth <= element.clientWidth + 1,
        inViewport: rect.left >= -0.5 && rect.right <= innerWidth + 0.5,
      }
      element.hidden = previousHidden
      element.textContent = previousText
      if (id === 'human-cancel-all' && humanSection) humanSection.hidden = previousHumanHidden
    }
    const headOverlaps = []
    for (const section of document.querySelectorAll('section[data-section]')) {
      const headButtons = [...section.querySelectorAll('.section-head button')]
        .map(button => ({ id: button.id || button.textContent.trim(), rect: button.getBoundingClientRect() }))
        .filter(item => item.rect.width > 0)
      for (let i = 0; i < headButtons.length; i += 1) {
        for (let j = i + 1; j < headButtons.length; j += 1) {
          const a = headButtons[i].rect
          const b = headButtons[j].rect
          const overlap = a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
          if (overlap) headOverlaps.push([headButtons[i].id, headButtons[j].id])
        }
      }
    }
    const main = document.querySelector('main')
    return {
      viewport: { width: innerWidth, height: innerHeight },
      documentOverflowX: document.documentElement.scrollWidth - innerWidth,
      mainOverflowX: main ? main.scrollWidth - main.clientWidth : null,
      headOverlaps,
      buttons,
      allFits: Object.values(buttons).every(item => item.missing || (item.singleLine && item.fits && item.inViewport)),
    }
  })()`
}

async function captureWindow({ win, file }) {
  const [width, height] = win.getContentSize()
  const sources = await desktopCapturer.getSources({
    types: ['window'],
    thumbnailSize: { width: Math.max(800, width * 2), height: Math.max(600, height * 2) },
    fetchWindowIcons: false,
  })
  const mediaSourceId = typeof win.getMediaSourceId === 'function' ? win.getMediaSourceId() : ''
  const title = typeof win.getTitle === 'function' ? win.getTitle() : ''
  let source = (mediaSourceId ? sources.find(item => item.id === mediaSourceId) : undefined)
    ?? sources.find(item => /Defo|智能浏览器/i.test(item.name))
    ?? sources.find(item => title && item.name === title)
  if (source && !source.thumbnail.isEmpty()) {
    writeFileSync(file, source.thumbnail.toPNG())
    return { width: source.thumbnail.getSize().width, height: source.thumbnail.getSize().height, name: source.name }
  }
  // 无边框 BaseWindow 不一定出现在窗口捕获列表里，退化为整屏截图后按窗口边界裁剪。
  win.show()
  win.focus()
  await delay(250)
  const display = screen.getPrimaryDisplay()
  const screenSources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: {
      width: Math.round(display.bounds.width * (display.scaleFactor || 1)),
      height: Math.round(display.bounds.height * (display.scaleFactor || 1)),
    },
  })
  const screenSource = screenSources.find(item => item.display_id === String(display.id)) ?? screenSources[0]
  if (!screenSource || screenSource.thumbnail.isEmpty()) throw new Error('screen capture returned an empty image')
  const image = screenSource.thumbnail
  const content = win.getContentBounds()
  const scaleX = image.getSize().width / display.bounds.width
  const scaleY = image.getSize().height / display.bounds.height
  const cropped = image.crop({
    x: Math.max(0, Math.round((content.x - display.bounds.x) * scaleX)),
    y: Math.max(0, Math.round((content.y - display.bounds.y) * scaleY)),
    width: Math.max(1, Math.round(content.width * scaleX)),
    height: Math.max(1, Math.round(content.height * scaleY)),
  })
  if (cropped.isEmpty()) throw new Error('screen crop returned an empty image')
  writeFileSync(file, cropped.toPNG())
  return { width: cropped.getSize().width, height: cropped.getSize().height, name: 'screen-crop' }
}

async function captureContents(contents, file, rect) {
  const image = rect ? await contents.capturePage(rect) : await contents.capturePage()
  if (!image || image.isEmpty()) throw new Error('webContents capture returned an empty image')
  writeFileSync(file, image.toPNG())
  const size = image.getSize()
  return { width: size.width, height: size.height }
}

// 只截「模型预设」这一节：上面是用户自己的提供商列表，不能进证据。
async function capturePresetSection(settings, file) {
  await settings.executeJavaScript(`(() => {
    const section = document.getElementById('presets')?.closest('section')
    section?.scrollIntoView({ block: 'start' })
    return true
  })()`, true).catch(() => {})
  await delay(300)
  const rect = await settings.executeJavaScript(`(() => {
    const section = document.getElementById('presets')?.closest('section')
    if (!section) return null
    const r = section.getBoundingClientRect()
    const pageY = r.top + window.scrollY
    const top = Math.max(0, Math.floor(r.top) - 2)
    return {
      x: Math.max(0, Math.floor(r.left) - 2),
      y: Math.max(0, Math.floor(pageY) - 2),
      width: Math.min(window.innerWidth, Math.ceil(r.width) + 4),
      height: Math.max(40, Math.min(window.innerHeight - top, Math.ceil(r.height) + 4)),
    }
  })()`, true).catch(() => null)
  if (!rect) throw new Error('preset section rect not found')
  return captureContents(settings, file, rect)
}

async function waitForWebContents(match, timeoutMs = 8000) {
  let found
  await waitUntil(() => {
    found = webContents.getAllWebContents().find(contents => {
      if (contents.isDestroyed()) return false
      try { return match(contents) } catch { return false }
    })
    return Boolean(found)
  }, timeoutMs)
  return found
}

// 模型设置窗口要等右侧 Agent 面板就绪才会打开（否则报"服务尚未就绪"），
// 所以这里重试到它真的开出来为止，并把最后一次的错误原因记下来。
async function openModelSettingsWindow(ctx, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs
  let lastError = ''
  while (Date.now() < deadline) {
    const result = await ctx.railView.webContents
      .executeJavaScript('window.workbench.openModelSettings()', true)
      .catch(error => ({ ok: false, error: String(error?.message || error) }))
    if (result?.ok) return { ok: true, result }
    lastError = String(result?.error || 'unknown')
    await delay(400)
  }
  return { ok: false, error: lastError }
}

export async function runUiEvidence(ctx) {
  // 证据目录跟版本号走：升版后自动写到新目录，不会覆盖旧版本的证据。
  const version = String(ctx.version || '').trim() || '0.0.5'
  const outDir = join(ctx.root, 'docs', 'qa', version)
  mkdirSync(outDir, { recursive: true })
  const report = {
    generatedAt: new Date().toISOString(),
    version: ctx.version,
    notes: [
      '由 DEFO_QA_EVIDENCE=1 启动的真实应用生成。',
      '300/360px 按钮测量会临时把隐藏按钮设为可见并填入定长文案，用于验证排版，不代表真实业务状态。',
      '截图使用本地演示页面，未包含用户书签、密码或历史内容。',
      '模型设置截图只截取「模型预设」一节，刻意避开用户已配置的提供商列表。',
    ],
    layout: {},
    perf: {},
    screenshots: {},
    cleanup: {},
  }
  const originalWorkspace = ctx.workspaceStore.get().activeId
  const originalRailWidth = ctx.getRailWidth()
  const originalTheme = ctx.getThemeSource()
  const originalSections = await railEval(ctx.railView, 'localStorage.getItem("workbench.sectionState.v1")')
  let demoKeys = []
  let qaWorkspaceId = ''
  let server
  try {
    await waitForContents(ctx.railView.webContents)
    await waitForContents(ctx.topbarView.webContents)

    server = createServer((request, response) => {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
      response.end(DEMO_HTML(version))
    })
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const port = server.address().port
    const demoUrl = `http://127.0.0.1:${port}/`

    const workspace = ctx.createWorkspace(`${version} 界面验收`)
    qaWorkspaceId = workspace.id
    ctx.switchWorkspace(qaWorkspaceId)
    const key1 = ctx.createDemoTab(demoUrl, `Defo ${version} 示例`)
    await delay(700)
    const key2 = ctx.createDemoTab(`${demoUrl}?tab=2`, '订单筛选示例')
    await delay(700)
    demoKeys = [key1, key2].filter(Boolean)
    for (const tab of ctx.listHumanTabs()) {
      if ((tab.workspaceId || 'default') === qaWorkspaceId && !demoKeys.includes(tab.key)) {
        try { ctx.closeHumanTab(tab.key) } catch {}
      }
    }
    if (demoKeys[0]) ctx.viewHost.setVisibleTask(demoKeys[0])

    await railEval(ctx.railView, `(() => {
      for (const section of document.querySelectorAll('section[data-section]')) {
        section.classList.remove('collapsed')
      }
      return true
    })()`)
    await delay(200)
    const hintBefore = await railEval(ctx.railView, `(() => {
      const main = document.querySelector('main')
      const hint = document.getElementById('scroll-hint')
      return { hidden: hint.hidden, scrollHeight: main.scrollHeight, clientHeight: main.clientHeight }
    })()`)
    await railEval(ctx.railView, `(() => {
      for (const section of document.querySelectorAll('section[data-section]')) {
        if (!section.classList.contains('collapsed')) section.querySelector('.section-head')?.click()
      }
      return true
    })()`)
    await delay(200)
    const hintAfter = await railEval(ctx.railView, `(() => {
      const main = document.querySelector('main')
      const hint = document.getElementById('scroll-hint')
      return { hidden: hint.hidden, scrollHeight: main.scrollHeight, clientHeight: main.clientHeight }
    })()`)
    const afterOverflow = hintAfter.scrollHeight - hintAfter.clientHeight
    let hintAtBottom = null
    if (afterOverflow > 24) {
      await railEval(ctx.railView, `(() => { const main = document.querySelector('main'); main.scrollTop = main.scrollHeight; return true })()`)
      await delay(200)
      hintAtBottom = await railEval(ctx.railView, `document.getElementById('scroll-hint').hidden`)
      await railEval(ctx.railView, `(() => { const main = document.querySelector('main'); main.scrollTop = 0; return true })()`)
    }
    const beforeOverflow = hintBefore.scrollHeight - hintBefore.clientHeight
    report.scrollHint = {
      before: hintBefore,
      after: { ...hintAfter, overflow: afterOverflow },
      ...(hintAtBottom !== null ? { atBottom: { hidden: hintAtBottom } } : {}),
      pass: beforeOverflow > 24
        ? (afterOverflow > 24 ? hintAtBottom === true : hintAfter.hidden === true)
        : null,
    }
    await railEval(ctx.railView, `(() => {
      for (const section of document.querySelectorAll('section[data-section]')) {
        section.classList.remove('collapsed')
      }
      return true
    })()`)
    await delay(150)

    for (const width of [300, 360]) {
      ctx.setRailWidth(width)
      await delay(350)
      report.layout[width] = await railEval(ctx.railView, layoutProbeScript())
      try {
        report.screenshots[`rail-${width}`] = await captureContents(ctx.railView.webContents, join(outDir, `rail-${width}.png`))
      } catch (error) {
        report.screenshots[`rail-${width}`] = { error: String(error?.message || error) }
      }
    }
    ctx.setRailWidth(360)

    try {
      const beforeVertical = await railEval(ctx.railView, `window.workbench.uiSettings().then(result => result?.settings?.verticalTabs === true)`)
      ctx.setRailWidth(300)
      await railEval(ctx.railView, `window.workbench.setUiSetting('verticalTabs', true)`)
      await delay(300)
      report.layout['300-vertical'] = await railEval(ctx.railView, layoutProbeScript())
      report.screenshots['rail-300-vertical'] = await captureContents(ctx.railView.webContents, join(outDir, 'rail-300-vertical.png'))
      await railEval(ctx.railView, `window.workbench.setUiSetting('verticalTabs', ${beforeVertical === true})`)
      await delay(200)
    } catch (error) {
      report.verticalTabs = { error: String(error?.message || error) }
    }
    ctx.setRailWidth(360)

    // 站点工具包分区单独取证：滚动到该分区再截图，并复测这一屏的排版。
    try {
      const scrolled = await railEval(ctx.railView, `(() => {
        const section = document.querySelector('section[data-section="site-toolkits"]')
        if (!section) return false
        section.classList.remove('collapsed')
        const main = document.querySelector('main')
        if (!main) return false
        main.scrollTop = section.getBoundingClientRect().top + main.scrollTop - 8
        return true
      })()`)
      if (scrolled) {
        await delay(350)
        report.layout['site-toolkits'] = await railEval(ctx.railView, layoutProbeScript())
        report.screenshots['rail-site-toolkits'] = await captureContents(ctx.railView.webContents, join(outDir, 'rail-site-toolkits.png'))
      }
      await railEval(ctx.railView, `(() => { const main = document.querySelector('main'); if (main) main.scrollTop = 0; return true })()`)
      await delay(150)
    } catch (error) {
      report.siteToolkits = { error: String(error?.message || error) }
    }

    // 诊断与回收站分区：滚动到分区后截图，同时复测这一屏的排版。
    for (const sectionName of ['diagnostics', 'trash']) {
      try {
        const scrolled = await railEval(ctx.railView, `(() => {
          const section = document.querySelector('section[data-section="${sectionName}"]')
          if (!section) return false
          section.classList.remove('collapsed')
          const main = document.querySelector('main')
          if (!main) return false
          main.scrollTop = section.getBoundingClientRect().top + main.scrollTop - 8
          return true
        })()`)
        if (scrolled) {
          await delay(350)
          report.layout[sectionName] = await railEval(ctx.railView, layoutProbeScript())
          report.screenshots[`rail-${sectionName}`] = await captureContents(ctx.railView.webContents, join(outDir, `rail-${sectionName}.png`))
        }
        await railEval(ctx.railView, `(() => { const main = document.querySelector('main'); if (main) main.scrollTop = 0; return true })()`)
        await delay(150)
      } catch (error) {
        report[sectionName] = { error: String(error?.message || error) }
      }
    }

    // 模型设置窗口：预设卡片 + 本地探测状态 + 测试连接按钮（浅色）。
    try {
      const opened = await openModelSettingsWindow(ctx)
      if (!opened.ok) throw new Error(`model settings did not open: ${opened.error}`)
      const settings = await waitForWebContents(contents => contents.getURL().includes('model-settings.html') && !contents.isLoading())
      if (!settings) throw new Error('model settings window not found')
      const ready = await waitUntil(async () => {
        return await settings.executeJavaScript('document.querySelectorAll(".preset").length > 0', true).catch(() => false)
      }, 15000)
      if (!ready) throw new Error('preset cards did not render')
      await delay(400)
      report.modelSettings = await settings.executeJavaScript(`(() => {
        const cards = [...document.querySelectorAll('.preset')]
        const page = document.querySelector('.page')
        return {
          viewport: { width: innerWidth, height: innerHeight },
          overflowX: document.documentElement.scrollWidth - innerWidth,
          presetCount: cards.length,
          hint: document.getElementById('presetsHint')?.textContent || '',
          hasTestButton: Boolean(document.getElementById('test')),
          pageOverflowX: page ? page.scrollWidth - page.clientWidth : null,
          cards: cards.map(card => ({
            title: card.querySelector('.title')?.textContent || '',
            badge: card.querySelector('.badge')?.textContent || '',
            state: card.querySelector('.state')?.textContent || '',
            url: card.querySelector('.url')?.textContent || '',
            hasUseButton: Boolean(card.querySelector('.use')),
            fits: card.scrollWidth <= card.clientWidth + 1,
          })),
          allFits: cards.every(card => card.scrollWidth <= card.clientWidth + 1),
        }
      })()`, true)
      // 只截预设区，避免把用户已配置的提供商列表带进证据。
      try {
        report.screenshots.modelSettingsPresets = await capturePresetSection(settings, join(outDir, 'model-settings-presets.png'))
      } catch (error) {
        report.screenshots.modelSettingsPresets = { error: String(error?.message || error) }
      }
      await settings.executeJavaScript('window.modelSettings.close()', true).catch(() => {})
      await delay(250)
    } catch (error) {
      report.modelSettings = { error: String(error?.message || error) }
    }

    const tabSwitch = []
    if (demoKeys.length >= 2) {
      for (let index = 0; index < 20; index += 1) {
        const key = demoKeys[index % 2]
        const start = performance.now()
        ctx.viewHost.setVisibleTask(key)
        const record = ctx.viewHost.activeRecord()
        try {
          await record?.view.webContents.executeJavaScript('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))', true)
        } catch {}
        tabSwitch.push(performance.now() - start)
        await delay(60)
      }
    }
    report.perf.tabSwitch = stats(tabSwitch)

    const navigate = []
    for (let index = 0; index < 12; index += 1) {
      const target = `${demoUrl}?nav=${index}-${Date.now()}`
      const start = performance.now()
      const result = await ctx.viewHost.navigateActive(target)
      if (result?.ok) navigate.push(performance.now() - start)
      else await delay(200)
    }
    report.perf.navigate = stats(navigate)

    const panelOpen = []
    for (let index = 0; index < 10; index += 1) {
      ctx.closeContextPanel()
      await delay(180)
      const start = performance.now()
      ctx.showContextPanel('pages')
      const ready = await waitUntil(() => {
        const panel = ctx.getContextPanelWindow()
        return panel && !panel.isDestroyed() && !panel.webContents.isLoading()
      }, 8000)
      if (ready) panelOpen.push(performance.now() - start)
      ctx.closeContextPanel()
      await delay(180)
    }
    report.perf.contextPanel = stats(panelOpen)

    if (demoKeys[0]) ctx.viewHost.setVisibleTask(demoKeys[0])
    await delay(500)
    await railEval(ctx.railView, `(() => {
      const collapse = new Set(['human', 'login', 'passwords', 'bookmarks', 'agent-access', 'results'])
      for (const section of document.querySelectorAll('section[data-section]')) {
        section.classList.toggle('collapsed', collapse.has(section.dataset.section))
      }
      return true
    })()`)
    ctx.setRailWidth(360)
    await delay(500)
    try {
      const shot = await captureWindow({ win: ctx.win, file: join(outDir, `defo-${version}.png`) })
      copyFileSync(join(outDir, `defo-${version}.png`), join(ctx.root, 'docs', 'screenshot.png'))
      report.screenshots.window = shot
    } catch (error) {
      report.screenshots.window = { error: String(error?.message || error) }
    }

    try {
      ctx.setThemeSource('dark')
      await delay(800)
      report.screenshots.dark = await captureWindow({ win: ctx.win, file: join(outDir, 'dark-mode.png') })

      try {
        ctx.closeContextPanel()
        await delay(150)
        ctx.showContextPanel('pages')
        const ready = await waitUntil(() => {
          const panel = ctx.getContextPanelWindow()
          return panel && !panel.isDestroyed() && !panel.webContents.isLoading()
        }, 8000)
        if (!ready) throw new Error('context panel did not become ready')
        await delay(250)
        report.screenshots.contextPanelDark = await captureContents(ctx.getContextPanelWindow().webContents, join(outDir, 'context-panel-dark.png'))
        ctx.closeContextPanel()
      } catch (error) {
        report.screenshots.contextPanelDark = { error: String(error?.message || error) }
      }

      try {
        const opened = await openModelSettingsWindow(ctx)
        if (!opened.ok) throw new Error(`model settings did not open: ${opened.error}`)
        const settings = await waitForWebContents(contents => contents.getURL().includes('model-settings.html') && !contents.isLoading())
        if (!settings) throw new Error('model settings window not found')
        const ready = await waitUntil(async () => {
          return await settings.executeJavaScript('document.querySelectorAll(".preset").length > 0', true).catch(() => false)
        }, 15000)
        if (!ready) throw new Error('preset cards did not render')
        await delay(400)
        report.screenshots.modelSettingsDark = await capturePresetSection(settings, join(outDir, 'model-settings-dark.png'))
        report.screenshots.modelSettingsDark.note = 'cropped to the preset section; provider list excluded'
        await settings.executeJavaScript('window.modelSettings.close()', true).catch(() => {})
        await delay(250)
      } catch (error) {
        report.screenshots.modelSettingsDark = { error: String(error?.message || error) }
      }

      try {
        void ctx.railView.webContents.executeJavaScript('window.workbench.verifyCitations()', true).catch(() => {})
        await delay(650)
        const confirm = await waitForWebContents(contents => contents.getURL().includes('confirm.html') && !contents.isLoading())
        if (!confirm) throw new Error('confirm view did not open')
        await delay(350)
        report.screenshots.confirmDark = await captureContents(confirm, join(outDir, 'confirm-dark.png'))
        await confirm.executeJavaScript('document.getElementById("ok")?.click()', true).catch(() => {})
        await delay(200)
      } catch (error) {
        report.screenshots.confirmDark = { error: String(error?.message || error) }
      }
    } catch (error) {
      report.screenshots.dark = { error: String(error?.message || error) }
    } finally {
      ctx.setThemeSource(originalTheme)
      await delay(300)
    }

  } finally {
    try {
      ctx.closeContextPanel()
      if (server) await new Promise(resolve => server.close(resolve))
      ctx.switchWorkspace(originalWorkspace)
      await delay(200)
      const toClose = new Set(demoKeys)
      for (const tab of ctx.listHumanTabs()) {
        if ((tab.workspaceId || 'default') === qaWorkspaceId) toClose.add(tab.key)
      }
      for (const key of toClose) {
        try { ctx.closeHumanTab(key) } catch {}
      }
      await delay(300)
      if (qaWorkspaceId) {
        try { ctx.removeWorkspaceById(qaWorkspaceId) } catch {}
      }
      ctx.setRailWidth(originalRailWidth)
      ctx.setThemeSource(originalTheme)
      await railEval(ctx.railView, `(() => {
        const value = ${JSON.stringify(originalSections)}
        if (value === null) localStorage.removeItem('workbench.sectionState.v1')
        else localStorage.setItem('workbench.sectionState.v1', value)
        return true
      })()`)
      report.cleanup = { ok: true }
    } catch (error) {
      report.cleanup = { ok: false, error: String(error?.message || error) }
    }
    writeFileSync(join(outDir, 'ui-evidence.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8')
  }
  ctx.log(`QA evidence written to ${outDir}`)
  return report
}