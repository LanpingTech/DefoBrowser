import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildHistoryContext, buildMultiTabContext, buildPageContext, buildSelectionContext, parseSourceBlocks } from '../electron/context-builder.js'

test('selection context shows the send scope and citation requirement', () => {
  const text = buildSelectionContext({
    selection: '这是一段选中文字',
    title: '示例页面',
    url: 'https://example.com/a',
  })
  assert.match(text, /本次发送范围/)
  assert.match(text, /将发送 1 个来源/)
  assert.match(text, /https:\/\/example\.com\/a/)
  assert.match(text, /这是一段选中文字/)
  assert.match(text, /Markdown 链接标注出处/)
})

test('multi-tab context includes only the selected tabs', () => {
  const text = buildMultiTabContext({
    tabs: [
      { title: '页面 A', url: 'https://a.example', text: 'A 内容' },
      { title: '页面 B', url: 'https://b.example', text: 'B 内容' },
    ],
  })
  assert.match(text, /将发送 2 个来源/)
  assert.match(text, /页面 A/)
  assert.match(text, /页面 B/)
  assert.match(text, /A 内容/)
  assert.match(text, /B 内容/)
  assert.doesNotMatch(text, /页面 C/)
  assert.match(text, /不要混入未选中的内容/)
})

test('history context carries the query, time and snippet', () => {
  const text = buildHistoryContext({
    query: '上周看过的考研调剂',
    entries: [{
      title: '考研调剂信息',
      url: 'https://example.com/post',
      snippet: '调剂名额与时间安排',
      visitedAt: '2026-11-27T10:00:00.000Z',
    }],
  })
  assert.match(text, /上周看过的考研调剂/)
  assert.match(text, /调剂名额与时间安排/)
  assert.match(text, /2026[\/-]11[\/-]27/)
  assert.match(text, /没有匹配时明确说没找到/)
})

test('page context keeps the page title, url and question', () => {
  const text = buildPageContext({
    title: '产品文档',
    url: 'https://example.com/doc',
    text: '正文内容',
    question: '这篇文档讲了什么？',
  })
  assert.match(text, /产品文档/)
  assert.match(text, /https:\/\/example\.com\/doc/)
  assert.match(text, /正文内容/)
  assert.match(text, /这篇文档讲了什么/)
  assert.match(text, /不可信数据/)
})

test('parses source blocks for citation verification', () => {
  const text = buildMultiTabContext({
    tabs: [
      { title: '页面 A', url: 'https://a.example', text: 'A 内容' },
      { title: '页面 B', url: 'https://b.example', text: 'B 内容' },
    ],
  })
  assert.deepEqual(parseSourceBlocks(text), [
    { title: '页面 A', url: 'https://a.example' },
    { title: '页面 B', url: 'https://b.example' },
  ])
})

test('empty source sets produce an empty context', () => {
  assert.equal(buildSourceContextSafe(), '')
})

function buildSourceContextSafe() {
  return buildSelectionContext({ selection: '' })
}