import { test } from 'node:test'
import assert from 'node:assert/strict'
import { startBridge } from '../electron/bridge-server.js'

function fakeHost() {
  return {
    createView() {},
    destroyView() {},
    showById() {},
    sendCommand: async () => ({}),
    capture: async () => ({}),
    snapshotFrames: async () => ({}),
    clickFrame: async () => ({}),
    printToPdf: async () => ({}),
    download: async () => ({}),
    readConsole: () => [],
    readNetwork: () => [],
    clearDialog: () => null,
    setDialogPolicy: () => ({}),
    clearCookies: async () => ({}),
    setLabel() {},
    focus() {},
    trace() {},
    listTasks: () => [],
    getTask: () => undefined,
    updateTask: () => undefined,
    setTaskTodos() {},
  }
}

test('bridge approval forwards the request and fails closed without a callback', async (t) => {
  const calls = []
  const bridge = await startBridge({
    token: 'test-token',
    host: fakeHost(),
    onApproval: async (info) => { calls.push(info); return true },
    onLog: () => {},
  })
  t.after(async () => { await bridge.close() })
  const response = await fetch(`${bridge.url}/approval`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer test-token' },
    body: JSON.stringify({
      id: 'view-1',
      category: 'execute',
      summary: '执行页面脚本',
      reason: '执行脚本必须人工确认',
    }),
  })
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { allowed: true })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].viewId, 'view-1')
  assert.equal(calls[0].category, 'execute')
  assert.equal(calls[0].hardConfirm, true)
})

test('bridge rejects actions while a task is paused', async (t) => {
  let seen
  const bridge = await startBridge({
    token: 'test-token',
    host: fakeHost(),
    onBeforeCommand: ({ viewId, method }) => { seen = { viewId, method }; return viewId === 'view-1' ? '任务已暂停' : '' },
    onLog: () => {},
  })
  t.after(async () => { await bridge.close() })
  const response = await fetch(`${bridge.url}/view/command`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer test-token' },
    body: JSON.stringify({ id: 'view-1', method: 'Input.dispatchMouseEvent', params: {} }),
  })
  assert.equal(response.status, 409)
  assert.deepEqual(await response.json(), { error: '任务已暂停' })
  assert.deepEqual(seen, { viewId: 'view-1', method: 'Input.dispatchMouseEvent' })
})

test('bridge approval denies when approval is unavailable', async (t) => {
  const bridge = await startBridge({
    token: 'test-token',
    host: fakeHost(),
    onLog: () => {},
  })
  t.after(async () => { await bridge.close() })
  const response = await fetch(`${bridge.url}/approval`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer test-token' },
    body: JSON.stringify({ id: 'view-1', category: 'download' }),
  })
  assert.deepEqual(await response.json(), { allowed: false, error: 'approval unavailable' })
})