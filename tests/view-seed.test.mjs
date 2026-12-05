import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pickHumanSeedUrl } from '../electron/view-seed.js'

test('seeds from the visible human tab', () => {
  const records = [
    { key: 'human-a', kind: 'human', url: 'https://www.baidu.com/' },
    { key: 'agent-1', kind: 'agent', url: 'https://example.com/' },
  ]
  assert.equal(pickHumanSeedUrl(records, { preferKey: 'human-a' }), 'https://www.baidu.com/')
})

test('ignores agents, blank pages and non-http urls', () => {
  const records = [
    { key: 'agent-1', kind: 'agent', url: 'https://example.com/' },
    { key: 'human-a', kind: 'human', url: 'about:blank' },
    { key: 'human-b', kind: 'human', url: 'data:text/html,blank' },
    { key: 'human-c', kind: 'human', url: 'file:///C:/secret.txt' },
  ]
  assert.equal(pickHumanSeedUrl(records), '')
})

test('prefers a human tab in the active workspace', () => {
  const records = [
    { key: 'human-a', kind: 'human', url: 'https://a.example.com/' },
    { key: 'human-b', kind: 'human', url: 'https://b.example.com/' },
  ]
  const workspaces = { 'human-a': 'work', 'human-b': 'personal' }
  assert.equal(
    pickHumanSeedUrl(records, { workspaceId: 'work', workspaceOf: key => workspaces[key] }),
    'https://a.example.com/',
  )
})

test('falls back to the newest human tab when the workspace has none', () => {
  const records = [
    { key: 'human-a', kind: 'human', url: 'https://a.example.com/' },
    { key: 'human-b', kind: 'human', url: 'https://b.example.com/' },
  ]
  assert.equal(
    pickHumanSeedUrl(records, { workspaceId: 'empty', workspaceOf: () => 'other' }),
    'https://b.example.com/',
  )
})

test('a hidden visible-key hint does not override a missing human record', () => {
  const records = [{ key: 'human-a', kind: 'human', url: 'https://a.example.com/' }]
  assert.equal(pickHumanSeedUrl(records, { preferKey: 'agent-9' }), 'https://a.example.com/')
})