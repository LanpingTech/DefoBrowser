import { test } from 'node:test'
import assert from 'node:assert/strict'
import { KeyedSerialQueue } from '../electron/serial-queue.js'

function deferred() {
  let resolve
  const promise = new Promise((res) => { resolve = res })
  return { promise, resolve }
}

test('runs the same key in order and different keys in parallel', async () => {
  const queue = new KeyedSerialQueue()
  const gate = deferred()
  const events = []
  const first = queue.run('task', async () => {
    events.push('first-start')
    await gate.promise
    events.push('first-end')
    return 1
  })
  const second = queue.run('task', async () => {
    events.push('second')
    return 2
  })
  const other = queue.run('other', async () => {
    events.push('other')
    return 3
  })
  await other
  assert.deepEqual(events, ['first-start', 'other'])
  gate.resolve()
  assert.equal(await first, 1)
  assert.equal(await second, 2)
  assert.deepEqual(events, ['first-start', 'other', 'first-end', 'second'])
  assert.equal(queue.has('task'), false)
})

test('continues after a rejected task', async () => {
  const queue = new KeyedSerialQueue()
  await assert.rejects(queue.run('task', async () => { throw new Error('boom') }), /boom/)
  assert.equal(await queue.run('task', async () => 'ok'), 'ok')
})