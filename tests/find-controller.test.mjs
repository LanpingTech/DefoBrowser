import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { FindController } from '../electron/find-controller.js'

class FakeTarget extends EventEmitter {
  constructor() {
    super()
    this.requests = []
    this.stopped = []
    this.focused = 0
    this.destroyed = false
    this.nextId = 1
  }
  findInPage(query, options) {
    this.requests.push({ query, options })
    return this.nextId++
  }
  stopFindInPage(action) {
    this.stopped.push(action)
  }
  isDestroyed() { return this.destroyed }
  focus() { this.focused += 1 }
}

function makeController() {
  const updates = []
  const controller = new FindController({ onUpdate: state => updates.push(state) })
  return { controller, updates }
}

test('searches forward first, then moves next and previous', () => {
  const { controller, updates } = makeController()
  const target = new FakeTarget()
  controller.openTarget(target, { label: '示例页' })
  controller.setQuery('alpha')
  assert.deepEqual(target.requests[0], {
    query: 'alpha',
    options: { forward: true },
  })
  controller.next(true)
  controller.next(false)
  assert.deepEqual(target.requests[1].options, { forward: true, findNext: true })
  assert.deepEqual(target.requests[2].options, { forward: false, findNext: true })
  assert.equal(updates.at(-1).query, 'alpha')
  assert.equal(updates.at(-1).open, true)
})

test('reports match counts and ignores stale request ids', () => {
  const { controller, updates } = makeController()
  const target = new FakeTarget()
  controller.openTarget(target, { label: '示例页' })
  controller.setQuery('alpha')
  target.emit('found-in-page', {}, { requestId: 99, activeMatchOrdinal: 2, matches: 8, finalUpdate: true })
  assert.equal(updates.at(-1).matches, 0)
  target.emit('found-in-page', {}, { requestId: 1, activeMatchOrdinal: 2, matches: 8, finalUpdate: true })
  assert.equal(updates.at(-1).matches, 8)
  assert.equal(updates.at(-1).activeMatch, 2)
  assert.equal(updates.at(-1).final, true)
})

test('closes, clears the selection and restores page focus', () => {
  const { controller, updates } = makeController()
  const target = new FakeTarget()
  controller.openTarget(target, { label: '示例页' })
  controller.setQuery('alpha')
  controller.close()
  assert.deepEqual(target.stopped, ['clearSelection'])
  assert.equal(target.focused, 1)
  assert.equal(updates.at(-1).open, false)
  assert.equal(controller.target, null)
})

test('empty queries stop the find session without searching', () => {
  const { controller } = makeController()
  const target = new FakeTarget()
  controller.openTarget(target, { label: '示例页' })
  controller.setQuery('   ')
  assert.equal(target.requests.length, 0)
  assert.deepEqual(target.stopped, ['clearSelection'])
})

test('a destroyed target closes the controller', () => {
  const { controller, updates } = makeController()
  const target = new FakeTarget()
  controller.openTarget(target, { label: '示例页' })
  target.emit('destroyed')
  assert.equal(updates.at(-1).open, false)
  assert.equal(controller.target, null)
})