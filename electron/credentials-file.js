import { existsSync, readFileSync } from 'node:fs'

function parseQuoted(value) {
  const text = String(value)
  if (text.startsWith("'")) {
    let result = ''
    for (let index = 1; index < text.length; index += 1) {
      if (text[index] !== "'") {
        result += text[index]
        continue
      }
      if (text[index + 1] === "'") {
        result += "'"
        index += 1
        continue
      }
      return result
    }
    return result
  }
  if (text.startsWith('"')) {
    const end = text.lastIndexOf('"')
    if (end <= 0) return text.slice(1)
    try { return JSON.parse(text.slice(0, end + 1)) } catch { return text.slice(1, end) }
  }
  return text
}

function stripPlainComment(value) {
  const index = value.search(/\s#/)
  return (index >= 0 ? value.slice(0, index) : value).trim()
}

// 只解析 DSH 本地凭据文件里的 refs 段，不碰 records，也不把文件内容写进日志。
export function parseCredentialRefs(text) {
  const lines = String(text ?? '').replace(/\r\n/g, '\n').split('\n')
  const refs = {}
  let inRefs = false
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    if (!line.trim() || line.trimStart().startsWith('#')) continue
    if (!/^\s/.test(line)) {
      inRefs = /^refs\s*:\s*(?:#.*)?$/.test(line)
      continue
    }
    if (!inRefs) continue
    const match = /^(\s+)([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.*)$/.exec(line)
    if (!match) continue
    const indent = match[1].length
    const key = match[2]
    let rest = match[3].trim()
    if (!rest || rest.startsWith('#')) continue
    if (rest.startsWith('|') || rest.startsWith('>')) {
      const folded = rest.startsWith('>')
      const collected = []
      let cursor = index + 1
      while (cursor < lines.length) {
        const next = lines[cursor]
        if (next.trim() && !/^\s/.test(next)) break
        if (next.trim() && (next.match(/^\s+/)?.[0].length ?? 0) < indent + 2) break
        collected.push(next)
        cursor += 1
      }
      index = cursor - 1
      const nonEmptyIndent = collected
        .filter(item => item.trim())
        .reduce((min, item) => Math.min(min, item.match(/^\s+/)?.[0].length ?? Infinity), Infinity)
      const body = collected.map(item => item.slice(Number.isFinite(nonEmptyIndent) ? nonEmptyIndent : 0))
      refs[key] = (folded ? body.join(' ') : body.join('\n')).trim()
      continue
    }
    refs[key] = stripPlainComment(parseQuoted(rest))
  }
  return refs
}

export function readCredentialRef({ file, ref, env = process.env } = {}) {
  const name = String(ref ?? '').trim()
  if (!name) return ''
  if (file && existsSync(file)) {
    try {
      const refs = parseCredentialRefs(readFileSync(file, 'utf8'))
      if (typeof refs[name] === 'string' && refs[name]) return refs[name]
    } catch {}
  }
  const fromEnv = env?.[name]
  return typeof fromEnv === 'string' ? fromEnv.trim() : ''
}