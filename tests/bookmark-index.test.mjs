import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BookmarkIndex } from '../electron/bookmark-index.js'

function tempFile(t) {
  const dir = mkdtempSync(join(tmpdir(), 'defo-bookmark-index-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return join(dir, 'bookmark-index.json')
}

test('中文查询命中标题，标题权重高于正文', () => {
  const index = new BookmarkIndex()
  index.upsert([
    { id: 'a', title: '考研调剂信息汇总', url: 'https://example.com/a', text: '名额与时间安排' },
    { id: 'b', title: '招生公告', url: 'https://example.com/b', text: '考研调剂名额已公布' },
  ])
  const results = index.search('考研调剂')
  assert.equal(results.length, 2)
  assert.equal(results[0].id, 'a')
  assert.equal(results[0].matchedBy, 'title')
  assert.equal(results[1].matchedBy, 'text')
  assert.ok(results[0].score > results[1].score)
})

test('英文查询大小写不敏感，中文二字组也能命中', () => {
  const index = new BookmarkIndex()
  index.upsert([
    { id: 'react', title: 'React 开发者文档', url: 'https://react.example.com/', text: 'Hooks 与状态管理' },
    { id: 'vue', title: 'Vue 入门教程', url: 'https://vue.example.com/', text: '模板语法' },
  ])
  const english = index.search('REACT')
  assert.equal(english.length, 1)
  assert.equal(english[0].id, 'react')
  assert.equal(english[0].matchedBy, 'title')
  const chinese = index.search('状态管理')
  assert.equal(chinese.length, 1)
  assert.equal(chinese[0].id, 'react')
  assert.equal(chinese[0].matchedBy, 'text')
})

test('URL 与目录命中分别标记 matchedBy', () => {
  const index = new BookmarkIndex()
  index.upsert([
    { id: 'nas', title: '内部系统', url: 'https://nas.example.com/docs', text: '', folder: '' },
    { id: 'folder', title: '项目主页', url: 'https://example.com/x', text: '', folder: '工作资料' },
  ])
  const [byUrl] = index.search('nas')
  assert.equal(byUrl.id, 'nas')
  assert.equal(byUrl.matchedBy, 'url')
  assert.equal(byUrl.score, 3)
  const [byFolder] = index.search('资料')
  assert.equal(byFolder.id, 'folder')
  assert.equal(byFolder.matchedBy, 'folder')
  assert.equal(byFolder.score, 1)
})

test('正文 snippet 围绕命中位置截取并压缩空白', () => {
  const index = new BookmarkIndex()
  const text = `${'背景介绍。\n'.repeat(30)}核心关键词出现在这里，后面还有补充内容。${'更多补充。'.repeat(30)}`
  index.upsert([{ id: 'long', title: '长页面', url: 'https://example.com/long', text }])
  const [result] = index.search('核心关键词')
  assert.match(result.snippet, /核心关键词/)
  assert.ok(result.snippet.startsWith('…'), 'snippet 应从命中处附近开始')
  assert.ok(result.snippet.length < text.length)
  assert.ok(!/\s{2,}|\n/.test(result.snippet), 'snippet 不应包含连续空白或换行')
})

test('无正文时 snippet 退回标题或 URL', () => {
  const index = new BookmarkIndex()
  index.upsert([
    { id: 'title', title: '标题命中页面', url: 'https://example.com/t', text: '' },
    { id: 'url', title: '', url: 'https://example.com/fallback-path', text: '' },
  ])
  assert.equal(index.search('标题命中').length, 1)
  assert.equal(index.search('fallback').length, 1)
  const [byUrl] = index.search('fallback')
  assert.match(byUrl.snippet, /fallback-path/)
})

test('多 token 分数相加，limit 生效', () => {
  const index = new BookmarkIndex()
  index.upsert([
    { id: 'both', title: 'React Hooks 指南', url: 'https://example.com/both', text: '' },
    { id: 'one', title: 'React 入门', url: 'https://example.com/one', text: '' },
  ])
  const all = index.search('react hooks')
  assert.equal(all.length, 2)
  assert.equal(all[0].id, 'both')
  assert.equal(all[0].score, 10)
  assert.equal(all[1].score, 5)
  assert.deepEqual(index.search('react hooks', { limit: 1 }).map(item => item.id), ['both'])
  assert.deepEqual(index.search('react hooks', { limit: 0 }), [])
})

test('无结果与空查询都返回空数组', () => {
  const index = new BookmarkIndex()
  index.upsert([{ id: 'a', title: '商品页面', url: 'https://example.com/a', text: '价格对比' }])
  assert.deepEqual(index.search('火星殖民计划'), [])
  assert.deepEqual(index.search('quantum blockchain'), [])
  assert.deepEqual(index.search(''), [])
  assert.deepEqual(index.search('   '), [])
})

test('upsert 按 id 去重更新并返回计数', () => {
  const index = new BookmarkIndex()
  assert.deepEqual(index.upsert([{ id: 'a', title: '旧标题', url: 'https://example.com/a' }]), { added: 1, updated: 0, total: 1 })
  assert.deepEqual(index.upsert([{ id: 'a', title: '新标题', url: 'https://example.com/a' }]), { added: 0, updated: 1, total: 1 })
  assert.equal(index.size(), 1)
  const [result] = index.search('新标题')
  assert.equal(result.id, 'a')
  assert.equal(result.title, '新标题')
  assert.equal(result.url, 'https://example.com/a')
})

test('超长正文截断到 20000 字', (t) => {
  const file = tempFile(t)
  const index = new BookmarkIndex({ file })
  index.upsert([{ id: 'big', title: '长文', url: 'https://example.com/big', text: '字'.repeat(25000) }])
  const saved = JSON.parse(readFileSync(file, 'utf8'))
  assert.equal(saved.length, 1)
  assert.equal(saved[0].text.length, 20000)
})

test('remove 删除条目并持久化，缺失 id 返回 false', (t) => {
  const file = tempFile(t)
  const index = new BookmarkIndex({ file })
  index.upsert([
    { id: 'a', title: 'A', url: 'https://example.com/a' },
    { id: 'b', title: 'B', url: 'https://example.com/b' },
  ])
  assert.equal(index.remove('a'), true)
  assert.equal(index.remove('a'), false)
  assert.equal(index.size(), 1)
  assert.equal(new BookmarkIndex({ file }).size(), 1)
})

test('clear 清空并持久化，返回删除数量', (t) => {
  const file = tempFile(t)
  const index = new BookmarkIndex({ file })
  index.upsert([
    { id: 'a', title: 'A', url: 'https://example.com/a' },
    { id: 'b', title: 'B', url: 'https://example.com/b' },
  ])
  assert.deepEqual(index.clear(), { removed: 2 })
  assert.equal(index.size(), 0)
  assert.deepEqual(index.search('A'), [])
  assert.equal(new BookmarkIndex({ file }).size(), 0)
})

test('持久化后重新加载可以搜索，且不残留临时文件', (t) => {
  const file = tempFile(t)
  const first = new BookmarkIndex({ file })
  first.upsert([{ id: 'p', title: '持久化页面', url: 'https://example.com/p', text: '保存后的内容' }])
  const second = new BookmarkIndex({ file })
  assert.equal(second.size(), 1)
  const results = second.search('持久化')
  assert.equal(results.length, 1)
  assert.equal(results[0].url, 'https://example.com/p')
  assert.throws(() => readFileSync(`${file}.tmp`, 'utf8'))
})

test('损坏或非数组的 JSON 按空索引容错，之后仍可写入', (t) => {
  const file = tempFile(t)
  writeFileSync(file, '{ this is not json', 'utf8')
  const broken = new BookmarkIndex({ file })
  assert.equal(broken.size(), 0)
  assert.deepEqual(broken.search('任意'), [])
  assert.deepEqual(broken.upsert([{ id: 'n', title: '新页面', url: 'https://example.com/n' }]), { added: 1, updated: 0, total: 1 })
  assert.equal(new BookmarkIndex({ file }).size(), 1)

  const other = tempFile(t)
  writeFileSync(other, '{"id":"x"}', 'utf8')
  assert.equal(new BookmarkIndex({ file: other }).size(), 0)
})

test('不修改入参对象，内存模式不写文件', () => {
  const records = [
    Object.freeze({ id: 'x', title: ' 标题 ', url: 'https://example.com/x', text: '正文'.repeat(12000), folder: '工作', savedAt: 1 }),
    Object.freeze({ id: 'y', title: '另一个', url: 'https://example.com/y', text: '', folder: '', savedAt: 2 }),
  ]
  const snapshot = records.map(record => ({ ...record }))
  const index = new BookmarkIndex()
  index.upsert(records)
  assert.deepEqual(records.map(record => ({ ...record })), snapshot)
  assert.equal(records[0].text.length, 24000)
  assert.equal(index.size(), 2)
  index.remove('x')
  index.clear()
  assert.equal(index.size(), 0)
})

test('同分结果按标题 zh-CN 排序保持稳定', () => {
  const index = new BookmarkIndex()
  index.upsert([
    { id: 'b', title: 'B 页面说明', url: 'https://example.com/b' },
    { id: 'a', title: 'A 页面说明', url: 'https://example.com/a' },
  ])
  const results = index.search('页面说明')
  assert.deepEqual(results.map(item => item.id), ['a', 'b'])
  assert.equal(results[0].score, results[1].score)
})

test('1 万条书签搜索 P95 不超过 300ms', () => {
  const index = new BookmarkIndex()
  const records = []
  for (let i = 0; i < 10000; i += 1) {
    records.push({
      id: `record-${i}`,
      title: `项目 ${i} 文档`,
      url: `https://example.com/${i}`,
      text: `这是第 ${i} 条书签的正文，包含项目说明和搜索关键词 ${i % 7 === 0 ? 'alpha' : 'beta'}`,
      folder: i % 2 === 0 ? '工作' : '资料',
    })
  }
  index.upsert(records)
  const queries = ['项目', '文档', 'alpha', '搜索关键词', 'example.com', '第 9999 条']
  for (const query of queries) index.search(query)
  const timings = []
  for (let i = 0; i < 30; i += 1) {
    const query = queries[i % queries.length]
    const start = performance.now()
    index.search(query)
    timings.push(performance.now() - start)
  }
  timings.sort((a, b) => a - b)
  const p95 = timings[Math.max(0, Math.ceil(timings.length * 0.95) - 1)]
  assert.ok(p95 <= 300, `P95 ${p95.toFixed(1)}ms`)
})
