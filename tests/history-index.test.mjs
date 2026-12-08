import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HistoryIndex } from '../electron/history-index.js'

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'defo-history-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return new HistoryIndex(join(dir, 'history.json'))
}

test('records pages and searches title, url and body', (t) => {
  const index = fixture(t)
  index.record({
    url: 'https://example.com/post/1',
    title: '考研调剂信息汇总',
    text: '调剂名额与时间安排，附院校列表',
  })
  index.record({
    url: 'https://example.com/shop',
    title: '商品比价',
    text: '两款耳机的价格对比',
  })
  const results = index.search('考研调剂')
  assert.equal(results.length, 1)
  assert.match(results[0].title, /考研调剂/)
  assert.match(results[0].snippet, /调剂名额/)
})

test('understands recent time words and filters by visit date', (t) => {
  const index = fixture(t)
  const now = new Date(2026, 11, 4, 12, 0, 0)
  index.record({
    url: 'https://example.com/last-week',
    title: '考研调剂信息',
    text: '上周的记录',
    visitedAt: new Date(2026, 10, 26, 10, 0, 0).getTime(),
  })
  index.record({
    url: 'https://example.com/old',
    title: '考研调剂信息',
    text: '更早的记录',
    visitedAt: new Date(2026, 10, 10, 10, 0, 0).getTime(),
  })
  const results = index.search('上周看过的考研调剂信息', { now })
  assert.equal(results.length, 1)
  assert.equal(results[0].url, 'https://example.com/last-week')
})

test('returns recent pages when the query only contains a time range', (t) => {
  const index = fixture(t)
  const now = new Date(2026, 11, 4, 12, 0, 0)
  index.record({
    url: 'https://example.com/today',
    title: '今天的页面',
    visitedAt: new Date(2026, 11, 4, 9, 0, 0).getTime(),
  })
  index.record({
    url: 'https://example.com/old',
    title: '旧页面',
    visitedAt: new Date(2026, 10, 1, 9, 0, 0).getTime(),
  })
  const results = index.search('今天', { now })
  assert.equal(results.length, 1)
  assert.equal(results[0].url, 'https://example.com/today')
})

test('returns no results instead of fabricating matches', (t) => {
  const index = fixture(t)
  index.record({ url: 'https://example.com/a', title: '商品页面', text: '价格' })
  assert.deepEqual(index.search('完全不存在的关键词'), [])
})

test('does not index login, payment or account pages', (t) => {
  const index = fixture(t)
  index.record({ url: 'https://example.com/login', title: '登录', text: '密码' })
  index.record({ url: 'https://example.com/checkout/payment', title: '支付', text: '卡号' })
  index.record({ url: 'https://example.com/callback?challenge=abc&machine_token=secret', title: '授权回调', text: '令牌' })
  index.record({ url: 'https://chat.example.com/conversation/1', title: '私人对话', text: '聊天' })
  index.record({ url: 'https://example.com/article', title: '正常文章', text: '内容' })
  assert.equal(index.search('正常文章').length, 1)
  assert.equal(index.search('登录').length, 0)
  assert.equal(index.search('支付').length, 0)
  assert.equal(index.search('授权回调').length, 0)
  assert.equal(index.search('私人对话').length, 0)
})

test('persists entries across instances', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-history-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'history.json')
  const first = new HistoryIndex(file)
  first.record({ url: 'https://example.com/persist', title: '持久化页面', text: '内容' })
  first.close()
  const second = new HistoryIndex(file)
  assert.equal(second.search('持久化').length, 1)
})

test('中文自然语言“上周看过的调剂信息”结合时间与近义匹配', (t) => {
  const index = fixture(t)
  const now = new Date(2026, 11, 4, 12, 0, 0)
  index.record({
    url: 'https://example.com/supplement',
    title: '2026 硕士研究生补录公告',
    text: '补录名额与复试安排，附院校列表',
    visitedAt: new Date(2026, 10, 26, 10, 0, 0).getTime(),
  })
  index.record({
    url: 'https://example.com/old-transfer',
    title: '调剂经验分享',
    text: '去年的调剂流程',
    visitedAt: new Date(2026, 10, 10, 10, 0, 0).getTime(),
  })
  index.record({
    url: 'https://example.com/headphones',
    title: '耳机对比评测',
    text: '两款耳机的价格与音质',
    visitedAt: new Date(2026, 10, 27, 10, 0, 0).getTime(),
  })
  const results = index.search('上周看过的调剂信息', { now })
  assert.equal(results.length, 1)
  assert.equal(results[0].url, 'https://example.com/supplement')
  assert.match(results[0].snippet, /补录名额/)
})

test('中英混合查询同时匹配英文词和中文词', (t) => {
  const index = fixture(t)
  index.record({ url: 'https://example.com/react', title: 'React 面试高频题', text: 'Hooks 与状态管理' })
  index.record({ url: 'https://example.com/vue', title: 'Vue 入门教程', text: '模板语法' })
  const results = index.search('react 面试')
  assert.equal(results.length, 1)
  assert.equal(results[0].url, 'https://example.com/react')
})

test('通用别名词命中：职位 / job 可以找回招聘岗位', (t) => {
  const index = fixture(t)
  index.record({ url: 'https://example.com/jobs', title: '招聘岗位：前端工程师', text: '负责前端开发' })
  index.record({ url: 'https://example.com/doc', title: '产品说明书', text: '使用说明' })
  assert.equal(index.search('职位').length, 1)
  assert.equal(index.search('job').length, 1)
})

test('时间范围过滤与语义匹配叠加', (t) => {
  const index = fixture(t)
  const now = new Date(2026, 11, 4, 12, 0, 0)
  index.record({
    url: 'https://example.com/yesterday',
    title: '调剂信息更新',
    text: '新的名额',
    visitedAt: new Date(2026, 11, 3, 9, 0, 0).getTime(),
  })
  index.record({
    url: 'https://example.com/day-before',
    title: '调剂信息汇总',
    text: '旧的名额',
    visitedAt: new Date(2026, 11, 2, 9, 0, 0).getTime(),
  })
  const results = index.search('昨天的调剂信息', { now })
  assert.equal(results.length, 1)
  assert.equal(results[0].url, 'https://example.com/yesterday')
})

test('中英文无命中都返回空，不编造结果', (t) => {
  const index = fixture(t)
  index.record({ url: 'https://example.com/article', title: '商品页面', text: '价格对比' })
  assert.deepEqual(index.search('quantum blockchain'), [])
  assert.deepEqual(index.search('火星殖民计划'), [])
})

test('多词匹配优先覆盖更多概念，limit 生效且顺序稳定', (t) => {
  const index = fixture(t)
  const base = new Date(2026, 11, 1, 9, 0, 0).getTime()
  index.record({ url: 'https://example.com/both', title: '调剂信息 复试名单', text: '调剂与复试安排', visitedAt: base })
  index.record({ url: 'https://example.com/transfer', title: '调剂经验分享', text: '调剂流程', visitedAt: base + 1000 })
  index.record({ url: 'https://example.com/interview', title: '复试攻略', text: '面试准备', visitedAt: base + 2000 })
  const all = index.search('调剂 复试')
  assert.equal(all.length, 3)
  assert.equal(all[0].url, 'https://example.com/both')
  const limited = index.search('调剂 复试', { limit: 2 })
  assert.equal(limited.length, 2)
  assert.deepEqual(limited.map(item => item.url), all.slice(0, 2).map(item => item.url))
  assert.deepEqual(index.search('调剂 复试').map(item => item.id), all.map(item => item.id))
})

test('scrubs page body text without dropping history entries', (t) => {
  const index = fixture(t)
  const first = index.record({ url: 'https://example.com/a', title: '页面 A', text: '正文 A' })
  const second = index.record({ url: 'https://example.com/b', title: '页面 B', text: '正文 B' })
  assert.equal(index.scrubText(), 2)
  assert.equal(index.get(first.id).text, '')
  assert.equal(index.get(second.id).text, '')
  assert.equal(index.search('页面').length, 2)
})

test('snippet 按命中位置截取并标记命中词', (t) => {
  const index = fixture(t)
  const text = `${'背景说明。'.repeat(40)}调剂名额已经公布，请及时查看。`
  index.record({ url: 'https://example.com/long', title: '页面', text })
  const results = index.search('调剂名额')
  assert.equal(results.length, 1)
  assert.match(results[0].snippet, /调剂名额/)
  assert.ok(results[0].snippet.startsWith('…'), 'snippet should start around the match, not at the fixed beginning')
  assert.ok(results[0].snippet.length < text.length)
  assert.ok(results[0].highlights.includes('调剂名额'))
})