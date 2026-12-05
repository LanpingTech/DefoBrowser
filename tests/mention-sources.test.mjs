import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildMultiTabContext, tabIdsInGroup } from '../electron/context-builder.js'

const ROOT = join(import.meta.dirname, '..')

const TASKS = [
  {
    key: 't1',
    groupId: 'g1',
    workspaceId: 'default',
    tabsInfo: [{ id: 'tab-a', label: 'A', url: 'https://a.example/' }, { id: 'tab-b', label: 'B', url: 'https://b.example/' }],
  },
  {
    key: 't2',
    groupId: 'g1',
    workspaceId: 'work',
    tabsInfo: [{ id: 'tab-c', label: 'C', url: 'https://c.example/' }],
  },
  {
    key: 't3',
    groupId: 'g2',
    workspaceId: 'default',
    tabsInfo: [{ id: 'tab-d', label: 'D', url: 'https://d.example/' }],
  },
  {
    key: 't4',
    workspaceId: 'default',
    tabsInfo: [{ id: 'tab-e', label: 'E', url: 'https://e.example/' }],
  },
]

test('group references include only the explicit group and workspace tabs', () => {
  assert.deepEqual(tabIdsInGroup(TASKS, 'g1', 'default'), ['tab-a', 'tab-b'])
  assert.deepEqual(tabIdsInGroup(TASKS, 'g1', 'work'), ['tab-c'])
  assert.deepEqual(tabIdsInGroup(TASKS, 'g2', 'default'), ['tab-d'])
  assert.deepEqual(tabIdsInGroup(TASKS, '', 'default'), [])
  assert.deepEqual(tabIdsInGroup(TASKS, 'missing', 'default'), [])
})

test('multi-tab context contains only the explicitly selected sources', () => {
  const context = buildMultiTabContext({
    tabs: [
      { title: 'A', url: 'https://a.example/', text: '组内页面 A' },
      { title: 'B', url: 'https://b.example/', text: '组内页面 B' },
    ],
  })
  assert.match(context, /组内页面 A/)
  assert.match(context, /组内页面 B/)
  assert.ok(!context.includes('未引用页面'))
})

test('mention menu exposes tag groups and screenshot without duplicating the command entry', () => {
  const source = readFileSync(join(ROOT, 'electron', 'main.js'), 'utf8')
  assert.match(source, /label: '引用标签组'/)
  assert.match(source, /label: '引用当前截图'/)
  assert.match(source, /includeScreenshot = true/)
  const commandMenu = source.slice(
    source.indexOf('function showTopbarCommandMenu'),
    source.indexOf("ipcMain.handle('workbench:ask-ai'", source.indexOf('function showTopbarCommandMenu')),
  )
  assert.match(commandMenu, /buildMentionItems\(\{ includeScreenshot: false \}\)/)
  assert.equal((commandMenu.match(/label: '引用当前截图'/g) ?? []).length, 0)
  assert.equal((commandMenu.match(/label: '截图提问（当前页面）'/g) ?? []).length, 1)
  assert.match(source, /async function referenceTabGroup/)
  assert.match(source, /tabIdsInGroup\(tasks, group\.id, workspaceId\)/)
  assert.match(source, /insertIntoChat\(context, '标签组引用'\)/)
})