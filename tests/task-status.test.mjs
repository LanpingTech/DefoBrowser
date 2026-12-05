import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  ACTIVE_TASK_STATUSES,
  TASK_STATUSES,
  TASK_TODO_STATUSES,
  canDismissTask,
  isActiveTaskStatus,
  isTaskStatus,
  normalizeTaskTodos,
  selectDismissableTaskKeys,
  summarizeTaskTodos,
} from '../electron/task-status.js'

const ROOT = join(import.meta.dirname, '..')

test('exposes the statuses rendered by the task panel', () => {
  assert.deepEqual([...TASK_STATUSES], ['idle', 'running', 'waiting-user', 'failed', 'pending', 'queued', 'completed'])
  assert.deepEqual([...ACTIVE_TASK_STATUSES], ['running', 'pending', 'queued', 'waiting-user'])
})

test('accepts completed and pending statuses but keeps active tasks locked', () => {
  assert.equal(isTaskStatus('completed'), true)
  assert.equal(isTaskStatus('pending'), true)
  assert.equal(isTaskStatus('queued'), true)
  assert.equal(isTaskStatus('unknown'), false)
  assert.equal(isActiveTaskStatus('completed'), false)
  assert.equal(isActiveTaskStatus('pending'), true)
})

test('only idle, failed and completed agent tasks are dismissable', () => {
  assert.equal(canDismissTask('agent', 'idle'), true)
  assert.equal(canDismissTask('agent', 'failed'), true)
  assert.equal(canDismissTask('agent', 'completed'), true)
  assert.equal(canDismissTask('agent', 'pending'), false)
  assert.equal(canDismissTask('agent', 'queued'), false)
  assert.equal(canDismissTask('agent', 'running'), false)
  assert.equal(canDismissTask('human', 'completed'), false)
})

test('normalizes todo statuses, steps and defaults', () => {
  assert.deepEqual([...TASK_TODO_STATUSES], ['done', 'current', 'next', 'failed', 'pending'])
  const todos = normalizeTaskTodos([
    { text: '打开页面', status: '已完成', step: 1 },
    '读取价格',
    { title: '提交表单', state: '下一步', step: '3' },
    { label: '删除数据', status: '失败', step: -1 },
    { text: '   ' },
  ])
  assert.deepEqual(todos, [
    { text: '打开页面', status: 'done', step: 1 },
    { text: '读取价格', status: 'current' },
    { text: '提交表单', status: 'next', step: 3 },
    { text: '删除数据', status: 'failed' },
  ])
  assert.deepEqual(normalizeTaskTodos(Array.from({ length: 20 }, (_, index) => `步骤 ${index + 1}`)).length, 12)
  assert.deepEqual(normalizeTaskTodos('not an array'), [])
})

test('summarizes used, current and next todos', () => {
  const summary = summarizeTaskTodos([
    { text: 'A', status: 'done' },
    { text: 'B', status: 'done' },
    { text: 'C', status: 'failed' },
    { text: 'D', status: 'current' },
    { text: 'E', status: 'next' },
    { text: 'F', status: 'pending' },
  ])
  assert.equal(summary.total, 6)
  assert.equal(summary.used, 3)
  assert.equal(summary.done, 2)
  assert.equal(summary.failed, 1)
  assert.equal(summary.current.text, 'D')
  assert.equal(summary.next.text, 'E')
  assert.equal(summarizeTaskTodos([]).total, 0)
})

test('selects only dismissable agent task keys for batch cleanup', () => {
  assert.deepEqual(selectDismissableTaskKeys([
    { key: 'running', kind: 'agent', dismissable: false },
    { key: 'idle', kind: 'agent', dismissable: true },
    { key: 'human', kind: 'human', dismissable: true },
    { key: 'failed', kind: 'agent', dismissable: true },
    { kind: 'agent', dismissable: true },
  ]), ['idle', 'failed'])
  assert.deepEqual(selectDismissableTaskKeys(null), [])
})

test('task todos are published and rendered with replay hooks', () => {
  const host = readFileSync(join(ROOT, 'electron', 'view-host.js'), 'utf8')
  assert.match(host, /todos: normalizeTaskTodos\(state\.todos\)/)
  assert.match(host, /setTaskTodos\(key, todos\)[\s\S]{0,240}this\.publishTasks\(\)/)
  const rail = readFileSync(join(ROOT, 'electron', 'rail.js'), 'utf8')
  assert.match(rail, /function taskTodosHtml/)
  assert.match(rail, /data-todo-step/)
  assert.match(rail, /class="task-todo \$\{status\}"/)
  assert.match(rail, /window\.workbench\.trailSteps\(\)/)
  const html = readFileSync(join(ROOT, 'electron', 'rail.html'), 'utf8')
  assert.match(html, /\.task-todos-head/)
  assert.match(html, /\.task-todo\.current/)
})