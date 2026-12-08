import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const SNAPSHOT_VERSION = 1
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000

function cleanText(value, max = 160) {
  return String(value ?? '').trim().slice(0, max)
}

function normalizeTask(task) {
  if (!task || typeof task !== 'object') return null
  const key = cleanText(task.key, 200)
  if (!key) return null
  const kind = task.kind === 'human' ? 'human' : 'agent'
  return {
    key,
    label: cleanText(task.label, 120),
    kind,
    status: cleanText(task.status, 30) || 'idle',
    control: task.control === 'human' ? 'human' : 'agent',
    paused: task.paused === true,
    workspaceId: cleanText(task.workspaceId, 100) || 'default',
    ...(task.groupId ? { groupId: cleanText(task.groupId, 100) } : {}),
    latestAction: cleanText(task.latestAction, 160),
    error: cleanText(task.error, 300),
    todos: Array.isArray(task.todos)
      ? task.todos.slice(0, 30).map(todo => ({
        text: cleanText(todo?.text, 200),
        status: cleanText(todo?.status, 30) || 'pending',
      })).filter(todo => todo.text)
      : [],
    updatedAt: Number(task.updatedAt) || 0,
  }
}

function normalizeApproval(approval) {
  if (!approval || typeof approval !== 'object') return null
  const id = cleanText(approval.id, 120)
  if (!id) return null
  return {
    id,
    site: cleanText(approval.site, 200),
    tool: cleanText(approval.tool, 100),
    space: cleanText(approval.space, 120),
    category: cleanText(approval.category, 40),
    categories: Array.isArray(approval.categories) ? approval.categories.map(value => cleanText(value, 40)).filter(Boolean).slice(0, 8) : [],
    hardConfirm: approval.hardConfirm === true,
  }
}

// 只保存“状态”，不保存提示词、页面正文、审批摘要或凭据；
// 恢复后不重放已执行的写操作，未提交审批也不会重新弹窗。
export class RecoverySnapshotStore {
  constructor(file = '') {
    this.file = String(file ?? '')
  }

  read() {
    if (!this.file || !existsSync(this.file)) return null
    try {
      const value = JSON.parse(readFileSync(this.file, 'utf8'))
      if (!value || typeof value !== 'object' || Number(value.version) !== SNAPSHOT_VERSION) return null
      if (!value.at || Number.isNaN(Date.parse(value.at))) return null
      return {
        version: SNAPSHOT_VERSION,
        at: value.at,
        cleanExit: value.cleanExit === true,
        appVersion: cleanText(value.appVersion, 30),
        tasks: Array.isArray(value.tasks) ? value.tasks.map(normalizeTask).filter(Boolean).slice(0, 100) : [],
        approvals: Array.isArray(value.approvals) ? value.approvals.map(normalizeApproval).filter(Boolean).slice(0, 50) : [],
        activeApprovalId: cleanText(value.activeApprovalId, 120),
      }
    } catch {
      return null
    }
  }

  write({ tasks = [], approvals = [], activeApprovalId = '', cleanExit = false, appVersion = '' } = {}) {
    if (!this.file) return false
    try {
      mkdirSync(dirname(this.file), { recursive: true })
      const snapshot = {
        version: SNAPSHOT_VERSION,
        at: new Date().toISOString(),
        cleanExit: cleanExit === true,
        appVersion: cleanText(appVersion, 30),
        tasks: tasks.map(normalizeTask).filter(Boolean).slice(0, 100),
        approvals: approvals.map(normalizeApproval).filter(Boolean).slice(0, 50),
        activeApprovalId: cleanText(activeApprovalId, 120),
      }
      const temp = `${this.file}.tmp`
      writeFileSync(temp, `${JSON.stringify(snapshot, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
      try { chmodSync(temp, 0o600) } catch {}
      renameSync(temp, this.file)
      try { chmodSync(this.file, 0o600) } catch {}
      return true
    } catch {
      return false
    }
  }

  prune(maxAgeMs = MAX_AGE_MS) {
    if (!this.file || !existsSync(this.file)) return false
    try {
      const value = JSON.parse(readFileSync(this.file, 'utf8'))
      const at = Date.parse(value?.at)
      if (Number.isFinite(at) && Date.now() - at > maxAgeMs) {
        this.clear()
        return true
      }
    } catch {}
    return false
  }

  clear() {
    if (!this.file || !existsSync(this.file)) return false
    try {
      unlinkSync(this.file)
      return true
    } catch {
      return false
    }
  }
}