import { test } from 'node:test'
import assert from 'node:assert/strict'
import { answerPageQuestion, evaluateStatement } from '../electron/page-query.js'

const page = {
  title: 'Example Domain',
  url: 'https://example.com/',
  text: 'This domain is reserved for examples. Learn more about example domains.',
}

test('answers title and url questions', () => {
  assert.equal(answerPageQuestion('标题是什么', page).answer, 'Example Domain')
  assert.equal(answerPageQuestion('网址是什么', page).answer, 'https://example.com/')
  assert.equal(answerPageQuestion('标题是 Example', page).passed, true)
  assert.equal(answerPageQuestion('url contains example.com', page).passed, true)
})

test('answers contains questions with evidence', () => {
  const present = answerPageQuestion('页面是否包含 Learn more', page)
  assert.equal(present.passed, true)
  assert.equal(present.needle, 'Learn more')
  assert.ok(present.evidence.includes('Learn more'))

  const absent = answerPageQuestion('有没有 Privacy Policy', page)
  assert.equal(absent.passed, false)
  assert.equal(absent.needle, 'Privacy Policy')
})

test('answers count questions', () => {
  const result = answerPageQuestion('有多少个 example', page)
  assert.equal(result.kind, 'count')
  assert.equal(result.count, 2)
})

test('returns a model fallback for open-ended questions', () => {
  const result = answerPageQuestion('这个页面讲了什么', page)
  assert.equal(result.needsModel, true)
  assert.ok(result.excerpt.includes('reserved for examples'))
})

test('evaluates rule-based statements', () => {
  assert.equal(evaluateStatement('页面包含 Learn more', page).passed, true)
  assert.equal(evaluateStatement('页面包含 Privacy Policy', page).passed, false)
  assert.equal(evaluateStatement('标题包含 Example', page).passed, true)
  assert.equal(evaluateStatement('网址包含 example.com', page).passed, true)
})

test('unknown statements return needsModel instead of a false verdict', () => {
  const result = evaluateStatement('这个页面设计得很好', page)
  assert.equal(result.ok, false)
  assert.equal(result.needsModel, true)
  assert.ok(result.excerpt.length > 0)
})