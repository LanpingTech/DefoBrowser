import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ActionLimit, isCountedAction } from '../electron/action-limit.js'

test('counts high-level page actions but not snapshots or reads', () => {
  assert.equal(isCountedAction('Input.dispatchMouseEvent'), true)
  assert.equal(isCountedAction('Page.navigate'), true)
  assert.equal(isCountedAction('Runtime.evaluate'), false)
  assert.equal(isCountedAction('Page.captureScreenshot'), false)
})

test('stops a task after the internal action limit', () => {
  const limit = new ActionLimit(2)
  assert.equal(limit.hit('task-a', 'Input.dispatchMouseEvent').allowed, true)
  assert.equal(limit.hit('task-a', 'Input.insertText').allowed, true)
  const stopped = limit.hit('task-a', 'Page.navigate')
  assert.equal(stopped.allowed, false)
  assert.equal(stopped.count, 3)
  assert.equal(limit.hit('task-b', 'Page.navigate').allowed, true)
})

test('prunes counts for removed tasks', () => {
  const limit = new ActionLimit(5)
  limit.hit('task-a', 'Page.navigate')
  limit.hit('task-b', 'Page.navigate')
  limit.prune(new Set(['task-b']))
  assert.equal(limit.hit('task-a', 'Page.navigate').count, 1)
  assert.equal(limit.hit('task-b', 'Page.navigate').count, 2)
})