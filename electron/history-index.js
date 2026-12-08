import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { randomUUID } from 'node:crypto'

const MAX_ENTRIES = 1500
const MAX_TEXT = 1200
const CJK_RUN = /[\u3400-\u9fff]+/g
const LATIN_WORD = /[a-z0-9]+/g
const SENSITIVE_URL = /(?:^|[/?&=._-])(?:login|signin|sign-in|logout|checkout|payment|pay|bank|account|password|oauth|authorize|challenge|nonce|token|access_token|refresh_token|session|sessionid|sid|code|machine_token|api_key|apikey|chat|conversation|messages|mail|inbox)(?:$|[/?&=._-])/i

// 查询里的口语填充词：只在查询侧剔除，不影响正文索引。
const CJK_STOP_PHRASES = ['看过', '看看', '找到', '那个', '这个', '一下', '帮我', '请问', '给我', '之前', '有关']
// “信息/内容”等泛化后缀在查询尾部剔除，避免“调剂信息”被“信息”噪声带偏。
const CJK_GENERIC_SUFFIXES = ['信息', '内容', '资料', '详情', '相关']
const CJK_BOUNDARY = /^[的吗呢吧啊哦呀是我你他她它]+|[的了吗呢吧啊哦呀是我你他她它]+$/g
const CJK_FUNCTION_CHARS = new Set([...'的了吗呢吧啊哦呀是我你他她它在和与及或把被就都也还很请帮看找搜查'])
const LATIN_STOP_WORDS = new Set([
  'the', 'and', 'for', 'from', 'with', 'that', 'this', 'you', 'are', 'was', 'were',
  'has', 'have', 'had', 'not', 'but', 'can', 'will', 'what', 'when', 'where', 'which',
  'how', 'did', 'does', 'do', 'about', 'into', 'over', 'under', 'page', 'pages',
])

// 小型通用近义/别名词表：只覆盖高频意图，不做大词库。
const ALIAS_GROUPS = [
  ['工作', '职位', '岗位', '招聘', '求职', 'job', 'jobs', 'career'],
  ['调剂', '补录', '征集志愿'],
  ['考研', '研究生', '硕士', '读研', 'postgraduate'],
  ['价格', '比价', '报价', '售价', 'price'],
  ['面试', '面经', 'interview'],
  ['简历', 'resume', 'cv'],
  ['教程', '指南', 'tutorial', 'guide'],
  ['新闻', '资讯', 'news'],
  ['论文', '文献', 'paper', 'papers'],
  ['视频', '短片', 'video'],
]
const ALIAS_MAP = new Map()
for (const group of ALIAS_GROUPS) {
  for (const member of group) {
    if (!ALIAS_MAP.has(member)) ALIAS_MAP.set(member, group)
  }
}

const FIELD_WEIGHTS = [
  ['title', 3],
  ['url', 1.2],
  ['body', 1],
]
const ALIAS_WEIGHT = 0.6

function normalizeChineseRun(value) {
  let run = String(value)
  for (const phrase of CJK_STOP_PHRASES) run = run.split(phrase).join('')
  run = run.replace(CJK_BOUNDARY, '')
  let previous
  do {
    previous = run
    for (const suffix of CJK_GENERIC_SUFFIXES) {
      if (run.length > suffix.length && run.endsWith(suffix)) run = run.slice(0, -suffix.length)
    }
  } while (run !== previous)
  return run
}

// 英文按词，中文按“连续片段 + 二元组”。返回带权重的查询词。
function tokenizeQuery(value) {
  const text = String(value ?? '').toLowerCase()
  const tokens = []
  for (const word of text.match(LATIN_WORD) ?? []) {
    if (word.length < 2 || LATIN_STOP_WORDS.has(word)) continue
    tokens.push({ term: word, weight: 1.2 })
  }
  for (const raw of text.match(CJK_RUN) ?? []) {
    const run = normalizeChineseRun(raw)
    if (!run) continue
    if (run.length === 1) {
      if (!CJK_FUNCTION_CHARS.has(run)) tokens.push({ term: run, weight: 1 })
      continue
    }
    if (run.length <= 12) tokens.push({ term: run, weight: 2.4 })
    for (let index = 0; index < run.length - 1; index += 1) {
      const pair = run.slice(index, index + 2)
      if (CJK_FUNCTION_CHARS.has(pair[0]) || CJK_FUNCTION_CHARS.has(pair[1])) continue
      tokens.push({ term: pair, weight: 1 })
    }
  }
  return tokens
}

function buildConcepts(queryText) {
  const concepts = []
  const byTerm = new Map()
  for (const token of tokenizeQuery(queryText)) {
    const existing = byTerm.get(token.term)
    if (existing) {
      existing.terms[0].weight = Math.max(existing.terms[0].weight, token.weight)
      continue
    }
    const concept = { terms: [{ term: token.term, weight: token.weight }] }
    concepts.push(concept)
    byTerm.set(token.term, concept)
  }
  for (const concept of concepts) {
    const base = concept.terms[0]
    const group = ALIAS_MAP.get(base.term)
    if (!group) continue
    for (const member of group) {
      if (byTerm.has(member)) continue
      concept.terms.push({ term: member, weight: base.weight * ALIAS_WEIGHT })
      byTerm.set(member, concept)
    }
  }
  return concepts
}

function startOfDay(date) {
  const value = new Date(date)
  value.setHours(0, 0, 0, 0)
  return value
}

function parseTimeRange(query, now = new Date()) {
  let text = String(query ?? '')
  let from
  let to
  const replace = (pattern) => { text = text.replace(pattern, ' ') }
  if (/上周/.test(text)) {
    const thisMonday = startOfDay(now)
    const day = thisMonday.getDay() || 7
    thisMonday.setDate(thisMonday.getDate() - (day - 1))
    const previousMonday = new Date(thisMonday)
    previousMonday.setDate(previousMonday.getDate() - 7)
    from = previousMonday
    to = thisMonday
    replace(/上周/g)
  } else if (/本周|这周/.test(text)) {
    const monday = startOfDay(now)
    const day = monday.getDay() || 7
    monday.setDate(monday.getDate() - (day - 1))
    from = monday
    to = now
    replace(/本周|这周/g)
  } else if (/前天/.test(text)) {
    from = startOfDay(new Date(now.getTime() - 2 * 86400000))
    to = startOfDay(new Date(now.getTime() - 86400000))
    replace(/前天/g)
  } else if (/昨天/.test(text)) {
    from = startOfDay(new Date(now.getTime() - 86400000))
    to = startOfDay(now)
    replace(/昨天/g)
  } else if (/今天/.test(text)) {
    from = startOfDay(now)
    to = now
    replace(/今天/g)
  } else if (/最近|近一周|近7天/.test(text)) {
    from = new Date(now.getTime() - 7 * 86400000)
    to = now
    replace(/最近|近一周|近7天/g)
  } else if (/上个月|上月/.test(text)) {
    from = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    to = new Date(now.getFullYear(), now.getMonth(), 1)
    replace(/上个月|上月/g)
  }
  return { text: text.trim(), from, to }
}

function normalizeUrl(value) {
  try {
    const url = new URL(String(value ?? ''))
    if (!/^https?:$/i.test(url.protocol)) return ''
    url.hash = ''
    return url.toString()
  } catch {
    return ''
  }
}

function cleanText(value, max = MAX_TEXT) {
  return String(value ?? '')
    .replace(/\u0000/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max)
}

function countOf(haystack, needle) {
  if (!needle) return 0
  let count = 0
  let index = 0
  while ((index = haystack.indexOf(needle, index)) !== -1) {
    count += 1
    index += needle.length
  }
  return count
}

// 多概念评分：概念 = 一个查询词及其近义词组；命中概念数优先（偏 AND），
// 允许部分命中（OR），再按字段权重（标题 > URL > 正文）和词频累计分值。
function scoreEntry(fields, concepts) {
  let score = 0
  let covered = 0
  for (const concept of concepts) {
    let hits = 0
    let conceptScore = 0
    for (const term of concept.terms) {
      for (const [field, weight] of FIELD_WEIGHTS) {
        const count = countOf(fields[field], term.term)
        if (count === 0) continue
        hits += count
        conceptScore += count * weight * term.weight
      }
    }
    if (hits > 0) {
      covered += 1
      score += conceptScore
    }
  }
  return { score, covered }
}

function pickBodyMatch(body, concepts) {
  const lower = String(body ?? '').toLowerCase()
  let best
  for (const concept of concepts) {
    for (const term of concept.terms) {
      if (term.term.length < 2 || lower.indexOf(term.term) < 0) continue
      if (!best
        || term.weight > best.weight
        || (term.weight === best.weight && term.term.length > best.term.length)) {
        best = { term: term.term, weight: term.weight }
      }
    }
  }
  return best
}

// 按命中位置截取正文，而不是固定取开头。
function snippetOf(text, match) {
  const source = String(text ?? '').replace(/\s+/g, ' ').trim()
  if (!source) return ''
  const fallback = `${source.slice(0, 160)}${source.length > 160 ? '…' : ''}`
  if (!match) return fallback
  const index = source.toLowerCase().indexOf(match.term)
  if (index < 0) return fallback
  const start = Math.max(0, index - 56)
  const end = Math.min(source.length, index + match.term.length + 96)
  return `${start > 0 ? '…' : ''}${source.slice(start, end).trim()}${end < source.length ? '…' : ''}`
}

function highlightsOf(snippet, concepts) {
  const lower = String(snippet ?? '').toLowerCase()
  const found = []
  for (const concept of concepts) {
    for (const term of concept.terms) {
      if (term.term.length < 2 || found.includes(term.term)) continue
      if (lower.includes(term.term)) found.push(term.term)
    }
  }
  return found.sort((a, b) => b.length - a.length).slice(0, 8)
}

export class HistoryIndex {
  constructor(file) {
    this.file = String(file ?? '')
    this.entries = []
    this.timer = undefined
    this.load()
  }

  load() {
    if (!this.file || !existsSync(this.file)) return
    try {
      const value = JSON.parse(readFileSync(this.file, 'utf8'))
      if (!Array.isArray(value)) return
      this.entries = value
        .filter(entry => entry && typeof entry.url === 'string' && /^https?:\/\//i.test(entry.url) && !SENSITIVE_URL.test(entry.url))
        .map(entry => ({
          id: String(entry.id || randomUUID()),
          url: String(entry.url),
          title: cleanText(entry.title, 200),
          text: cleanText(entry.text, MAX_TEXT),
          visitedAt: Number(entry.visitedAt) || 0,
        }))
        .slice(0, MAX_ENTRIES)
    } catch {
      this.entries = []
    }
  }

  record({ url, title, text, visitedAt } = {}) {
    const normalizedUrl = normalizeUrl(url)
    if (!normalizedUrl || SENSITIVE_URL.test(normalizedUrl)) return undefined
    const at = Number.isFinite(Number(visitedAt)) ? Number(visitedAt) : Date.now()
    const entry = {
      id: randomUUID(),
      url: normalizedUrl,
      title: cleanText(title, 200),
      text: cleanText(text, MAX_TEXT),
      visitedAt: at,
    }
    this.entries = [entry, ...this.entries.filter(item => item.url !== normalizedUrl)].slice(0, MAX_ENTRIES)
    this.scheduleSave()
    return entry
  }

  scheduleSave() {
    if (!this.file || this.timer) return
    this.timer = setTimeout(() => {
      this.timer = undefined
      this.flush()
    }, 400)
    this.timer.unref?.()
  }

  flush() {
    if (!this.file) return
    try {
      mkdirSync(dirname(this.file), { recursive: true })
      const payload = `${JSON.stringify(this.entries, null, 2)}\n`
      const temp = `${this.file}.tmp`
      writeFileSync(temp, payload, 'utf8')
      try {
        renameSync(temp, this.file)
      } catch {
        writeFileSync(this.file, payload, 'utf8')
      }
    } catch {}
  }

  close() {
    if (this.timer) clearTimeout(this.timer)
    this.timer = undefined
    this.flush()
  }

  // 关闭深度索引时只清正文，不丢历史条目与标题。
  scrubText() {
    let changed = 0
    for (const entry of this.entries) {
      if (!entry.text) continue
      entry.text = ''
      changed += 1
    }
    if (changed > 0) this.flush()
    return changed
  }

  search(query, { limit = 20, now = new Date() } = {}) {
    const { text, from, to } = parseTimeRange(query, now)
    const concepts = buildConcepts(text)
    const fromMs = from ? from.getTime() : 0
    const toMs = to ? to.getTime() : Number.MAX_SAFE_INTEGER
    const scored = []
    for (const entry of this.entries) {
      if (entry.visitedAt < fromMs || entry.visitedAt >= toMs) continue
      if (concepts.length === 0 && !from) continue
      const fields = {
        title: String(entry.title ?? '').toLowerCase(),
        url: String(entry.url ?? '').toLowerCase(),
        body: String(entry.text ?? '').toLowerCase(),
      }
      const { score, covered } = scoreEntry(fields, concepts)
      if (concepts.length > 0 && covered === 0) continue
      scored.push({ entry, score, covered })
    }
    scored.sort((a, b) => b.covered - a.covered
      || b.score - a.score
      || b.entry.visitedAt - a.entry.visitedAt
      || (a.entry.id < b.entry.id ? -1 : a.entry.id > b.entry.id ? 1 : 0))
    return scored.slice(0, limit).map(({ entry, score }) => {
      const match = pickBodyMatch(entry.text, concepts)
      const snippet = snippetOf(entry.text, match)
      return {
        id: entry.id,
        url: entry.url,
        title: entry.title || entry.url,
        visitedAt: new Date(entry.visitedAt).toISOString(),
        snippet,
        highlights: highlightsOf(snippet, concepts),
        score: Math.round(score * 100) / 100,
      }
    })
  }

  get(id) {
    return this.entries.find(entry => entry.id === id)
  }
}