// 左栏全功能回归脚本：在真实应用里逐个分区验证「加 / 删 / 清 / 刷新」是否真的生效。
// 目标是把「点了没反应」「点了没清空」这类静默失效挡在发布之前。
//
// 用法：主进程里 DEFO_QA_RAIL=1 启动应用后自动执行，结果写到 docs/qa/<版本>/rail-regression.json。

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const STAMP = Date.now()

function pngBytes(size = 8) {
  // 最小可用的 PNG（1x1 放大到 size），只用来占位，回归结束会被清掉。
  const base64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg=='
  return Buffer.from(base64, 'base64')
}

export async function runRailRegression(ctx) {
  const results = []
  const log = (text) => ctx.log?.(text)
  const rail = ctx.railView
  const paths = ctx.dataPaths ?? {}

  const evalRail = (expression) => rail.webContents.executeJavaScript(expression, true)

  async function waitFor(check, timeoutMs = 8000, intervalMs = 80) {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      try { if (await check()) return true } catch {}
      await delay(intervalMs)
    }
    return false
  }

  const count = (selector) => evalRail(`document.querySelectorAll(${JSON.stringify(selector)}).length`)
  const click = (selector) => evalRail(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)})
    if (!el) return false
    el.click()
    return true
  })()`)
  const modalVisible = () => evalRail(`!document.getElementById('rail-modal').hidden`)
  const modalText = () => evalRail(`document.getElementById('rail-modal-message').textContent.trim()`)

  // 多数删除都会先弹确认框，点完删除按钮要把确认框一并处理掉。
  async function confirmIfShown(timeoutMs = 2500) {
    const shown = await waitFor(modalVisible, timeoutMs)
    if (!shown) return ''
    const message = await modalText()
    await evalRail(`document.getElementById('rail-modal-ok').click(); true`)
    await delay(150)
    return message
  }

  async function acceptModal(expect = '') {
    const shown = await waitFor(modalVisible, 6000)
    if (!shown) throw new Error('确认框没有弹出来')
    const message = await modalText()
    if (expect && !message.includes(expect)) throw new Error(`确认框文案不对：期望包含「${expect}」，实际「${message}」`)
    await evalRail(`document.getElementById('rail-modal-ok').click(); true`)
    await delay(150)
    return message
  }

  // 点删除 → 有确认框就确认，返回确认框文案（没有则为空）。
  async function deleteAndConfirm(selector, section = '') {
    // 先记样式再点：点了之后这一行可能已经从 DOM 里消失了。
    await sampleDeleteStyle(selector, section)
    const clicked = await click(selector)
    if (!clicked) throw new Error(`没找到要点的按钮：${selector}`)
    return confirmIfShown()
  }

  // 每点一次删除按钮，就把它的计算样式记下来，最后比对是否全站一致。
  const styleSamples = []
  async function sampleDeleteStyle(selector, section) {
    const sample = await evalRail(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)})
      if (!el) return null
      const s = getComputedStyle(el)
      return ['backgroundColor','color','fontSize','paddingTop','paddingRight','paddingBottom','paddingLeft','borderTopWidth','borderTopStyle','borderRadius','cursor','lineHeight']
        .map(key => s[key]).join('|')
    })()`)
    if (sample) styleSamples.push({ section, style: sample })
  }

  async function scenario(name, fn) {
    const started = Date.now()
    try {
      const detail = await fn()
      results.push({ name, ok: true, detail: detail ?? '', ms: Date.now() - started })
      log(`[rail-regression] PASS ${name}${detail ? ' · ' + detail : ''}`)
    } catch (error) {
      const detail = String(error?.message || error)
      results.push({ name, ok: false, detail, ms: Date.now() - started })
      log(`[rail-regression] FAIL ${name} · ${detail}`)
    }
  }

  // 每一项都先造数据，再从左栏点删除，最后确认数据真的没了。
  // 样式统一放在最后跑：前面各分区都已经点过删除按钮，样式样本都攒下了。
  const checkDeleteButtonStyle = async () => {
    if (styleSamples.length < 8) {
      throw new Error(`只采到 ${styleSamples.length} 个删除按钮的样式，样本不够`)
    }
    const distinct = [...new Set(styleSamples.map(item => item.style))]
    if (distinct.length !== 1) {
      const detail = styleSamples.map(item => `${item.section}：${item.style}`).join('\n')
      throw new Error(`删除按钮样式不一致：\n${detail}`)
    }
    // 页面上现存的删除按钮也都要带 row-remove。
    const runtime = await evalRail(`(() => {
      const buttons = [...document.querySelectorAll('button')]
      // 搜索框里那个 × 是输入框里的图标按钮，不属于列表里的单项删除。
      const xButtons = buttons.filter(button => button.textContent.trim() === '×' && !button.classList.contains('rail-search-clear'))
      return {
        xTotal: xButtons.length,
        xWithClass: xButtons.filter(button => button.classList.contains('row-remove')).length,
      }
    })()`)
    if (runtime.xTotal > 0 && runtime.xWithClass !== runtime.xTotal) {
      throw new Error(`页面上有 ${runtime.xTotal - runtime.xWithClass} 个删除按钮没套用 row-remove 样式`)
    }
    // 源码层面再兜一遍：以后新加的删除按钮漏了样式会在这里被抓到。
    const source = readFileSync(join(ctx.root, 'electron', 'rail.js'), 'utf8')
    const missing = [...source.matchAll(/<button[^>]*>×<\/button>/g)].filter(match => !match[0].includes('row-remove'))
    if (missing.length) throw new Error(`源码里有 ${missing.length} 个删除按钮没带 row-remove：${missing[0][0]}`)
    const sections = [...new Set(styleSamples.map(item => item.section))].filter(Boolean)
    return `${styleSamples.length} 个删除按钮（${sections.join('、')}），样式签名 1 种：${distinct[0]}`
  }

  await scenario('工作区 · 删除', async () => {
    const name = `QA-工作区-${STAMP}`
    const created = await evalRail(`window.workbench.createWorkspace(${JSON.stringify(name)})`)
    if (!created?.ok) throw new Error(`新建工作区失败：${created?.error ?? '未知原因'}`)
    const id = created.item?.id
    const selector = `[data-workspace-remove="${id}"]`
    if (!await waitFor(async () => (await count(selector)) > 0)) throw new Error('左栏没有出现新建的工作区')
    await deleteAndConfirm(selector, '工作区')
    if (!await waitFor(async () => (await count(selector)) === 0)) throw new Error('点了删除按钮，工作区还在')
    const list = await evalRail(`window.workbench.workspaces()`)
    if ((list?.items ?? []).some(item => item.id === id)) throw new Error('存储里还留着这个工作区')
    return `工作区 ${id} 已删除`
  })

  await scenario('标签分组 · 删除', async () => {
    const name = `QA-分组-${STAMP}`
    const created = await evalRail(`window.workbench.createTabGroup(${JSON.stringify(name)}, '#2f6fdf')`)
    if (!created?.ok) throw new Error(`新建分组失败：${created?.error ?? '未知原因'}`)
    const id = created.group?.id
    const selector = `[data-tabgroup-remove="${id}"]`
    if (!await waitFor(async () => (await count(selector)) > 0)) throw new Error('左栏没有出现新建的分组')
    await deleteAndConfirm(selector, '标签分组')
    if (!await waitFor(async () => (await count(selector)) === 0)) throw new Error('点了删除按钮，分组还在')
    const list = await evalRail(`window.workbench.tabGroups()`)
    if ((list?.groups ?? []).some(group => group.id === id)) throw new Error('存储里还留着这个分组')
    return `分组 ${id} 已删除`
  })

  await scenario('垂直标签 · 关闭', async () => {
    const key = ctx.createDemoTab('about:blank', `QA-标签-${STAMP}`)
    if (!key) throw new Error('没能造出测试标签')
    const selector = `[data-human-tab-close="${key}"]`
    if (!await waitFor(async () => (await count(selector)) > 0)) throw new Error('左栏没有出现这个标签')
    await click(selector)
    if (!await waitFor(async () => (await count(selector)) === 0)) throw new Error('点了关闭按钮，标签还在')
    try { ctx.closeHumanTab(key) } catch {}
    return `标签 ${key} 已关闭`
  })

  await scenario('智能体任务 · 移除', async () => {
    const key = `qa-task-${STAMP}`
    ctx.ensureAgentTask(key, `QA 任务 ${STAMP}`)
    const selector = `[data-close-task="${key}"]`
    if (!await waitFor(async () => (await count(selector)) > 0)) throw new Error('左栏没有出现这个任务')
    await deleteAndConfirm(selector, '智能体任务')
    if (!await waitFor(async () => (await count(selector)) === 0)) throw new Error('点了移除按钮，任务还在')
    ctx.dismissAgentTask(key)
    return `任务 ${key} 已移除`
  })

  await scenario('登录账号 · 删除', async () => {
    const site = `qa-${STAMP}`
    const created = await evalRail(`window.workbench.addLoginProfile(${JSON.stringify({ site, name: `QA账号${STAMP}` })})`)
    if (!created?.ok) throw new Error(`添加账号失败：${created?.error ?? '未知原因'}`)
    const id = created.account?.id
    const selector = `[data-login-remove][data-login-id="${id}"]`
    if (!await waitFor(async () => (await count(selector)) > 0)) throw new Error('左栏没有出现这个账号')
    await deleteAndConfirm(selector, '登录账号')
    if (!await waitFor(async () => (await count(selector)) === 0)) throw new Error('点了删除按钮，账号还在')
    const list = await evalRail(`window.workbench.loginProfiles()`)
    const stillThere = (list?.sites ?? []).some(group => (group.accounts ?? []).some(account => account.id === id))
    if (stillThere) throw new Error('存储里还留着这个账号')
    return `账号 ${id} 已删除`
  })

  await scenario('已保存密码 · 删除', async () => {
    const origin = `https://qa-${STAMP}.example`
    const seeded = ctx.seedPassword?.({ origin, username: `qa-${STAMP}`, password: 'qa-pass', source: 'QA' })
    if (!seeded || seeded.added < 1) throw new Error('没能写进密码库（可能系统加密不可用）')
    const list = await evalRail(`window.workbench.listPasswords()`)
    const entry = (list?.groups ?? []).flatMap(group => group.entries ?? []).find(item => item.username === `qa-${STAMP}`)
    if (!entry) throw new Error('左栏密码列表里找不到刚写入的条目')
    const selector = `[data-password-remove="${entry.id}"]`
    if (!await waitFor(async () => (await count(selector)) > 0)) throw new Error('左栏没有出现这条密码')
    await deleteAndConfirm(selector, '已保存密码')
    if (!await waitFor(async () => (await count(selector)) === 0)) throw new Error('点了删除按钮，密码还在')
    const after = await evalRail(`window.workbench.listPasswords()`)
    const left = (after?.groups ?? []).flatMap(group => group.entries ?? []).some(item => item.username === `qa-${STAMP}`)
    if (left) throw new Error('存储里还留着这条密码')
    return `密码 ${entry.id} 已删除`
  })

  await scenario('书签 · 删除', async () => {
    const title = `QA-书签-${STAMP}`
    const url = `https://qa-${STAMP}.example/page`
    ctx.seedBookmark?.(title, url)
    if (!await waitFor(async () => (await count('[data-bookmark-remove]')) > 0)) throw new Error('左栏没有出现这条书签')
    const selector = '[data-bookmark-remove]'
    const id = await evalRail(`document.querySelector(${JSON.stringify(selector)}).dataset.bookmarkRemove`)
    const before = await count(selector)
    await deleteAndConfirm(selector, '书签')
    if (!await waitFor(async () => (await count(selector)) === before - 1)) throw new Error('点了删除按钮，书签数量没减少')
    const list = await evalRail(`window.workbench.listBookmarks()`)
    if ((list?.bookmarks ?? []).some(item => item.id === id)) throw new Error('存储里还留着这条书签')
    return `书签 ${id} 已删除`
  })

  await scenario('妙招 · 删除', async () => {
    const name = `QA-妙招-${STAMP}`
    ctx.seedWorkflow?.({
      name,
      site: 'qa.example',
      steps: [{ tool: 'browser_open', args: { url: 'https://qa.example/' } }],
      updatedAt: new Date().toISOString(),
    })
    if (!await waitFor(async () => (await count('[data-workflow-delete]')) > 0)) throw new Error('左栏没有出现这个妙招')
    const selector = `[data-workflow-delete="${name}"]`
    if ((await count(selector)) === 0) throw new Error('左栏没有出现刚写入的妙招')
    await deleteAndConfirm(selector, '妙招')
    if (!await waitFor(async () => (await count(selector)) === 0)) throw new Error('点了删除按钮，妙招还在')
    ctx.removeWorkflowFile?.(name)
    return `妙招 ${name} 已删除`
  })

  await scenario('站点工具包 · 删除', async () => {
    const name = `QA-工具包-${STAMP}`
    ctx.seedWorkflow?.({
      name,
      site: 'qa.example',
      steps: [
        { tool: 'browser_open', args: { url: 'https://qa.example/' } },
        { tool: 'browser_assert', args: { selector: '#app' } },
      ],
      updatedAt: new Date().toISOString(),
    })
    if (!await waitFor(async () => (await count('[data-workflow-delete]')) > 0)) throw new Error('左栏没有出现这个妙招')
    const saved = await evalRail(`window.workbench.saveWorkflowAsToolkit(${JSON.stringify(name)})`)
    if (!saved?.ok) throw new Error(`存为站点工具包失败：${saved?.error ?? '未知原因'}`)
    const id = saved.item?.id
    const selector = `[data-site-toolkit-remove="${id}"]`
    if (!await waitFor(async () => (await count(selector)) > 0)) throw new Error('左栏没有出现这个工具包')
    await deleteAndConfirm(selector, '站点工具包')
    if (!await waitFor(async () => (await count(selector)) === 0)) throw new Error('点了删除按钮，工具包还在')
    ctx.removeWorkflowFile?.(name)
    return `工具包 ${id} 已删除`
  })

  await scenario('站点策略 · 移除', async () => {
    const site = `qa-${STAMP}.example`
    await evalRail(`window.workbench.setAgentPolicy({ site: ${JSON.stringify(site)}, category: 'read', level: 'allow' })`)
    // 策略面板在设置菜单里，先打开再验。
    await evalRail(`document.getElementById('settings-btn')?.click(); true`)
    await delay(200)
    await evalRail(`document.getElementById('agent-policy')?.click(); true`)
    if (!await waitFor(async () => (await count('[data-policy-remove]')) > 0, 8000)) throw new Error('策略面板里没有出现这个站点')
    const selector = `[data-policy-remove="${site}"]`
    await deleteAndConfirm(selector, '站点策略')
    if (!await waitFor(async () => (await count(selector)) === 0)) throw new Error('点了移除按钮，站点还在')
    await evalRail(`document.getElementById('policy-close')?.click(); true`)
    return `站点 ${site} 的策略已移除`
  })

  await scenario('产物 · 逐项删除（文件真的没了）', async () => {
    const dir = paths.artifactsDir
    if (!dir) throw new Error('拿不到产物目录')
    mkdirSync(dir, { recursive: true })
    const file = join(dir, `qa-artifact-${STAMP}.png`)
    writeFileSync(file, pngBytes())
    ctx.notifyArtifacts?.()
    if (!await waitFor(async () => (await count('[data-artifact-remove]')) > 0)) throw new Error('左栏没有出现这个产物')
    const selector = `[data-artifact-remove]`
    const before = await count(selector)
    await deleteAndConfirm(selector, '产物')
    if (!await waitFor(async () => (await count(selector)) === before - 1)) throw new Error('点了删除按钮，产物数量没减少')
    if (existsSync(file)) throw new Error('文件还在磁盘上')
    return '产物行已删除，磁盘文件同步删除'
  })

  await scenario('产物 · 清空产物（下载与截图一起清）', async () => {
    const artifactsDir = paths.artifactsDir
    const trailDir = paths.trailDir
    if (!artifactsDir || !trailDir) throw new Error('拿不到产物目录')
    mkdirSync(artifactsDir, { recursive: true })
    mkdirSync(trailDir, { recursive: true })
    const files = []
    for (let index = 0; index < 3; index += 1) {
      const download = join(artifactsDir, `qa-download-${STAMP}-${index}.png`)
      const shot = join(trailDir, `qa-shot-${STAMP}-${index}.png`)
      writeFileSync(download, pngBytes())
      writeFileSync(shot, pngBytes())
      files.push(download, shot)
    }
    ctx.notifyArtifacts?.()
    if (!await waitFor(async () => (await count('[data-artifact-remove]')) >= 6, 10000)) throw new Error('左栏没有列出全部 6 个测试文件')
    const clearVisible = await evalRail(`!document.getElementById('artifact-clear').hidden`)
    if (!clearVisible) throw new Error('有产物时「清空产物」按钮却是隐藏的')
    await click('#artifact-clear')
    const message = await acceptModal('清空')
    const started = Date.now()
    if (!await waitFor(async () => (await count('[data-artifact-remove]')) === 0, 20000)) throw new Error('点了清空，产物列表没有变空')
    const elapsed = Date.now() - started
    const left = files.filter(file => existsSync(file))
    if (left.length) throw new Error(`磁盘上还剩 ${left.length} 个文件没删掉`)
    const hidden = await evalRail(`document.getElementById('artifact-clear').hidden`)
    if (!hidden) throw new Error('清空后「清空产物」按钮还显示着')
    return `确认框「${message}」，清空耗时 ${elapsed}ms，磁盘已清空`
  })

  await scenario('操作轨迹 · 清空', async () => {
    const cleared = await evalRail(`window.workbench.clearTrail()`)
    if (!cleared?.ok) throw new Error(`清空轨迹失败：${cleared?.error ?? '未知原因'}`)
    const steps = await evalRail(`window.workbench.trailSteps()`)
    if ((steps?.steps ?? []).length !== 0) throw new Error('轨迹里还有条目')
    return `清掉 ${cleared.entries ?? 0} 条轨迹记录`
  })

  await scenario('数据去向 · 清空', async () => {
    const cleared = await evalRail(`window.workbench.clearDataFlow()`)
    if (!cleared?.ok) throw new Error(`清空数据去向失败：${cleared?.error ?? '未知原因'}`)
    const flow = await evalRail(`window.workbench.dataFlow({ limit: 20 })`)
    if ((flow?.entries ?? flow?.items ?? []).length !== 0) throw new Error('数据去向里还有条目')
    return `清掉 ${cleared.removed ?? 0} 条记录`
  })

  await scenario('页内查找 · 计数与关闭', async () => {
    const result = await ctx.runFindScenario()
    if (!result?.ok) throw new Error(`查找计数不对：${result?.count ?? '未返回'}`)
    return `命中计数 ${result.count}，关闭后清除高亮`
  })

  await scenario('本次下载 · 自动保存与列表', async () => {
    const result = await ctx.runDownloadScenario()
    if (!result?.ok) throw new Error(`下载未完成：state=${result?.state} file=${result?.fileExists} rail=${result?.railCount}`)
    return '页面下载自动落盘，左栏计数为 1，移除记录后文件保留'
  })

  await scenario('方案 · 导出导入往返', async () => {
    const name = `QA 方案-${STAMP}`
    const saved = ctx.seedToolkit({
      site: 'qa.example.com',
      name,
      steps: [{ tool: 'browser_open', args: { url: 'https://qa.example.com/' } }],
    })
    mkdirSync(paths.workflowDir, { recursive: true })
    const file = join(paths.workflowDir, `qa-plan-${STAMP}.defo-plan.json`)
    const tampered = join(paths.workflowDir, `qa-plan-tampered-${STAMP}.defo-plan.json`)
    try {
      const exported = ctx.planExportToPath({ type: 'toolkit', id: saved.id }, file)
      if (!exported?.ok) throw new Error(exported?.error ?? '导出方案失败')
      ctx.removeToolkit(saved.id)
      const imported = ctx.planImportFromPath(file, 'rename')
      if (!imported?.ok) throw new Error(imported?.error ?? '导入方案失败')
      const list = await evalRail(`window.workbench.siteToolkits()`)
      const found = (list?.items ?? []).find(item => item.name === name && item.site === 'qa.example.com')
      if (!found || Number(found.steps?.length) !== 1) throw new Error('导入后方案不存在或步骤数不对')
      writeFileSync(tampered, JSON.stringify({
        kind: 'defo-plan',
        schemaVersion: 1,
        plans: [{ type: 'toolkit', site: 'qa.example.com', name: `${name}-篡改`, steps: [{ tool: 'shell_exec', args: {} }] }],
      }))
      const rejected = ctx.planImportFromPath(tampered, 'rename')
      if (rejected?.ok) throw new Error('非白名单工具没有被拒绝')
      ctx.removeToolkit(found.id)
      return `导出/删除/导入往返成功；篡改文件被拒绝：${rejected?.error ?? '未知原因'}`
    } finally {
      try { rmSync(file, { force: true }) } catch {}
      try { rmSync(tampered, { force: true }) } catch {}
    }
  })

  await scenario('产物 · 标签备注与筛选', async () => {
    const dir = paths.artifactsDir
    if (!dir) throw new Error('拿不到产物目录')
    mkdirSync(dir, { recursive: true })
    const file = join(dir, `qa-meta-${STAMP}.txt`)
    writeFileSync(file, 'qa artifact meta\n')
    try {
      ctx.notifyArtifacts?.()
      if (!await waitFor(async () => (await count('[data-artifact-meta]')) > 0)) throw new Error('产物行没有出现')
      ctx.setArtifactMeta(file, { tags: ['QA标签'], note: '中文备注', archive: '任务 A' })
      ctx.notifyArtifacts?.()
      await waitFor(async () => (await count('.artifact-tag')) > 0)
      await evalRail(`(() => { const input = document.getElementById('artifact-search'); input.value = '中文备注'; input.dispatchEvent(new Event('input', { bubbles: true })); return true })()`)
      if (!await waitFor(async () => (await count('.artifact-row')) === 1)) throw new Error('备注搜索没有筛到唯一产物')
      await evalRail(`(() => { const input = document.getElementById('artifact-search'); input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true })); return true })()`)
      const removed = await evalRail(`window.workbench.removeArtifact(${JSON.stringify(file)})`)
      if (!removed?.ok) throw new Error(removed?.error ?? '删除产物失败')
      if (ctx.getArtifactMeta(file).tags.length !== 0) throw new Error('删除产物后元数据没有清理')
      return '标签/备注写入、中文搜索命中、删除后元数据清理'
    } finally {
      try { rmSync(file, { force: true }) } catch {}
    }
  })

  await scenario('深度索引 · 默认关闭与正文清理', async () => {
    const url = `https://qa.example.com/${STAMP}`
    ctx.setDeepIndex(true)
    const entry = ctx.recordHistory({ url, title: 'QA 深度索引', text: '正文关键词' })
    if (!entry?.id || ctx.historyEntry(url)?.text !== '正文关键词') throw new Error('开启后没有记录正文')
    ctx.setDeepIndex(false)
    if (ctx.historyEntry(url)?.text !== '') throw new Error('关闭后正文没有清除')
    return '开关可开启写入，关闭后正文清空且历史条目保留'
  })

  await scenario('产物 · 列表接口不卡主进程', async () => {
    const dir = paths.artifactsDir
    if (!dir) throw new Error('拿不到产物目录')
    mkdirSync(dir, { recursive: true })
    const files = []
    for (let index = 0; index < 24; index += 1) {
      const file = join(dir, `qa-perf-${STAMP}-${index}.png`)
      writeFileSync(file, pngBytes())
      files.push(file)
    }
    ctx.notifyArtifacts?.()
    const started = Date.now()
    const total = await evalRail(`window.workbench.artifacts().then(result => result.artifacts.length)`)
    const elapsed = Date.now() - started
    for (const file of files) {
      try { rmSync(file, { force: true }) } catch {}
    }
    ctx.notifyArtifacts?.()
    if (elapsed > 2000) throw new Error(`产物列表耗时 ${elapsed}ms，主进程还是太卡`)
    return `${total} 项，列表接口 ${elapsed}ms`
  })

  await scenario('产物 · 缩略图由渲染进程解码', async () => {
    const dir = paths.artifactsDir
    if (!dir) throw new Error('拿不到产物目录')
    mkdirSync(dir, { recursive: true })
    const file = join(dir, `qa-preview-${STAMP}.png`)
    writeFileSync(file, pngBytes())
    ctx.notifyArtifacts?.()
    if (!await waitFor(async () => (await count('[data-artifact-remove]')) > 0)) throw new Error('左栏没有出现这个产物')
    // 产物缩略图是 loading="lazy"，考试前先把它滚进左栏视口，否则浏览器不会发预览请求。
    await evalRail(`document.querySelector('#artifacts .artifact-row')?.scrollIntoView({ block: 'center' })`)
    // 缩略图要真的显示出来（naturalWidth > 0），说明本地预览协议通了。
    const loaded = await waitFor(async () => {
      const state = await evalRail(`(() => {
        const img = document.querySelector('#artifacts img.artifact-thumb')
        if (!img) return { ok: false, reason: 'no-img' }
        return { ok: img.complete && img.naturalWidth > 0, reason: img.naturalWidth ? '' : 'not-loaded' }
      })()`)
      return state?.ok === true
    }, 10000)
    if (!loaded) throw new Error('缩略图没加载出来（本地预览协议可能没生效）')
    const src = await evalRail(`document.querySelector('#artifacts img.artifact-thumb').getAttribute('src')`)
    if (!String(src).startsWith('defo-local://')) throw new Error(`缩略图地址不对：${src}`)
    await deleteAndConfirm('[data-artifact-remove]', '产物')
    return `缩略图正常显示，地址 ${String(src).slice(0, 32)}…`
  })

  await scenario('删除按钮样式全站统一', checkDeleteButtonStyle)

  await scenario('回收站 · 书签删除与恢复', async () => {
    const title = `QA 回收站书签-${STAMP}`
    const url = `https://qa.example.com/trash-${STAMP}`
    ctx.seedBookmark(title, url)
    const before = await evalRail(`window.workbench.listBookmarks()`)
    const bookmark = (before?.items ?? before?.bookmarks ?? []).find(item => item.title === title)
    if (!bookmark) throw new Error('书签没有创建成功')
    const removed = await evalRail(`window.workbench.removeBookmark(${JSON.stringify(bookmark.id)})`)
    if (!removed?.ok) throw new Error(removed?.error ?? '删除书签失败')
    const search = await evalRail(`window.workbench.unifiedSearch(${JSON.stringify(title)})`)
    if ((search?.bookmarks ?? []).some(item => item.title === title)) throw new Error('已删除书签仍出现在搜索里')
    const trash = await evalRail('window.workbench.trashList()')
    const entry = (trash?.items ?? []).find(item => item.type === 'bookmark' && item.name === title)
    if (!entry) throw new Error('书签没有进回收站')
    const restored = await evalRail(`window.workbench.restoreTrash(${JSON.stringify(entry.id)})`)
    if (!restored?.ok) throw new Error(restored?.error ?? '恢复书签失败')
    const after = await evalRail(`window.workbench.listBookmarks()`)
    if (!(after?.items ?? after?.bookmarks ?? []).some(item => item.title === title && item.url === url)) throw new Error('恢复后书签不存在')
    const restoredBookmark = (after?.items ?? after?.bookmarks ?? []).find(item => item.title === title && item.url === url)
    if (restoredBookmark?.id) await evalRail(`window.workbench.removeBookmark(${JSON.stringify(restoredBookmark.id)})`)
    return '删除后进回收站，恢复后书签回到列表'
  })

  await scenario('回收站 · 产物删除与元数据恢复', async () => {
    const dir = paths.artifactsDir
    if (!dir) throw new Error('拿不到产物目录')
    mkdirSync(dir, { recursive: true })
    const file = join(dir, `qa-trash-${STAMP}.txt`)
    writeFileSync(file, 'qa trash artifact\n')
    ctx.setArtifactMeta(file, { tags: ['回收站'], note: '恢复我', archive: '' })
    const removed = await evalRail(`window.workbench.removeArtifact(${JSON.stringify(file)})`)
    if (!removed?.ok) throw new Error(removed?.error ?? '删除产物失败')
    if (existsSync(file)) throw new Error('删除后文件仍在磁盘上')
    const artifactList = await evalRail('window.workbench.artifacts()')
    if ((artifactList?.artifacts ?? []).some(item => item.path === file)) throw new Error('已删除产物仍出现在列表里')
    const trash = await evalRail('window.workbench.trashList()')
    const entry = (trash?.items ?? []).find(item => item.type === 'artifact' && item.name === `qa-trash-${STAMP}.txt`)
    if (!entry) throw new Error('产物没有进回收站')
    const restored = await evalRail(`window.workbench.restoreTrash(${JSON.stringify(entry.id)})`)
    if (!restored?.ok) throw new Error(restored?.error ?? '恢复产物失败')
    if (!existsSync(file) || readFileSync(file, 'utf8') !== 'qa trash artifact\n') throw new Error('恢复后的文件内容不对')
    if (ctx.getArtifactMeta(file).note !== '恢复我') throw new Error('产物备注没有恢复')
    await evalRail(`window.workbench.removeArtifact(${JSON.stringify(file)})`)
    return '文件与标签备注都从回收站恢复'
  })

  await scenario('回收站 · 工作区与方案恢复', async () => {
    const name = `QA 回收站工作区-${STAMP}`
    const workspace = ctx.createWorkspace(name)
    if (!workspace?.id) throw new Error('工作区没有创建成功')
    const removed = await evalRail(`window.workbench.removeWorkspace(${JSON.stringify(workspace.id)})`)
    if (!removed?.ok) throw new Error(removed?.error ?? '删除工作区失败')
    if (ctx.workspaceStore.get().items.some(item => item.id === workspace.id)) throw new Error('已删除工作区仍在列表里')
    const trash = await evalRail('window.workbench.trashList()')
    const entry = (trash?.items ?? []).find(item => item.type === 'workspace' && item.name === name)
    if (!entry) throw new Error('工作区没有进回收站')
    const restored = await evalRail(`window.workbench.restoreTrash(${JSON.stringify(entry.id)})`)
    if (!restored?.ok) throw new Error(restored?.error ?? '恢复工作区失败')
    if (!ctx.workspaceStore.get().items.some(item => item.id === workspace.id)) throw new Error('恢复后工作区不存在')
    await evalRail(`window.workbench.removeWorkspace(${JSON.stringify(workspace.id)})`)

    const planName = `QA 回收站妙招-${STAMP}`
    const workflowFile = ctx.seedWorkflow({
      name: planName,
      steps: [{ tool: 'browser_open', args: { url: 'https://qa.example.com/' } }],
    })
    const deleted = await evalRail(`window.workbench.deleteWorkflow(${JSON.stringify(planName)})`)
    if (!deleted?.ok) throw new Error(deleted?.error ?? '删除妙招失败')
    if (existsSync(workflowFile)) throw new Error('删除后妙招文件仍在')
    const workflows = await evalRail('window.workbench.listWorkflows()')
    if ((workflows?.workflows ?? workflows?.items ?? []).some(item => item.name === planName)) throw new Error('已删除妙招仍在列表里')
    const trash2 = await evalRail('window.workbench.trashList()')
    const planEntry = (trash2?.items ?? []).find(item => item.type === 'workflow' && item.name === planName)
    if (!planEntry) throw new Error('妙招没有进回收站')
    const planRestored = await evalRail(`window.workbench.restoreTrash(${JSON.stringify(planEntry.id)})`)
    if (!planRestored?.ok) throw new Error(planRestored?.error ?? '恢复妙招失败')
    if (!existsSync(workflowFile)) throw new Error('恢复后妙招文件不存在')
    await evalRail(`window.workbench.deleteWorkflow(${JSON.stringify(planName)})`)

    const toolkitName = `QA 回收站工具包-${STAMP}`
    const toolkit = ctx.seedToolkit({
      site: 'qa.example.com',
      name: toolkitName,
      steps: [{ tool: 'browser_open', args: { url: 'https://qa.example.com/' } }],
    })
    const toolkitRemoved = await evalRail(`window.workbench.removeSiteToolkit(${JSON.stringify(toolkit.id)})`)
    if (!toolkitRemoved?.ok) throw new Error(toolkitRemoved?.error ?? '删除工具包失败')
    const toolkitTrash = await evalRail('window.workbench.trashList()')
    const toolkitEntry = (toolkitTrash?.items ?? []).find(item => item.type === 'toolkit' && item.name === toolkitName)
    if (!toolkitEntry) throw new Error('工具包没有进回收站')
    const toolkitRestored = await evalRail(`window.workbench.restoreTrash(${JSON.stringify(toolkitEntry.id)})`)
    if (!toolkitRestored?.ok) throw new Error(toolkitRestored?.error ?? '恢复工具包失败')
    const toolkitList = await evalRail('window.workbench.siteToolkits()')
    const restoredToolkit = (toolkitList?.items ?? []).find(item => item.name === toolkitName && item.site === 'qa.example.com')
    if (!restoredToolkit) throw new Error('恢复后工具包不存在')
    ctx.removeToolkit(restoredToolkit.id)
    return '工作区、妙招与站点工具包都能进回收站并恢复'
  })

  await scenario('诊断 · 面板数据与脱敏', async () => {
    const timings = []
    let report
    for (let index = 0; index < 20; index += 1) {
      const started = Date.now()
      report = await evalRail('window.workbench.diagnostics()')
      timings.push(Date.now() - started)
    }
    if (!report?.ok || !report.report) throw new Error(report?.error ?? '诊断接口没有返回报告')
    const value = report.report
    if (!value.worker || !Array.isArray(value.indexes) || !value.memory) throw new Error('诊断报告结构不完整')
    const raw = JSON.stringify(value)
    if (/Bearer\s+|Cookie:|Authorization:|api[_-]?key=/i.test(raw)) throw new Error('诊断报告含敏感字段')
    timings.sort((a, b) => a - b)
    const p95 = timings[Math.min(timings.length - 1, Math.ceil(timings.length * 0.95) - 1)]
    if (p95 > 100) throw new Error(`诊断面板 p95=${p95}ms，超过 100ms`)
    await evalRail(`document.getElementById('diag-refresh').click(); true`)
    if (!await waitFor(async () => String(await evalRail(`document.getElementById('diag-summary').textContent`)).includes('检索'))) {
      throw new Error('诊断面板没有渲染')
    }
    return `worker=${value.worker.running ? '运行中' : '已降级'}，索引 ${value.indexes.length} 个，p95 ${p95}ms`
  })

  await evalRail('window.workbench.clearTrash()').catch(() => {})

  const failed = results.filter(item => !item.ok)
  const report = {
    version: ctx.version,
    generatedAt: new Date().toISOString(),
    total: results.length,
    passed: results.length - failed.length,
    failed: failed.length,
    results,
  }
  const outDir = join(ctx.root, 'docs', 'qa', String(ctx.version ?? '0.0.6'))
  mkdirSync(outDir, { recursive: true })
  writeFileSync(join(outDir, 'rail-regression.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8')
  log(`[rail-regression] ${report.passed}/${report.total} 通过，结果写入 ${join(outDir, 'rail-regression.json')}`)
  return report
}
