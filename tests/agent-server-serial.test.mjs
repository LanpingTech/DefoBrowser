import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startAgentServer } from '../electron/agent-server.js'

test('serializes /call per space while different spaces run in parallel', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-agent-serial-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const endpointFile = join(dir, 'endpoint.json')
  let releaseFirst
  let firstStartedResolve
  const firstStarted = new Promise(resolve => { firstStartedResolve = resolve })
  let listCalls = 0
  const viewHost = {
    createView() {},
    destroyView() {},
    listTasks() {
      listCalls += 1
      if (listCalls === 1) {
        firstStartedResolve()
        return new Promise(resolve => { releaseFirst = () => resolve([]) })
      }
      return []
    },
    getTask() { return undefined },
    updateTask() {},
    dismissTask() {},
    showById() {},
  }
  const server = await startAgentServer({
    viewHost,
    endpointFile,
    log: () => {},
    fileRoots: { write: [join(dir, 'artifacts')], read: [join(dir, 'artifacts')] },
    memoryDir: join(dir, 'memory'),
    selectorCacheDir: join(dir, 'selectors'),
    checkpointDir: join(dir, 'checkpoints'),
  })
  t.after(async () => { await server.close().catch(() => {}) })
  const endpoint = JSON.parse(readFileSync(endpointFile, 'utf8'))
  const post = (body) => fetch(`${endpoint.url}/call`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${endpoint.token}` },
    body: JSON.stringify(body),
  }).then(response => response.json())

  const first = post({ space: 'serial-a', tool: 'browser_list_tasks', args: {} })
  await firstStarted
  const second = post({ space: 'serial-a', tool: 'browser_list_tasks', args: {} })
  const other = post({ space: 'serial-b', tool: 'browser_list_tasks', args: {} })
  const otherResult = await Promise.race([
    other,
    new Promise((_, reject) => setTimeout(() => reject(new Error('other space was blocked')), 1000)),
  ])
  assert.equal(otherResult.ok, true)
  assert.equal(listCalls, 2)
  releaseFirst()
  const [firstResult, secondResult] = await Promise.all([first, second])
  assert.equal(firstResult.ok, true)
  assert.equal(secondResult.ok, true)
  assert.equal(listCalls, 3)
})