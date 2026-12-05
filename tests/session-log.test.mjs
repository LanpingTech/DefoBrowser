import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zstdCompressSync } from 'node:zlib'
import { buildSessionReferenceText, decompressSession, extractLastAssistantText, findSessionFile, parseSessionEvents, readSessionEvents } from '../electron/session-log.js'

test('decompresses concatenated zstd frames', () => {
  const first = zstdCompressSync(Buffer.from('{"type":"one"}\n'))
  const second = zstdCompressSync(Buffer.from('{"type":"two"}\n'))
  const text = decompressSession(Buffer.concat([first, second]))
  assert.equal(text, '{"type":"one"}\n{"type":"two"}\n')
  assert.deepEqual(parseSessionEvents(text).map(event => event.type), ['one', 'two'])
})

test('extracts the last assistant text and skips tool-only messages', () => {
  const events = [
    { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '旧答案' }] } } },
    { type: 'assistant/message', data: { message: { content: [{ type: 'tool-call', name: 'browser_open' }] } } },
    { type: 'assistant/message', data: { message: { content: [
      { type: 'text', text: '最新答案：参考 https://example.com/a' },
      { type: 'tool-call', name: 'browser_open' },
    ] } } },
  ]
  assert.equal(extractLastAssistantText(events), '最新答案：参考 https://example.com/a')
})

test('builds a history-session reference with title and truncated answer', () => {
  const text = buildSessionReferenceText({ title: '  排查  登录问题 ', answer: '先检查 Cookie。', maxChars: 4000 })
  assert.equal(text, '@历史会话：排查 登录问题\n\n先检查 Cookie。\n')
  assert.equal(buildSessionReferenceText({ title: '空会话', answer: '   ' }), '')
  const long = buildSessionReferenceText({ title: '历史', answer: '答'.repeat(5000) })
  assert.equal([...long].filter(char => char === '答').length, 4000)
})

test('finds and reads a session file under a workspace root', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-session-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const workspace = join(dir, '--workspace--')
  const sessionDir = join(workspace, 'session-test-1')
  mkdirSync(sessionDir, { recursive: true })
  const file = join(sessionDir, 'session.v4.jsonl.zstd')
  const payload = [
    { type: 'session', id: 'session-test-1' },
    { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '找到的答案' }] } } },
  ].map(value => `${JSON.stringify(value)}\n`).join('')
  writeFileSync(file, zstdCompressSync(Buffer.from(payload)))
  assert.equal(findSessionFile(dir, 'session-test-1'), file)
  assert.equal(extractLastAssistantText(readSessionEvents(file)), '找到的答案')
})