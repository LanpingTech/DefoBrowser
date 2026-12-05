import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildImportReport } from '../electron/import-report.js'

test('reports a clean import', () => {
  const report = buildImportReport({
    kind: 'bookmarks',
    items: [
      { ok: true, label: '书签栏 / 工作' },
      { ok: true, label: '书签栏 / 阅读' },
    ],
  })
  assert.deepEqual(report, {
    kind: 'bookmarks',
    ok: true,
    total: 2,
    imported: 2,
    skipped: 0,
    failed: 0,
    items: [
      { ok: true, status: 'imported', label: '书签栏 / 工作', reason: '' },
      { ok: true, status: 'imported', label: '书签栏 / 阅读', reason: '' },
    ],
    reasons: [],
  })
})

test('counts failures and sorts reasons by count', () => {
  const report = buildImportReport({
    kind: 'extensions',
    items: [
      { ok: true, label: 'Reader Mode' },
      { ok: false, label: 'No Worker', reason: 'manifest v3 without background service worker' },
      { ok: false, label: 'Legacy', reason: 'unsupported manifest' },
      { ok: false, label: 'Broken', reason: 'unsupported manifest' },
      { ok: false, label: 'No Version', reason: 'missing version' },
    ],
  })
  assert.equal(report.ok, false)
  assert.equal(report.total, 5)
  assert.equal(report.imported, 1)
  assert.equal(report.failed, 4)
  assert.equal(report.skipped, 0)
  assert.deepEqual(report.reasons, [
    { reason: 'unsupported manifest', count: 2 },
    { reason: 'manifest v3 without background service worker', count: 1 },
    { reason: 'missing version', count: 1 },
  ])
  assert.equal(report.items[3].status, 'failed')
  assert.equal(report.items[3].label, 'Broken')
})

test('merges explicit skipped entries into the skipped count', () => {
  const report = buildImportReport({
    items: [
      { ok: true, label: 'Cookie: example.com' },
      { ok: false, status: 'skipped', label: 'Cookie: expired', reason: 'expired' },
    ],
    skipped: [
      { label: 'Cookie: locked', reason: 'locked by browser' },
      'Cookie: no value',
    ],
  })
  assert.equal(report.total, 4)
  assert.equal(report.imported, 1)
  assert.equal(report.skipped, 3)
  assert.equal(report.failed, 0)
  assert.equal(report.ok, true)
  assert.equal(report.items[2].status, 'skipped')
  assert.equal(report.items[3].label, 'Cookie: no value')
  assert.deepEqual(report.reasons.map(entry => entry.reason), ['expired', 'locked by browser'])
})

test('falls back to safe defaults for empty or invalid input', () => {
  assert.deepEqual(buildImportReport(), {
    kind: 'import',
    ok: true,
    total: 0,
    imported: 0,
    skipped: 0,
    failed: 0,
    items: [],
    reasons: [],
  })
  const report = buildImportReport({ items: null, skipped: null, kind: '' })
  assert.equal(report.kind, 'import')
  assert.equal(report.total, 0)
  const mixed = buildImportReport({ items: [null, 'plain', { name: 'From name', ok: true }] })
  assert.equal(mixed.total, 3)
  assert.equal(mixed.imported, 1)
  assert.equal(mixed.failed, 2)
  assert.equal(mixed.items[1].label, 'plain')
  assert.equal(mixed.items[2].label, 'From name')
})
