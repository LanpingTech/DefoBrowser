import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { TAB_GROUP_COLORS, TabGroupStore, buildTabGroupView, normalizeTabGroups } from '../electron/tab-groups.js'

test('creates workspace-scoped groups with palette colors and restores them', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-tab-groups-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'tab-groups.json')
  const store = new TabGroupStore(file)
  const research = store.create('default', '调研', TAB_GROUP_COLORS[2])
  const shopping = store.create('ws-1', '购物', TAB_GROUP_COLORS[1])
  assert.equal(research.color, TAB_GROUP_COLORS[2])
  assert.equal(store.list('default').length, 1)
  assert.equal(store.list('ws-1').length, 1)
  assert.equal(store.list('default')[0].name, '调研')

  const reloaded = new TabGroupStore(file)
  assert.deepEqual(reloaded.list('default'), [research])
  assert.deepEqual(reloaded.list('ws-1'), [shopping])
})

test('falls back to a safe palette color and rejects empty names', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-tab-groups-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const store = new TabGroupStore(join(dir, 'tab-groups.json'))
  const group = store.create('default', '主题', 'javascript:alert(1)')
  assert.ok(TAB_GROUP_COLORS.includes(group.color))
  assert.throws(() => store.create('default', '   '))
  const renamed = store.rename(group.id, '  新主题  ', TAB_GROUP_COLORS[3])
  assert.equal(renamed.name, '新主题')
  assert.equal(renamed.color, TAB_GROUP_COLORS[3])
  assert.equal(store.remove(group.id), true)
  assert.equal(store.remove(group.id), false)
})

test('normalizes saved groups and drops invalid entries', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-tab-groups-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'tab-groups.json')
  writeFileSync(file, JSON.stringify({
    version: 1,
    items: [
      { id: 'grp-a', name: 'A', color: '#2f6fdf', workspaceId: 'default' },
      { id: 'grp-a', name: '重复', color: '#2f6fdf', workspaceId: 'default' },
      { id: '', name: '无 id', color: '#2f6fdf' },
      { id: 'grp-b', name: '', color: '#2f6fdf' },
    ],
  }), 'utf8')
  const store = new TabGroupStore(file)
  assert.equal(store.list().length, 1)
  assert.equal(store.list()[0].workspaceId, 'default')
  writeFileSync(file, '{broken', 'utf8')
  assert.deepEqual(new TabGroupStore(file).list(), [])
  assert.deepEqual(normalizeTabGroups(null).items, [])
})

test('removes groups together with their workspace', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-tab-groups-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const store = new TabGroupStore(join(dir, 'tab-groups.json'))
  store.create('default', '默认组')
  store.create('ws-9', '临时组一')
  store.create('ws-9', '临时组二')
  assert.equal(store.removeWorkspace('ws-9'), 2)
  assert.equal(store.list('ws-9').length, 0)
  assert.equal(store.list('default').length, 1)
})

test('builds grouped tab view with counts and active flags', () => {
  const groups = [
    { id: 'grp-1', name: '调研', color: '#2f6fdf', workspaceId: 'default' },
    { id: 'grp-2', name: '购物', color: '#1f9d55', workspaceId: 'default' },
  ]
  const tabs = [
    { key: 'human-1', label: 'A', url: 'https://a.example', active: true, groupId: 'grp-1' },
    { key: 'human-2', label: 'B', url: 'https://b.example', active: false, groupId: 'grp-1' },
    { key: 'human-3', label: 'C', url: '', active: false, groupId: 'grp-2' },
    { key: 'human-4', label: 'D', url: '', active: false, groupId: '' },
  ]
  const view = buildTabGroupView(groups, tabs)
  assert.equal(view[0].count, 2)
  assert.equal(view[0].tabs[0].active, true)
  assert.equal(view[1].count, 1)
  assert.deepEqual(buildTabGroupView(null, null), [])
})

test('rail color palette mirrors the shared safe palette', () => {
  const source = readFileSync(join(import.meta.dirname, '..', 'electron', 'rail.js'), 'utf8')
  const match = source.match(/const TAB_GROUP_COLORS = \[([^\]]+)\]/)
  assert.ok(match, 'rail.js palette not found')
  const colors = [...match[1].matchAll(/'([^']+)'/g)].map(item => item[1])
  assert.deepEqual(colors, [...TAB_GROUP_COLORS])
})