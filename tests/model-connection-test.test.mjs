import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  connectionProbe,
  explainConnectionError,
  testModelConnection,
} from '../electron/model-connection-test.js'

function jsonResponse(payload, ok = true, status = 200) {
  return {
    ok,
    status,
    json: async () => payload,
    text: async () => JSON.stringify(payload),
  }
}

test('picks the right probe endpoint per protocol', () => {
  assert.equal(connectionProbe('openai-completions', 'https://api.x.com/v1').url, 'https://api.x.com/v1/models')
  assert.equal(connectionProbe('anthropic-messages', 'https://api.anthropic.com').url, 'https://api.anthropic.com/v1/models')
  assert.equal(connectionProbe('google-generative-ai', 'https://g.example').url, 'https://g.example/v1beta/models')
  assert.equal(connectionProbe('unknown', 'https://x.example/v1/').url, 'https://x.example/v1/models')
})

test('explains common failures in plain language', () => {
  assert.match(explainConnectionError(null, { status: 401 }).message, /API Key/)
  assert.match(explainConnectionError(null, { status: 404 }).message, /Base URL/)
  assert.match(explainConnectionError(null, { status: 429 }).message, /额度|频繁/)
  assert.match(explainConnectionError(new Error('fetch failed')).message, /连不上/)
  assert.match(explainConnectionError(Object.assign(new Error('x'), { name: 'AbortError' })).message, /超时/)
  assert.match(explainConnectionError(new Error('self signed certificate')).message, /证书/)
})

test('a missing base url is rejected before any request', async () => {
  let called = false
  const result = await testModelConnection({ baseURL: '', fetchImpl: async () => { called = true; return jsonResponse({}) } })
  assert.equal(result.ok, false)
  assert.equal(result.code, 'missing-base-url')
  assert.equal(called, false)
})

test('an invalid base url is rejected before any request', async () => {
  const result = await testModelConnection({ baseURL: 'not a url', fetchImpl: async () => jsonResponse({}) })
  assert.equal(result.code, 'bad-base-url')
})

test('a successful probe reports the available models', async () => {
  const result = await testModelConnection({
    protocol: 'openai-completions',
    baseURL: 'https://api.deepseek.com/v1',
    apiKey: 'sk-test',
    fetchImpl: async () => jsonResponse({ data: [{ id: 'deepseek-chat' }] }),
  })
  assert.equal(result.ok, true)
  assert.deepEqual(result.models, ['deepseek-chat'])
})

test('an unauthorized probe explains what to fix', async () => {
  const result = await testModelConnection({
    protocol: 'openai-completions',
    baseURL: 'https://api.deepseek.com/v1',
    apiKey: 'bad',
    fetchImpl: async () => jsonResponse({ error: 'nope' }, false, 401),
  })
  assert.equal(result.ok, false)
  assert.equal(result.code, 'unauthorized')
  assert.equal(result.status, 401)
})

test('the key is sent in the header the protocol expects', async () => {
  const calls = []
  await testModelConnection({
    protocol: 'anthropic-messages',
    baseURL: 'https://api.anthropic.com',
    apiKey: 'sk-ant',
    fetchImpl: async (url, options) => {
      calls.push({ url, options })
      return jsonResponse({ data: [] })
    },
  })
  assert.equal(calls[0].options.headers['x-api-key'], 'sk-ant')
  assert.equal(calls[0].options.headers['anthropic-version'], '2023-06-01')
  assert.equal(calls[0].options.headers.authorization, undefined)
})

test('google puts the key in the query string', async () => {
  const calls = []
  await testModelConnection({
    protocol: 'google-generative-ai',
    baseURL: 'https://generativelanguage.googleapis.com',
    apiKey: 'AIza-test',
    fetchImpl: async (url, options) => {
      calls.push({ url, options })
      return jsonResponse({ models: [] })
    },
  })
  assert.match(calls[0].url, /key=AIza-test/)
  assert.equal(calls[0].options.headers.authorization, undefined)
})

test('a network failure is reported instead of thrown', async () => {
  const result = await testModelConnection({
    protocol: 'openai-completions',
    baseURL: 'https://api.example.com/v1',
    fetchImpl: async () => { throw new Error('fetch failed') },
  })
  assert.equal(result.ok, false)
  assert.equal(result.code, 'unreachable')
})
