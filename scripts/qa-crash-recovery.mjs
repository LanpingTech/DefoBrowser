// 崩溃恢复 QA：先在应用内写入任务并硬杀进程，再重启核对任务卡、审批去重与快照内容。
// 由 scripts/qa-crash-recovery-driver.mjs 分阶段拉起；不要在正常启动时设置 DEFO_QA_CRASH。

import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

function writeResult(file, value) {
  if (!file) return
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

export async function runCrashRecoveryQa(ctx) {
  const mode = String(process.env.DEFO_QA_CRASH_MODE || '')
  const key = String(process.env.DEFO_QA_CRASH_KEY || '')
  const resultFile = String(process.env.DEFO_QA_CRASH_RESULT || '')
  const log = text => ctx.log?.(text)

  try {
    if (mode === 'crash') {
      if (!key) throw new Error('missing DEFO_QA_CRASH_KEY')
      const bookmarkTitle = `QA 崩溃书签 ${key}`
      const workspaceName = `QA崩溃区${key.slice(-6)}`
      const historyUrl = `https://example.com/crash/${encodeURIComponent(key)}`
      ctx.seedBookmark(bookmarkTitle, historyUrl)
      ctx.createWorkspace(workspaceName)
      ctx.recordHistory({ url: historyUrl, title: bookmarkTitle, text: '崩溃恢复正文' })
      const artifactFile = join(ctx.dataPaths.artifactsDir, `qa-crash-${key}.txt`)
      writeFileSync(artifactFile, 'crash artifact\n', 'utf8')
      ctx.createDemoTab(historyUrl, bookmarkTitle)
      await ctx.railView.webContents.executeJavaScript("window.workbench.setUiSetting('deepIndex', true)", true)
      ctx.viewHost.updateTask(key, {
        status: 'running',
        control: 'agent',
        latestAction: '崩溃恢复 QA：等待快照',
      })
      ctx.viewHost.setTaskTodos(key, [
        { text: '写入任务状态', status: 'completed' },
        { text: '强杀进程', status: 'pending' },
      ])
      await delay(1400)
      const snapshot = JSON.parse(readFileSync(ctx.recoverySnapshotFile, 'utf8'))
      if (!Array.isArray(snapshot.tasks) || !snapshot.tasks.some(task => task.key === key)) {
        throw new Error('snapshot did not contain the QA task')
      }
      // 人为补一条未提交审批，验证重启后只作废、不重复弹窗。
      snapshot.approvals = [{
        id: `qa-approval-${key}`,
        site: 'example.com',
        tool: 'browser_click',
        space: 'QA',
        category: 'interact',
        categories: ['interact'],
        hardConfirm: false,
        summary: '这条摘要不应进入快照',
        resolve: 'not-serializable',
      }]
      snapshot.activeApprovalId = `qa-approval-${key}`
      snapshot.cleanExit = false
      writeFileSync(ctx.recoverySnapshotFile, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8')
      writeResult(resultFile, {
        phase: 'crash',
        key,
        snapshotTaskCount: snapshot.tasks.length,
        approvalCount: snapshot.approvals.length,
        snapshotBytes: Buffer.byteLength(JSON.stringify(snapshot)),
      })
      log(`QA_CRASH_ARMED key=${key}`)
      process.kill(process.pid, 'SIGKILL')
      return
    }

    if (mode === 'verify') {
      if (!key) throw new Error('missing DEFO_QA_CRASH_KEY')
      await delay(1200)
      const task = ctx.viewHost.listTasks().find(item => item.key === key)
      const info = ctx.getRecoveryInfo?.() ?? null
      const approvalHidden = await ctx.railView.webContents.executeJavaScript(
        "document.getElementById('approval-modal')?.hidden === true",
        true,
      )
      const bookmarks = await ctx.railView.webContents.executeJavaScript('window.workbench.listBookmarks()', true)
      const bookmarkTitle = `QA 崩溃书签 ${key}`
      const bookmark = (bookmarks?.items ?? bookmarks?.bookmarks ?? []).find(item => item.title === bookmarkTitle)
      const workspaceName = `QA崩溃区${key.slice(-6)}`
      const workspace = ctx.workspaceStore.get().items.find(item => item.name === workspaceName)
      const historyUrl = `https://example.com/crash/${encodeURIComponent(key)}`
      const history = ctx.historyEntry?.(historyUrl)
      const humanTab = ctx.listHumanTabs().find(item => item.url === historyUrl || item.label === bookmarkTitle)
      const settings = await ctx.railView.webContents.executeJavaScript('window.workbench.uiSettings()', true)
      const artifactFile = join(ctx.dataPaths.artifactsDir, `qa-crash-${key}.txt`)
      let artifactText = ''
      try { artifactText = readFileSync(artifactFile, 'utf8') } catch {}
      const snapshot = JSON.parse(readFileSync(ctx.recoverySnapshotFile, 'utf8'))
      const result = {
        phase: 'verify',
        key,
        recovery: info,
        task: task
          ? {
            key: task.key,
            status: task.status,
            latestAction: task.latestAction ?? '',
            todos: task.todos?.length ?? 0,
          }
          : null,
        approvalHidden,
        bookmarkRestored: Boolean(bookmark),
        workspaceRestored: Boolean(workspace),
        historyRestored: Boolean(history),
        humanTabRestored: Boolean(humanTab),
        deepIndexRestored: settings?.settings?.deepIndex === true,
        artifactRestored: artifactText === 'crash artifact\n',
        snapshotCleanExit: snapshot.cleanExit === true,
        snapshotHasApprovals: Array.isArray(snapshot.approvals) && snapshot.approvals.length > 0,
        snapshotContainsPromptText: JSON.stringify(snapshot).includes('这条摘要不应进入快照'),
        pass: Boolean(task)
          && task.status === 'running'
          && task.latestAction === '崩溃恢复 QA：等待快照'
          && task.todos?.length === 2
          && info?.abnormal === true
          && info?.restored >= 1
          && info?.abandonedApprovals >= 1
          && approvalHidden === true
          && Boolean(bookmark)
          && Boolean(workspace)
          && Boolean(history)
          && Boolean(humanTab)
          && settings?.settings?.deepIndex === true
          && artifactText === 'crash artifact\n',
      }
      writeResult(resultFile, result)
      log(`QA_CRASH_VERIFY pass=${result.pass}`)
      return
    }

    throw new Error(`unknown DEFO_QA_CRASH_MODE: ${mode}`)
  } catch (error) {
    writeResult(resultFile, { phase: mode || 'unknown', pass: false, error: String(error?.message || error) })
    log(`QA crash recovery failed: ${String(error?.message || error)}`)
  }
}