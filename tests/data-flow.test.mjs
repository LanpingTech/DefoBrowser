import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DataFlowLog, estimateTokens, isLocalProvider, normalizeSources } from '../electron/data-flow.js'

test('estimates tokens for Chinese and English', () => {
  assert.equal(estimateTokens(''), 0)
  assert.equal(estimateTokens('你好世界'), 4)
  assert.ok(estimateTokens('hello world') <= 3)
  assert.ok(estimateTokens('hello world') >= 2)
  assert.ok(estimateTokens('中文and英文混合') > 0)
})

test('keeps only source titles and urls, never page text', () => {
  const sources = normalizeSources([
    { title: '订单页', url: 'https://shop.example.com/orders', kind: 'tab' },
    { title: '订单页', url: 'https://shop.example.com/orders', kind: 'tab' },
    { title: '', url: '' },
  ])
  assert.equal(sources.length, 1)
  assert.equal(sources[0].title, '订单页')
  assert.equal(sources[0].url, 'https://shop.example.com/orders')
})

test('detects local providers', () => {
  assert.equal(isLocalProvider('http://127.0.0.1:11434/v1'), true)
  assert.equal(isLocalProvider('localhost:1234'), true)
  assert.equal(isLocalProvider('ollama'), true)
  assert.equal(isLocalProvider('https://api.deepseek.com/v1'), false)
  assert.equal(isLocalProvider(''), false)
})

test('records a turn and keeps only the latest entries', () => {
  const log = new DataFlowLog()
  for (let index = 0; index < 205; index += 1) {
    log.record({ model: `m${index}`, provider: 'deepseek', baseURL: 'https://api.deepseek.com/v1', promptTokens: 10 })
  }
  assert.equal(log.list({ limit: 1000 }).length, 200)
  assert.equal(log.list()[0].model, 'm204')
})

test('summarizes local versus remote usage', () => {
  const log = new DataFlowLog()
  log.record({ model: 'qwen', provider: 'ollama', baseURL: 'http://127.0.0.1:11434/v1', promptTokens: 100, answerTokens: 50 })
  log.record({ model: 'deepseek-chat', provider: 'deepseek', baseURL: 'https://api.deepseek.com/v1', promptTokens: 200, answerTokens: 80 })
  const summary = log.summary()
  assert.equal(summary.total, 2)
  assert.equal(summary.local, 1)
  assert.equal(summary.remote, 1)
  assert.equal(summary.promptTokens, 300)
  assert.equal(summary.answerTokens, 130)
  assert.deepEqual(summary.providers.sort(), ['deepseek', 'ollama'])
})

test('persists to disk and reloads', () => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-dataflow-'))
  try {
    const file = join(dir, 'data-flow.json')
    const log = new DataFlowLog(file)
    log.record({ model: 'm1', provider: 'p', sources: [{ title: 'T', url: 'U' }], promptTokens: 12 })
    const reloaded = new DataFlowLog(file)
    assert.equal(reloaded.records.length, 1)
    assert.equal(reloaded.records[0].sources[0].title, 'T')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('exports JSON and CSV', () => {
  const log = new DataFlowLog()
  log.record({ model: 'm1', provider: 'p', baseURL: 'http://127.0.0.1:1/v1', sources: [{ title: '标题, 带逗号', url: 'https://a.example' }] })
  const json = JSON.parse(log.toText('json'))
  assert.equal(json.records.length, 1)
  assert.equal(json.summary.total, 1)

  const csv = log.toText('csv')
  const lines = csv.trim().split('\n')
  assert.equal(lines.length, 2)
  assert.match(lines[0], /^at,model,provider,local,/)
  assert.match(lines[1], /"标题, 带逗号"/)
})

test('clearing removes everything', () => {
  const log = new DataFlowLog()
  log.record({ model: 'm1', provider: 'p' })
  assert.equal(log.clear(), 1)
  assert.equal(log.list().length, 0)
  assert.equal(log.clear(), 0)
})
