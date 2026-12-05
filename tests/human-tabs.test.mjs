import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { humanTabsFromRecords, loadHumanTabs, normalizeSavedTabs, saveHumanTabs } from '../electron/human-tabs.js'

test('normalizes saved tabs and drops invalid URLs', () => {
  const value = normalizeSavedTabs({
    activeWorkspaceId: 'ws-1',
    tabs: [
      { workspaceId: 'ws-1', url: 'https://example.com/a', label: 'A', profileKey: 'work' },
      { workspaceId: 'ws-2', url: 'chrome://settings', label: 'Settings' },
      { workspaceId: 'ws-2', url: 'https://example.com/b', label: 'B' },
    ],
  })
  assert.equal(value.activeWorkspaceId, 'ws-1')
  assert.equal(value.tabs.length, 2)
  assert.equal(value.tabs[0].profileKey, 'work')
  assert.equal(value.tabs[1].workspaceId, 'ws-2')
})

test('round-trips human tabs and serializes view records', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-human-tabs-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'human-tabs.json')
  const payload = humanTabsFromRecords([
    { kind: 'human', url: 'https://example.com/a', label: 'A', workspaceId: 'ws-1', profileKey: 'work' },
    { kind: 'agent', url: 'https://example.com/agent', label: 'Agent' },
  ], 'ws-1')
  saveHumanTabs(file, payload)
  const loaded = loadHumanTabs(file)
  assert.equal(loaded.activeWorkspaceId, 'ws-1')
  assert.deepEqual(loaded.tabs, [{ workspaceId: 'ws-1', url: 'https://example.com/a', label: 'A', profileKey: 'work' }])
})

test('round-trips tab group assignments and drops malformed ids', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-human-tabs-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'human-tabs.json')
  const payload = humanTabsFromRecords([
    { kind: 'human', url: 'https://example.com/g', label: 'G', workspaceId: 'ws-1', groupId: 'grp-1234' },
    { kind: 'human', url: 'https://example.com/bad', label: 'Bad', workspaceId: 'ws-1', groupId: 'bad group id' },
  ], 'ws-1')
  saveHumanTabs(file, payload)
  const loaded = loadHumanTabs(file)
  assert.equal(loaded.tabs[0].groupId, 'grp-1234')
  assert.equal('groupId' in loaded.tabs[1], false)
  const normalized = normalizeSavedTabs({ tabs: [{ url: 'https://example.com/x', groupId: 42 }] })
  assert.equal('groupId' in normalized.tabs[0], false)
})