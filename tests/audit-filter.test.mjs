import { test } from 'node:test'
import assert from 'node:assert/strict'
import { auditCategories, auditCsvRows, auditResult, filterAuditEntries } from '../electron/audit-filter.js'

const entries = [
  { at: '2026-12-06T10:00:00Z', site: 'shop.example.com', category: 'read', policy: 'allow', ok: true, tool: 'browser_snapshot', space: '任务 A' },
  { at: '2026-12-06T10:01:00Z', site: 'shop.example.com', category: 'interact,execute', policy: 'ask-allowed', ok: true, tool: 'browser_click', space: '任务 A', requestId: 'r1' },
  { at: '2026-12-06T10:02:00Z', site: 'shop.example.com', category: 'download', policy: 'ask-denied', ok: false, tool: 'browser_download', space: '任务 A' },
  { at: '2026-12-06T10:03:00Z', site: 'other.example.com', category: 'read', policy: 'ask', ok: true, tool: 'browser_content', space: '任务 B' },
  { at: '2026-12-06T10:04:00Z', site: 'other.example.com', category: 'read', policy: '', ok: true, tool: 'browser_list_tabs', space: '任务 B' },
]

test('classifies allowed, asked, blocked and failed', () => {
  assert.equal(auditResult(entries[0]), 'allowed')
  assert.equal(auditResult(entries[1]), 'allowed')
  assert.equal(auditResult(entries[2]), 'blocked')
  assert.equal(auditResult(entries[3]), 'asked')
  assert.equal(auditResult(entries[4]), 'allowed')
})

test('filters by site, action category and result together', () => {
  assert.equal(filterAuditEntries(entries, { site: 'shop.example.com' }).length, 3)
  assert.equal(filterAuditEntries(entries, { category: 'read' }).length, 3)
  assert.equal(filterAuditEntries(entries, { result: 'allowed' }).length, 3)
  assert.equal(filterAuditEntries(entries, { result: 'failed' }).length, 0)
  assert.equal(filterAuditEntries(entries, { site: 'shop.example.com', category: 'execute', result: 'allowed' }).length, 1)
  assert.equal(filterAuditEntries(entries, { site: 'other.example.com', result: 'blocked' }).length, 0)
})

test('empty filters keep order and unknown values match nothing', () => {
  assert.deepEqual(filterAuditEntries(entries).map(entry => entry.requestId ?? ''), ['', 'r1', '', '', ''])
  assert.equal(filterAuditEntries(entries, { site: 'missing.example' }).length, 0)
  assert.equal(filterAuditEntries(entries, { category: 'unknown' }).length, 0)
})

test('exports readable CSV rows with Chinese category and result labels', () => {
  const rows = auditCsvRows(entries.slice(0, 3))
  assert.equal(rows.length, 3)
  assert.equal(rows[1].category, '交互/脚本')
  assert.equal(rows[1].result, '允许')
  assert.equal(rows[2].result, '阻止')
  assert.equal(rows[1].requestId, 'r1')
  assert.deepEqual(auditCategories(entries[1]), ['interact', 'execute'])
})