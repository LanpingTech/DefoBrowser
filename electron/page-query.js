function clean(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim()
}

function stripQuotes(value) {
  return clean(value).replace(/^[“"'`]+|[”"'`]+$/g, '').trim()
}

function normalizePage(page = {}) {
  return {
    title: clean(page.title),
    url: clean(page.url),
    text: clean(page.text),
  }
}

function evidenceAround(text, needle) {
  if (!needle) return ''
  const index = text.toLowerCase().indexOf(needle.toLowerCase())
  if (index < 0) return ''
  const start = Math.max(0, index - 50)
  return text.slice(start, Math.min(text.length, index + needle.length + 70))
}

function pageExcerpt(text) {
  return text.slice(0, 3000)
}

export function answerPageQuestion(question, page = {}) {
  const q = clean(question)
  const { title, url, text } = normalizePage(page)
  if (!q) return { needsModel: true, reason: 'empty question', title, url, excerpt: pageExcerpt(text) }

  const titleMatch = q.match(/(?:标题|title)\s*(?:是|为|是什么|是什么？|[:：]|is|contains?)\s*(.+)$/i)
  if (titleMatch) {
    const needle = stripQuotes(titleMatch[1])
    if (needle && !/^(什么|啥|多少|what)/i.test(needle)) {
      const passed = title.toLowerCase().includes(needle.toLowerCase())
      return { answer: passed ? '是' : '否', passed, evidence: title, kind: 'title', needle }
    }
  }
  if (/(标题|title)/i.test(q)) return { answer: title, evidence: title, kind: 'title' }

  const urlMatch = q.match(/(?:网址|链接|url|address)\s*(?:是|为|是什么|[:：]|is|contains?)\s*(.+)$/i)
  if (urlMatch) {
    const needle = stripQuotes(urlMatch[1])
    if (needle && !/^(什么|啥|多少|what)/i.test(needle)) {
      const passed = url.toLowerCase().includes(needle.toLowerCase())
      return { answer: passed ? '是' : '否', passed, evidence: url, kind: 'url', needle }
    }
  }
  if (/(网址|链接|url|address)/i.test(q)) return { answer: url, evidence: url, kind: 'url' }

  const countMatch = q.match(/(?:多少|几个|数量|count|how many)\s*(?:个|条|项|次)?\s*(?:的|of)?\s*(.*)$/i)
  if (countMatch) {
    const needle = stripQuotes(countMatch[1])
    if (needle) {
      const count = text.toLowerCase().split(needle.toLowerCase()).length - 1
      return { answer: count, passed: count > 0, evidence: evidenceAround(text, needle), kind: 'count', needle, count }
    }
  }

  const verbMatch = q.match(/(?:包含|含有|包括|出现|存在|includes?|contains?|has|have)\s*[：:]?\s*(.+)$/i)
  const yesNoMatch = q.match(/(?:是否|有没有|有无)\s*[：:]?\s*(.+)$/i)
  const needle = stripQuotes(verbMatch?.[1] ?? yesNoMatch?.[1] ?? '')
  if (needle) {
    const passed = text.toLowerCase().includes(needle.toLowerCase())
    return {
      answer: passed ? '是' : '否',
      passed,
      evidence: evidenceAround(text, needle),
      kind: 'contains',
      needle,
    }
  }

  return { needsModel: true, title, url, excerpt: pageExcerpt(text) }
}

export function evaluateStatement(statement, page = {}) {
  const s = clean(statement)
  const { title, url, text } = normalizePage(page)
  if (!s) return { ok: false, needsModel: true, reason: 'empty statement', title, url, excerpt: pageExcerpt(text) }

  const titleMatch = s.match(/(?:标题|title)\s*(?:是|为|包含|含有|is|contains?)\s*(.+)$/i)
  if (titleMatch) {
    const needle = stripQuotes(titleMatch[1])
    if (!needle) return { ok: false, needsModel: true, title, url, excerpt: pageExcerpt(text) }
    const passed = title.toLowerCase().includes(needle.toLowerCase())
    return { ok: true, passed, evidence: title, kind: 'title', needle }
  }

  const urlMatch = s.match(/(?:网址|链接|url|address)\s*(?:是|为|包含|含有|is|contains?)\s*(.+)$/i)
  if (urlMatch) {
    const needle = stripQuotes(urlMatch[1])
    if (!needle) return { ok: false, needsModel: true, title, url, excerpt: pageExcerpt(text) }
    const passed = url.toLowerCase().includes(needle.toLowerCase())
    return { ok: true, passed, evidence: url, kind: 'url', needle }
  }

  const verbMatch = s.match(/(?:包含|含有|包括|出现|存在|includes?|contains?|has|have)\s*[：:]?\s*(.+)$/i)
  const yesNoMatch = s.match(/(?:是否|有没有|有无)\s*[：:]?\s*(.+)$/i)
  const needle = stripQuotes(verbMatch?.[1] ?? yesNoMatch?.[1] ?? '')
  if (needle) {
    const passed = text.toLowerCase().includes(needle.toLowerCase())
    return {
      ok: true,
      passed,
      evidence: evidenceAround(text, needle),
      kind: 'contains',
      needle,
    }
  }

  return { ok: false, needsModel: true, title, url, excerpt: pageExcerpt(text) }
}