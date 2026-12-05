export const TASK_STATUSES = Object.freeze([
  'idle',
  'running',
  'waiting-user',
  'failed',
  'pending',
  'queued',
  'completed',
])

export const ACTIVE_TASK_STATUSES = Object.freeze(['running', 'pending', 'queued', 'waiting-user'])

const TASK_STATUS_SET = new Set(TASK_STATUSES)
const ACTIVE_TASK_STATUS_SET = new Set(ACTIVE_TASK_STATUSES)

export function isTaskStatus(value) {
  return TASK_STATUS_SET.has(String(value ?? ''))
}

export function isActiveTaskStatus(value) {
  return ACTIVE_TASK_STATUS_SET.has(String(value ?? ''))
}

export function canDismissTask(kind, status) {
  return String(kind ?? 'agent') !== 'human' && !isActiveTaskStatus(status)
}

export function selectDismissableTaskKeys(tasks = []) {
  return (Array.isArray(tasks) ? tasks : [])
    .filter(task => task
      && String(task.kind ?? 'agent') !== 'human'
      && task.dismissable !== false
      && typeof task.key === 'string'
      && task.key !== '')
    .map(task => task.key)
}

export const TASK_TODO_STATUSES = Object.freeze(['done', 'current', 'next', 'failed', 'pending'])

const TODO_STATUS_ALIASES = new Map([
  ['done', 'done'],
  ['completed', 'done'],
  ['complete', 'done'],
  ['finished', 'done'],
  ['已完成', 'done'],
  ['完成', 'done'],
  ['current', 'current'],
  ['active', 'current'],
  ['running', 'current'],
  ['doing', 'current'],
  ['进行中', 'current'],
  ['当前', 'current'],
  ['next', 'next'],
  ['planned', 'next'],
  ['下一步', 'next'],
  ['failed', 'failed'],
  ['error', 'failed'],
  ['失败', 'failed'],
  ['pending', 'pending'],
  ['todo', 'pending'],
  ['queued', 'pending'],
  ['待处理', 'pending'],
])

const MAX_TODOS = 12
const MAX_TODO_TEXT = 240

export function normalizeTaskTodos(todos) {
  const list = Array.isArray(todos) ? todos.slice(0, MAX_TODOS) : []
  const normalized = []
  for (const [index, raw] of list.entries()) {
    const item = typeof raw === 'string' ? { text: raw } : raw
    const text = String(item?.text ?? item?.title ?? item?.label ?? item?.content ?? '')
      .trim()
      .slice(0, MAX_TODO_TEXT)
    if (!text) continue
    const status = TODO_STATUS_ALIASES.get(String(item?.status ?? item?.state ?? '').trim().toLowerCase())
      ?? (index === 0 ? 'current' : 'pending')
    const stepNumber = Number(item?.step)
    const step = Number.isInteger(stepNumber) && stepNumber > 0 ? stepNumber : undefined
    normalized.push({ text, status, ...(step ? { step } : {}) })
  }
  if (!normalized.some(todo => todo.status === 'current')) {
    const candidate = normalized.find(todo => todo.status === 'pending')
    if (candidate) candidate.status = 'current'
  }
  return normalized
}

export function summarizeTaskTodos(todos) {
  const normalized = normalizeTaskTodos(todos)
  const counts = { done: 0, current: 0, next: 0, failed: 0, pending: 0 }
  for (const todo of normalized) counts[todo.status] += 1
  const current = normalized.find(todo => todo.status === 'current')
  const next = normalized.find(todo => todo.status === 'next')
    ?? normalized.find(todo => todo.status === 'pending')
  return {
    total: normalized.length,
    ...counts,
    used: counts.done + counts.failed,
    current,
    next,
  }
}