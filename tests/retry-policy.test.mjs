import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isRetrySafeTool, isRetryableError, retryDelay, withRetry } from '../electron/retry-policy.js'

function networkError(message = 'fetch failed') {
  const error = new Error(message)
  error.code = 'ECONNRESET'
  return error
}

test('only read-only and navigation tools are retry safe', () => {
  assert.equal(isRetrySafeTool('browser_open'), true)
  assert.equal(isRetrySafeTool('browser_snapshot'), true)
  assert.equal(isRetrySafeTool('browser_click'), false)
  assert.equal(isRetrySafeTool('browser_fill'), false)
  assert.equal(isRetrySafeTool('browser_download'), false)
  assert.equal(isRetrySafeTool('browser_upload_file'), false)
  assert.equal(isRetrySafeTool('browser_batch'), false)
  assert.equal(isRetrySafeTool('browser_toolkit'), false)
  assert.equal(isRetrySafeTool('browser_screenshot'), false)
  assert.equal(isRetrySafeTool('browser_pdf'), false)
  assert.equal(isRetrySafeTool('browser_memory'), false)
})

test('classifies network and timeout errors only', () => {
  assert.equal(isRetryableError(networkError()), true)
  assert.equal(isRetryableError(new Error('Navigation timeout of 30000 ms exceeded')), true)
  assert.equal(isRetryableError(Object.assign(new Error('x'), { code: 'ETIMEDOUT' })), true)
  assert.equal(isRetryableError(new Error('用户拒绝了操作')), false)
  assert.equal(isRetryableError(new Error('element is not actionable')), false)
  assert.equal(isRetryableError(null), false)
})

test('retry delay grows exponentially and is capped', () => {
  assert.equal(retryDelay(0), 400)
  assert.equal(retryDelay(1), 800)
  assert.equal(retryDelay(2, { baseMs: 300, maxMs: 1000 }), 1000)
})

test('retries a safe tool after a network error', async () => {
  const delays = []
  let calls = 0
  const result = await withRetry(async () => {
    calls += 1
    if (calls === 1) throw networkError()
    return 'ok'
  }, {
    tool: 'browser_snapshot',
    sleep: async (ms) => { delays.push(ms) },
  })
  assert.equal(result.value, 'ok')
  assert.equal(result.attempts, 2)
  assert.equal(result.retried, true)
  assert.deepEqual(delays, [400])
})

test('never retries a mutating tool even on a network error', async () => {
  let calls = 0
  await assert.rejects(() => withRetry(async () => {
    calls += 1
    throw networkError()
  }, { tool: 'browser_click', sleep: async () => {} }), /fetch failed/)
  assert.equal(calls, 1)
})

test('does not retry non-network errors and stops after the retry limit', async () => {
  let calls = 0
  await assert.rejects(() => withRetry(async () => {
    calls += 1
    throw new Error('用户拒绝')
  }, { tool: 'browser_open', sleep: async () => {} }), /用户拒绝/)
  assert.equal(calls, 1)

  calls = 0
  await assert.rejects(() => withRetry(async () => {
    calls += 1
    throw networkError('still down')
  }, { tool: 'browser_open', maxRetries: 2, sleep: async () => {} }), /still down/)
  assert.equal(calls, 3)
})