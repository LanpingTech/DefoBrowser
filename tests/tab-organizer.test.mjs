import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  TAB_ORGANIZER_MAX_GROUPS,
  TAB_ORGANIZER_MIN_TABS,
  applySuggestions,
  organizeTabs,
} from '../electron/tab-organizer.js'

function tab(key, label, url, extra = {}) {
  return { key, label, url, groupId: '', workspaceId: 'default', ...extra }
}

test('groups tabs that share the same site and keeps input order', () => {
  const tabs = [
    tab('t1', 'deepseek-ai/dsh', 'https://www.github.com/deepseek-ai/dsh'),
    tab('t2', 'issue 列表', 'https://github.com/deepseek-ai/dsh/issues'),
    tab('t3', 'pull 请求', 'https://github.com/deepseek-ai/dsh/pulls'),
    tab('t4', '独立页面', 'https://example.com/one'),
  ]
  const result = organizeTabs(tabs)
  assert.equal(result.suggestions.length, 1)
  const [group] = result.suggestions
  assert.equal(group.kind, 'domain')
  assert.equal(group.name, 'GitHub')
  assert.deepEqual(group.tabKeys, ['t1', 't2', 't3'])
  assert.deepEqual(result.ungrouped, ['t4'])
  assert.ok(group.confidence > 0 && group.confidence <= 1)
  assert.match(group.reason, /github\.com/)
  assert.equal(result.stats.total, 4)
  assert.equal(result.stats.suggested, 3)
  assert.equal(result.stats.groups, 1)
})

test('unknown domains keep the raw domain as the group name', () => {
  const result = organizeTabs([
    tab('a', '首页', 'https://docs.internal.example/a'),
    tab('b', '说明', 'https://docs.internal.example/b'),
  ])
  assert.equal(result.suggestions[0].name, 'docs.internal.example')
})

test('clusters leftover tabs by title keywords', () => {
  const tabs = [
    tab('k1', '商品详情 - 机械键盘', 'https://shop-a.example/item/1'),
    tab('k2', '购物车（3 件）', 'https://shop-b.example/cart'),
    tab('k3', '我的订单', 'https://shop-c.example/orders'),
    tab('k4', '随便看看', 'https://other.example/x'),
  ]
  const result = organizeTabs(tabs)
  const group = result.suggestions.find(item => item.kind === 'keyword')
  assert.ok(group)
  assert.equal(group.name, '购物')
  assert.deepEqual(group.tabKeys, ['k1', 'k2', 'k3'])
  assert.deepEqual(result.ungrouped, ['k4'])
})

test('domain groups win over keyword groups and keep their tabs exclusively', () => {
  const tabs = [
    tab('d1', '文档中心', 'https://docs.example.com/a'),
    tab('d2', '文档列表', 'https://www.docs.example.com/b'),
    tab('d3', '使用文档', 'https://docs.example.com/c'),
    tab('k1', '接口文档', 'https://api-one.example/x'),
    tab('k2', '部署文档', 'https://api-two.example/y'),
  ]
  const result = organizeTabs(tabs)
  const domainGroup = result.suggestions.find(item => item.kind === 'domain')
  const keywordGroup = result.suggestions.find(item => item.kind === 'keyword')
  assert.deepEqual(domainGroup.tabKeys, ['d1', 'd2', 'd3'])
  assert.deepEqual(keywordGroup.tabKeys, ['k1', 'k2'])
  assert.ok(domainGroup.confidence > keywordGroup.confidence)
  const seen = new Set()
  for (const item of result.suggestions) {
    for (const key of item.tabKeys) {
      assert.equal(seen.has(key), false, `${key} 出现在多个建议组`)
      seen.add(key)
    }
  }
})

test('tabs already inside a group are never suggested again', () => {
  const groups = [{ id: 'grp-1', name: '调研', workspaceId: 'default' }]
  const tabs = [
    tab('g1', 'GitHub 仓库', 'https://github.com/a/b', { groupId: 'grp-1' }),
    tab('n1', 'GitHub 首页', 'https://github.com/'),
    tab('n2', 'GitHub 趋势', 'https://github.com/trending'),
  ]
  const result = organizeTabs(tabs, groups)
  assert.equal(result.suggestions.length, 1)
  assert.deepEqual(result.suggestions[0].tabKeys, ['n1', 'n2'])
  assert.deepEqual(result.ungrouped, [])
  assert.equal(result.stats.alreadyGrouped, 1)
  assert.equal(result.stats.existingGroups, 1)
})

test('a single tab never becomes a suggestion group', () => {
  const result = organizeTabs([tab('solo', '订单详情', 'https://solo.example/1')])
  assert.deepEqual(result.suggestions, [])
  assert.deepEqual(result.ungrouped, ['solo'])
  assert.equal(result.stats.groups, 0)
})

test(`caps suggestions at ${TAB_ORGANIZER_MAX_GROUPS} groups of at least ${TAB_ORGANIZER_MIN_TABS} tabs`, () => {
  const tabs = []
  for (let i = 0; i < 10; i += 1) {
    tabs.push(tab(`d${i}-1`, `站点 ${i}`, `https://site-${i}.example/a`))
    tabs.push(tab(`d${i}-2`, `站点 ${i} 详情`, `https://site-${i}.example/b`))
  }
  const result = organizeTabs(tabs)
  assert.equal(result.suggestions.length, TAB_ORGANIZER_MAX_GROUPS)
  assert.equal(result.suggestions[0].name, 'site-0.example')
  for (const group of result.suggestions) {
    assert.ok(group.tabKeys.length >= TAB_ORGANIZER_MIN_TABS)
  }
  // 超出的两个域名（各 2 个标签）留在未分组里。
  assert.deepEqual(result.ungrouped, ['d8-1', 'd8-2', 'd9-1', 'd9-2'])
})

test('duplicate tab keys are merged and tabKeys stay de-duplicated in input order', () => {
  const tabs = [
    tab('x1', 'A', 'https://same.example/1'),
    { key: 'x2', label: 'B', url: 'https://same.example/2' },
    { key: 'x1', label: 'A 副本', url: 'https://same.example/1' },
    { key: 'x2', label: 'B 副本', url: 'https://same.example/2' },
  ]
  const result = organizeTabs(tabs)
  assert.deepEqual(result.suggestions[0].tabKeys, ['x1', 'x2'])
  assert.equal(result.stats.total, 2)
  assert.equal(result.stats.skipped, 2)
})

test('organizeTabs does not mutate its inputs', () => {
  const tabs = [
    tab('m1', '商品详情', 'https://www.shop.example/1'),
    tab('m2', '我的订单', 'https://shop.example/2'),
  ]
  const groups = [{ id: 'grp-1', name: '已有', workspaceId: 'default' }]
  const options = { maxGroups: 5 }
  const snapshot = JSON.stringify({ tabs, groups, options })
  const result = organizeTabs(tabs, groups, options)
  assert.equal(JSON.stringify({ tabs, groups, options }), snapshot)
  assert.notEqual(result.suggestions[0], tabs[0])
  assert.equal(result.suggestions[0].tabKeys.includes('m1'), true)
})

test('applySuggestions creates groups then assigns every tab key', () => {
  const calls = []
  const result = applySuggestions(
    [
      { name: 'GitHub', color: '#2f6fdf', tabKeys: ['a', 'b'] },
      { name: '购物', color: '#1f9d55', tabKeys: ['c'] },
    ],
    {
      createGroup: ({ name, color }) => {
        calls.push(`create:${name}:${color}`)
        return { id: `grp-${name}` }
      },
      assignTab: (key, groupId) => calls.push(`assign:${key}:${groupId}`),
    },
  )
  assert.deepEqual(result.created.map(group => group.id), ['grp-GitHub', 'grp-购物'])
  assert.deepEqual(result.assigned, [
    { tabKey: 'a', groupId: 'grp-GitHub' },
    { tabKey: 'b', groupId: 'grp-GitHub' },
    { tabKey: 'c', groupId: 'grp-购物' },
  ])
  assert.deepEqual(result.failed, [])
  assert.deepEqual(calls, [
    'create:GitHub:#2f6fdf',
    'assign:a:grp-GitHub',
    'assign:b:grp-GitHub',
    'create:购物:#1f9d55',
    'assign:c:grp-购物',
  ])
})

test('applySuggestions records failures without stopping later work', () => {
  const result = applySuggestions(
    [
      { name: '会失败的分组', tabKeys: ['a'] },
      { name: '部分失败', tabKeys: ['b', 'c'] },
      { name: '正常分组', tabKeys: ['b', 'd'] },
      { name: '空分组', tabKeys: [] },
    ],
    {
      createGroup: ({ name }) => {
        if (name === '会失败的分组') throw new Error('分组数量已达上限')
        return { id: `grp-${name}` }
      },
      assignTab: (key) => {
        if (key === 'b') throw new Error('标签不存在')
      },
    },
  )
  assert.deepEqual(result.created.map(group => group.id), ['grp-部分失败', 'grp-正常分组'])
  assert.deepEqual(result.assigned, [
    { tabKey: 'c', groupId: 'grp-部分失败' },
    { tabKey: 'd', groupId: 'grp-正常分组' },
  ])
  assert.deepEqual(result.failed, [
    { name: '会失败的分组', tabKey: '', error: '分组数量已达上限' },
    { name: '部分失败', tabKey: 'b', error: '标签不存在' },
    { name: '正常分组', tabKey: 'b', error: '标签不存在' },
    { name: '空分组', tabKey: '', error: '没有可分配的标签' },
  ])
})

test('applySuggestions rejects invalid createGroup results and empty names', () => {
  const result = applySuggestions(
    [
      { name: '无 id', tabKeys: ['a'] },
      { name: '   ', tabKeys: ['b'] },
    ],
    { createGroup: () => ({}), assignTab: () => {} },
  )
  assert.deepEqual(result.created, [])
  assert.deepEqual(result.assigned, [])
  assert.deepEqual(result.failed, [
    { name: '无 id', tabKey: '', error: 'createGroup 未返回分组 id' },
    { name: '', tabKey: '', error: '分组名称不能为空' },
  ])
  assert.deepEqual(applySuggestions(null).failed, [])
})
