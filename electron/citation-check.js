function normalize(value) {
  return String(value ?? '').trim()
}

export function checkCitations(answer, sources = []) {
  const text = String(answer ?? '')
  const lower = text.toLowerCase()
  let decodedLower = lower
  try { decodedLower = decodeURI(text).toLowerCase() } catch {}
  return sources.map((source, index) => {
    const title = normalize(source?.title)
    const url = normalize(source?.url)
    const byUrl = Boolean(url && (text.includes(url) || lower.includes(url.toLowerCase()) || decodedLower.includes(url.toLowerCase())))
    const byTitle = Boolean(title && title.length >= 2 && text.includes(title))
    return {
      index,
      title,
      url,
      cited: byUrl || byTitle,
      matchedBy: byUrl ? 'url' : (byTitle ? 'title' : ''),
    }
  })
}

export function citationSummary(results = []) {
  const cited = results.filter(result => result.cited).length
  return { total: results.length, cited, missing: results.length - cited }
}

function splitSentences(text) {
  return String(text ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .split(/(?<=[。！？])\s*|\n+|(?<=\.)\s+(?=[A-Z0-9])/)
    .map(sentence => sentence.trim())
    .filter(Boolean)
}

function urlsIn(text) {
  const urls = []
  const pattern = /\[[^\]]*\]\((https?:\/\/[^)\s]+)\)|https?:\/\/[^\s)）]+/g
  let match
  while ((match = pattern.exec(text))) {
    const value = match[1] || match[0]
    if (value) urls.push(value.replace(/[，。；、]+$/, ''))
  }
  return urls
}

export function auditClaims(answer, sources = []) {
  const sourceUrls = new Set(sources.map(source => normalize(source?.url)).filter(Boolean))
  const titles = sources.map(source => normalize(source?.title)).filter(title => title.length >= 2)
  const sentences = splitSentences(answer)
  const uncited = []
  const unknownLinks = []
  for (const sentence of sentences) {
    const urls = urlsIn(sentence)
    const knownUrl = urls.find(url => sourceUrls.has(normalize(url)))
    if (!knownUrl) {
      for (const url of urls) {
        if (!sourceUrls.has(normalize(url))) unknownLinks.push(url)
      }
    }
    const cited = Boolean(knownUrl) || titles.some(title => sentence.includes(title))
    if (!cited && sentence.length >= 20) uncited.push(sentence.slice(0, 180))
  }
  return {
    sentences: sentences.length,
    uncited: uncited.slice(0, 8),
    uncitedCount: uncited.length,
    unknownLinks: [...new Set(unknownLinks)].slice(0, 8),
  }
}

export function buildAutoCitationReport(answer, sources = []) {
  const text = String(answer ?? '').trim()
  if (!text || !Array.isArray(sources) || sources.length === 0) return undefined
  const summary = citationSummary(checkCitations(text, sources))
  const audit = auditClaims(text, sources)
  const level = audit.unknownLinks.length > 0
    ? 'warning'
    : (audit.uncitedCount > 0 || summary.missing > 0 ? 'notice' : 'ok')
  const parts = [`引用来源 ${summary.cited}/${summary.total} 已标注`]
  if (audit.uncitedCount > 0) parts.push(`${audit.uncitedCount} 句未标注`)
  if (audit.unknownLinks.length > 0) parts.push(`${audit.unknownLinks.length} 个链接不在来源中`)
  return {
    level,
    headline: parts.join(' · '),
    summary,
    audit,
    detail: audit.uncited.length > 0 ? audit.uncited.slice(0, 3).join(' / ') : '',
  }
}
