import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(import.meta.dirname, '..')

test('the agent access panel exposes site, action and result filters', () => {
  const html = readFileSync(join(ROOT, 'electron/rail.html'), 'utf8')
  for (const id of ['agent-audit-site', 'agent-audit-category', 'agent-audit-result', 'agent-audit-export-csv', 'agent-audit-export-json']) {
    assert.match(html, new RegExp(`id="${id}"`))
  }
  assert.match(html, /value="blocked">阻止/)
  assert.match(html, /value="failed">失败/)
})

test('the rail filters audit rows and exports the current filter', () => {
  const rail = readFileSync(join(ROOT, 'electron/rail.js'), 'utf8')
  assert.match(rail, /function auditResultOf/)
  assert.match(rail, /function filteredAuditEntries/)
  assert.match(rail, /exportAgentAudit\(\{ format, filters: \{ \.\.\.auditFilters \} \}\)/)
})

test('the main process keeps 30 entries and exports filtered CSV or JSON', () => {
  const main = readFileSync(join(ROOT, 'electron/main.js'), 'utf8')
  assert.match(main, /audit: agentAudit\.slice\(-30\)/)
  assert.match(main, /workbench:agent-audit-export/)
  assert.match(main, /filterAuditEntries\(agentAudit, filters\)/)
  assert.match(main, /auditCsvRows\(entries\)/)

  const preload = readFileSync(join(ROOT, 'electron/rail-preload.cjs'), 'utf8')
  assert.match(preload, /exportAgentAudit: payload => ipcRenderer\.invoke\('workbench:agent-audit-export'/)
})