import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { executeWithReceipt, startAgentServer } from '../electron/agent-server.js'

function fakeViewHost(overrides = {}) {
  return {
    createView() {},
    destroyView() {},
    listTasks() { return [] },
    getTask() { return undefined },
    updateTask() {},
    dismissTask() {},
    showById() {},
    ...overrides,
  }
}

async function startFixture(t, overrides = {}, maxActions, serverOptions = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'defo-agent-life-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const endpointFile = join(dir, 'endpoint.json')
  const checkpointDir = join(dir, 'checkpoints')
  const server = await startAgentServer({
    viewHost: fakeViewHost(overrides),
    endpointFile,
    log: () => {},
    fileRoots: { write: [join(dir, 'artifacts')], read: [join(dir, 'artifacts')] },
    memoryDir: join(dir, 'memory'),
    selectorCacheDir: join(dir, 'selectors'),
    checkpointDir,
    ...(maxActions !== undefined ? { maxActions } : {}),
    ...serverOptions,
  })
  t.after(async () => { await server.close().catch(() => {}) })
  const endpoint = JSON.parse(readFileSync(endpointFile, 'utf8'))
  const post = async (body) => {
    const response = await fetch(`${endpoint.url}/call`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${endpoint.token}` },
      body: JSON.stringify(body),
    })
    return { status: response.status, body: await response.json() }
  }
  return { server, post, checkpointDir }
}

test('settles a request receipt when execution throws', async () => {
  const entry = {
    done: false,
    status: 0,
    body: null,
    at: 0,
    resolved: null,
    resolve(value) { this.resolved = value },
  }
  await assert.rejects(executeWithReceipt(entry, async () => { throw new Error('boom') }), /boom/)
  assert.equal(entry.done, true)
  assert.equal(entry.status, 500)
  assert.deepEqual(entry.body, { ok: false, error: 'request failed' })
  assert.equal(entry.resolved, entry)
})

test('settles a request receipt with the execution result', async () => {
  const entry = {
    done: false,
    status: 0,
    body: null,
    at: 0,
    resolved: null,
    resolve(value) { this.resolved = value },
  }
  const result = await executeWithReceipt(entry, async () => ({ status: 200, body: { ok: true } }))
  assert.deepEqual(result, { status: 200, body: { ok: true } })
  assert.equal(entry.done, true)
  assert.equal(entry.status, 200)
  assert.deepEqual(entry.body, { ok: true })
  assert.equal(entry.resolved, entry)
})

test('deduplicates a request id across a server restart', { timeout: 10000 }, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-agent-ledger-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const endpointFile = join(dir, 'endpoint.json')
  let listCalls = 0
  const common = {
    endpointFile,
    log: () => {},
    fileRoots: { write: [join(dir, 'artifacts')], read: [join(dir, 'artifacts')] },
    memoryDir: join(dir, 'memory'),
    selectorCacheDir: join(dir, 'selectors'),
    checkpointDir: join(dir, 'checkpoints'),
  }
  const first = await startAgentServer({
    ...common,
    viewHost: fakeViewHost({ listTasks() { listCalls += 1; return [{ name: 'first' }] } }),
  })
  const endpoint1 = JSON.parse(readFileSync(endpointFile, 'utf8'))
  const call = async (endpoint) => {
    const response = await fetch(`${endpoint.url}/call`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${endpoint.token}` },
      body: JSON.stringify({ space: 'ledger', tool: 'browser_list_tasks', requestId: 'same-request' }),
    })
    return { status: response.status, body: await response.json() }
  }
  const firstResult = await call(endpoint1)
  assert.equal(firstResult.body.value.tasks[0].name, 'first')
  await first.close()

  const second = await startAgentServer({
    ...common,
    viewHost: fakeViewHost({ listTasks() { listCalls += 1; return [{ name: 'second' }] } }),
  })
  t.after(async () => { await second.close().catch(() => {}) })
  const endpoint2 = JSON.parse(readFileSync(endpointFile, 'utf8'))
  const secondResult = await call(endpoint2)
  assert.equal(secondResult.body.value.tasks[0].name, 'first')
  assert.equal(listCalls, 1)
})

test('deduplicates an in-flight request id and caches the settled receipt', { timeout: 5000 }, async (t) => {
  let release
  let startedResolve
  const started = new Promise(resolve => { startedResolve = resolve })
  let listCalls = 0
  const { post } = await startFixture(t, {
    listTasks() {
      listCalls += 1
      if (listCalls === 1) {
        startedResolve()
        return new Promise(resolve => { release = () => resolve([]) })
      }
      return []
    },
  })
  const body = { space: 'receipt-a', tool: 'browser_list_tasks', args: {}, requestId: 'same-1' }
  const first = post(body)
  await started
  const second = post(body)
  release()
  const [firstResult, secondResult] = await Promise.all([first, second])
  assert.equal(firstResult.status, 200)
  assert.equal(secondResult.status, 200)
  assert.equal(listCalls, 1)
  const cached = await post(body)
  assert.equal(cached.status, 200)
  assert.equal(listCalls, 1)
})

test('settles a failed request receipt so the same id can be retried', { timeout: 3000 }, async (t) => {
  let listCalls = 0
  const { post } = await startFixture(t, {
    listTasks() {
      listCalls += 1
      throw new Error('boom')
    },
  })
  const body = { space: 'receipt-b', tool: 'browser_list_tasks', args: {}, requestId: 'fail-1' }
  const first = await post(body)
  assert.equal(first.status, 400)
  const cached = await post(body)
  assert.equal(cached.status, 400)
  assert.equal(listCalls, 1)
})

test('stops a space after the configured action limit', { timeout: 5000 }, async (t) => {
  const { post } = await startFixture(t, {}, 2)
  assert.equal((await post({ space: 'limit-a', tool: 'browser_list_tasks', args: {} })).status, 200)
  assert.equal((await post({ space: 'limit-a', tool: 'browser_list_tasks', args: {} })).status, 200)
  const limited = await post({ space: 'limit-a', tool: 'browser_list_tasks', args: {} })
  assert.equal(limited.status, 429)
  assert.equal(limited.body.code, 'ACTION_LIMIT')
})

test('rejects tool calls while a space is paused', { timeout: 3000 }, async (t) => {
  const { post } = await startFixture(t, {}, undefined, {
    beforeCall: async ({ key }) => {
      if (String(key).includes('paused-a')) throw new Error('任务已暂停')
    },
  })
  const result = await post({ space: 'paused-a', tool: 'browser_list_tasks', args: {} })
  assert.equal(result.status, 409)
  assert.equal(result.body.code, 'TASK_PAUSED')
})

test('closing a space clears its pending checkpoint timer', { timeout: 5000 }, async (t) => {
  const { server, post, checkpointDir } = await startFixture(t)
  const call = await post({ space: 'timer-a', tool: 'browser_list_tasks', args: {} })
  assert.equal(call.status, 200)
  assert.equal(server.debugCheckpointTimers(), 1)
  for (const file of readdirSync(checkpointDir)) unlinkSync(join(checkpointDir, file))
  const closed = await post({ space: 'timer-a', tool: 'browser_close_space', args: {} })
  assert.equal(closed.status, 200)
  assert.equal(server.debugCheckpointTimers(), 0)
  await new Promise(resolve => setTimeout(resolve, 1500))
  assert.equal(server.debugCheckpointTimers(), 0)
  assert.deepEqual(readdirSync(checkpointDir), [])
})

test('closing the server clears pending checkpoint timers', { timeout: 5000 }, async (t) => {
  const { server, post, checkpointDir } = await startFixture(t)
  const call = await post({ space: 'timer-b', tool: 'browser_list_tasks', args: {} })
  assert.equal(call.status, 200)
  assert.equal(server.debugCheckpointTimers(), 1)
  for (const file of readdirSync(checkpointDir)) unlinkSync(join(checkpointDir, file))
  await server.close()
  assert.equal(server.debugCheckpointTimers(), 0)
  await new Promise(resolve => setTimeout(resolve, 1500))
  assert.deepEqual(readdirSync(checkpointDir), [])
})