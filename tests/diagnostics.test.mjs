import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildDiagnosticsReport, diagnosticsText, findSensitiveLeaks } from '../electron/diagnostics.js'

test('builds a bounded, redacted diagnostics report', () => {
  const consoleEvents = Array.from({ length: 150 }, (_, index) => ({
    at: `2026-12-08T00:${String(index % 60).padStart(2, '0')}:00.000Z`,
    level: index % 2 ? 'error' : 'log',
    text: index === 149 ? 'Authorization: Bearer sk-secret' : `event ${index}`,
  }))
  const networkEvents = Array.from({ length: 120 }, (_, index) => ({
    at: '2026-12-08T00:00:00.000Z',
    method: 'GET',
    status: 200,
    url: index === 119 ? 'https://example.com/cb?token=abc' : `https://example.com/${index}?q=1`,
  }))
  const report = buildDiagnosticsReport({
    appVersion: '0.0.9',
    page: { title: '页面', url: 'https://example.com/account?api_key=secret', viewId: 'v1', kind: 'human' },
    consoleEvents,
    networkEvents,
    worker: { running: true, requests: 3, lastMs: 12 },
    indexes: [{ name: 'history', bytes: 100, exists: true }],
    memory: { rss: 10, heapUsed: 5, heapTotal: 8 },
  })
  assert.equal(report.console.length, 100)
  assert.equal(report.network.length, 100)
  assert.equal(report.console.at(-1).text.includes('sk-secret'), false)
  assert.equal(report.network.at(-1).url.includes('token=abc'), false)
  assert.equal(report.page.url.includes('secret'), false)
  assert.equal(report.worker.running, true)
  assert.equal(report.indexes[0].bytes, 100)
  assert.deepEqual(findSensitiveLeaks(report), [])
  assert.match(diagnosticsText(report), /"version": "0.0.9"/)
})

test('finds sensitive patterns before export', () => {
  assert.deepEqual(findSensitiveLeaks({ text: 'Authorization: Bearer abc' }), ['Bearer', 'Authorization'])
  assert.deepEqual(findSensitiveLeaks({ text: 'Cookie: a=b' }), ['Cookie'])
  assert.deepEqual(findSensitiveLeaks({ text: 'api_key=abc' }), ['密钥'])
  assert.deepEqual(findSensitiveLeaks({ text: '普通日志' }), [])
})