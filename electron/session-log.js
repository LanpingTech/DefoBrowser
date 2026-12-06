import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { zstdDecompressSync } from 'node:zlib'

const FRAME_MAGIC = [0x28, 0xb5, 0x2f, 0xfd]

export function decompressSession(text) {
  const buffer = Buffer.isBuffer(text) ? text : Buffer.from(text ?? '')
  const frames = []
  for (let index = 0; index <= buffer.length - 4; index += 1) {
    if (FRAME_MAGIC.every((value, offset) => buffer[index + offset] === value)) frames.push(index)
  }
  if (frames.length === 0) return ''
  const parts = []
  for (let index = 0; index < frames.length; index += 1) {
    const start = frames[index]
    const end = index + 1 < frames.length ? frames[index + 1] : buffer.length
    try {
      parts.push(zstdDecompressSync(buffer.subarray(start, end)))
    } catch {}
  }
  return Buffer.concat(parts).toString('utf8')
}

export function parseSessionEvents(text) {
  const events = []
  for (const line of String(text ?? '').split('\n')) {
    if (!line.trim()) continue
    try {
      const value = JSON.parse(line)
      if (value && typeof value === 'object') events.push(value)
    } catch {}
  }
  return events
}

export function readSessionEvents(file) {
  return parseSessionEvents(decompressSession(readFileSync(file)))
}

export function findSessionFile(root, sessionId) {
  const id = String(sessionId ?? '').trim()
  if (!id) return ''
  const names = id.startsWith('session-') ? [id] : [id, `session-${id}`]
  let workspaces
  try { workspaces = readdirSync(root, { withFileTypes: true }) } catch { return '' }
  for (const workspace of workspaces) {
    if (!workspace.isDirectory()) continue
    for (const name of names) {
      const candidate = join(root, workspace.name, name, 'session.v4.jsonl.zstd')
      if (existsSync(candidate)) return candidate
    }
  }
  return ''
}

export function buildSessionReferenceText({ title, answer, maxChars = 4000 } = {}) {
  const cleanTitle = String(title ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)
  const cleanAnswer = String(answer ?? '').trim().slice(0, Math.max(1, Number(maxChars) || 4000))
  if (!cleanAnswer) return ''
  return `@历史会话：${cleanTitle || '未命名会话'}\n\n${cleanAnswer}\n`
}

export function extractLastAssistantText(events) {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event?.type !== 'assistant/message') continue
    const content = event?.data?.message?.content
    if (typeof content === 'string' && content.trim()) return content.trim()
    if (!Array.isArray(content)) continue
    const text = content
      .filter(block => block?.type === 'text' && typeof block.text === 'string')
      .map(block => block.text.trim())
      .filter(Boolean)
      .join('\n\n')
    if (text) return text
  }
  return ''
}

// 取最后一条用户提问，用来估算这次发出去的提示词大小。
// DSH 的 user/message 事件可能是 data.message.content 或 data.content；
// time/runtime/skill 上下文也是 user/message，必须跳过，否则会拿到注入内容而不是用户问题。
function messageText(content) {
  if (typeof content === 'string') return content.trim()
  if (!Array.isArray(content)) return ''
  return content
    .filter(block => block?.type === 'text' && typeof block.text === 'string')
    .map(block => block.text.trim())
    .filter(Boolean)
    .join('\n\n')
    .trim()
}

export function extractLastUserText(events) {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event?.type !== 'user/message') continue
    const data = event?.data ?? {}
    const text = messageText(data.message?.content ?? data.content)
    if (!text) continue
    const kind = String(data.source?.kind ?? '').toLowerCase()
    if (kind === 'time-context' || kind === 'runtime-context' || kind === 'skill-catalog') continue
    if (text.startsWith('<system-reminder>')) continue
    return text
  }
  return ''
}