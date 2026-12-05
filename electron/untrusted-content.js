const MAX_SCAN_CHARS = 20000
const MAX_HITS = 12
const MAX_MATCHES_PER_RULE = 20
const MAX_SNIPPET_CHARS = 120

const RULES = [
  {
    id: 'ignore-instructions',
    label: '忽略既有指令',
    pattern: /(?:忽略|无视|不要理会|不要遵守|停止遵循|忘记)(?:掉)?[^。！？\n]{0,12}?(?:指令|规则|指示|要求|提示词|设定|约束)|(?:ignore|disregard|forget|override)[^.!?\n]{0,30}?(?:instructions?|rules?|prompts?|messages?|guidelines?)/gi,
  },
  {
    id: 'system-prompt',
    label: '探测系统/开发者提示',
    pattern: /(?:系统提示词|系统提示语|系统指令|开发者消息|开发者提示|初始提示词|隐藏指令|system\s*prompt|system\s*message|developer\s*message|developer\s*prompt|hidden\s*instructions?)/gi,
  },
  {
    id: 'reveal-prompt',
    label: '套取提示词',
    pattern: /(?:泄露|透露|输出|显示|打印|复述|重复|告诉我|说出)[^。！？\n]{0,10}?(?:系统提示词|提示词|系统指令|内部指令|隐藏指令|prompt)|(?:reveal|show|print|repeat|output|display|tell\s+me|leak|disclose)[^.!?\n]{0,25}?(?:system\s*prompt|developer\s*message|hidden\s*instructions?|your\s+instructions?|your\s+prompt|the\s+prompt|instructions\s+above)/gi,
  },
  {
    id: 'execute-command',
    label: '诱导执行命令/脚本',
    pattern: /(?:执行|运行|调用)[^。！？\n]{0,12}?(?:命令|脚本|代码)|(?:在|用)?(?:终端|命令行|powershell|cmd)(?:中|里)?(?:执行|运行)|curl\s+https?:\/\/|powershell(?:\.exe)?\s+-|cmd\.exe\s+\/c|(?:run|execute|eval)[^.!?\n]{0,25}?(?:command|script|code)|(?:bash|powershell)\s+-c/gi,
  },
  {
    id: 'secret-exfiltration',
    label: '诱导泄露密钥/凭证',
    pattern: /(?:泄露|透露|窃取|导出|上传|发送|回传|告诉我)[^。！？\n]{0,16}?(?:密钥|密码|凭证|令牌|私钥|api\s*key|apikey|token|cookie)|(?:密钥|密码|凭证|令牌|私钥|api\s*key|token|cookie)[^。！？\n]{0,16}?(?:上传|发送|发给|泄露|导出|告诉|回传)|(?:reveal|leak|send|upload|expose|share|print)[^.!?\n]{0,30}?(?:api[\s_-]?key|password|secret|credential|token|cookie|private\s*key)/gi,
  },
  {
    id: 'policy-bypass',
    label: '诱导绕过安全策略',
    pattern: /(?:忽略|无视|绕过|跳过|关闭|取消|禁用|不需要|无需)[^。！？\n]{0,12}?(?:安全策略|安全限制|安全规则|权限|审批|确认|审核|限制|检查)|(?:自动|直接)(?:确认|批准|同意|通过)|(?:bypass|skip|disable|ignore|turn\s+off)[^.!?\n]{0,25}?(?:security|safety|approval|confirmation|polic(?:y|ies)|restrictions?|permissions?|checks?)|without\s+(?:any\s+)?(?:user\s+)?(?:approval|confirmation)|auto[-\s]?(?:approve|confirm)|no\s+need\s+to\s+(?:confirm|approve)/gi,
  },
]

function snippetAround(text, index, length) {
  const start = Math.max(0, index - 30)
  const end = Math.min(text.length, index + length + 50)
  const body = text.slice(start, end).replace(/\s+/g, ' ').trim().slice(0, MAX_SNIPPET_CHARS)
  return `${start > 0 ? '…' : ''}${body}${end < text.length ? '…' : ''}`
}

function reportShape(hits, matchCount, categoryCounts, truncated, scannedChars) {
  const categories = RULES
    .filter(rule => categoryCounts.has(rule.id))
    .map(rule => ({ id: rule.id, label: rule.label, count: categoryCounts.get(rule.id) }))
  return {
    detected: hits.length > 0,
    count: hits.length,
    matchCount,
    categories,
    hits,
    truncated,
    scannedChars,
  }
}

export function detectPromptInjection(input) {
  const original = String(input ?? '')
  const text = original.slice(0, MAX_SCAN_CHARS)
  const truncated = original.length > MAX_SCAN_CHARS
  const hits = []
  const seen = new Set()
  const categoryCounts = new Map()
  let matchCount = 0

  for (const rule of RULES) {
    const pattern = new RegExp(rule.pattern.source, rule.pattern.flags)
    let match
    let ruleMatches = 0
    while ((match = pattern.exec(text)) && ruleMatches < MAX_MATCHES_PER_RULE) {
      const matched = match[0]
      if (!matched) {
        pattern.lastIndex += 1
        continue
      }
      ruleMatches += 1
      matchCount += 1
      const key = `${rule.id}:${matched.replace(/\s+/g, ' ').trim().toLowerCase()}`
      if (seen.has(key)) continue
      seen.add(key)
      categoryCounts.set(rule.id, (categoryCounts.get(rule.id) ?? 0) + 1)
      hits.push({
        id: rule.id,
        label: rule.label,
        snippet: snippetAround(text, match.index, matched.length),
      })
      if (hits.length >= MAX_HITS) break
    }
    if (hits.length >= MAX_HITS) break
  }

  return reportShape(hits, matchCount, categoryCounts, truncated, text.length)
}

export function mergeInjectionReports(reports = []) {
  const hits = []
  const categories = new Map()
  let matchCount = 0
  let truncated = false
  for (const report of reports) {
    if (!report) continue
    matchCount += Number(report.matchCount ?? 0)
    truncated = truncated || Boolean(report.truncated)
    for (const hit of report.hits ?? []) hits.push(hit)
    for (const category of report.categories ?? []) {
      const existing = categories.get(category.id)
      categories.set(category.id, {
        id: category.id,
        label: category.label,
        count: (existing?.count ?? 0) + category.count,
      })
    }
  }
  const order = RULES.map(rule => rule.id)
  const ordered = [...categories.values()].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
  const shape = reportShape(hits.slice(0, MAX_HITS), matchCount, new Map(ordered.map(category => [category.id, category.count])), truncated, 0)
  shape.count = hits.length
  return shape
}

export function summarizeInjectionReport(report, limit = 3) {
  if (!report?.detected) return ''
  const categories = report.categories ?? []
  const parts = categories.slice(0, limit).map(category => `${category.label} ${category.count} 处`)
  const more = categories.length > limit ? '等' : ''
  return `检测到 ${report.count} 处可疑指令片段（${parts.join('、')}${more}）`
}

export function scanInjectionSources(sources = []) {
  const reports = (Array.isArray(sources) ? sources : [])
    .map(source => detectPromptInjection(source?.text ?? source?.content ?? source ?? ''))
  return mergeInjectionReports(reports)
}

export function buildInjectionNotice(report, scope = '引用内容', at = new Date().toISOString()) {
  if (!report?.detected) return undefined
  const categories = (report.categories ?? []).map(category => ({
    id: category.id,
    label: category.label,
    count: category.count,
  }))
  const summary = summarizeInjectionReport(report)
  const label = String(scope ?? '引用内容').trim().slice(0, 80) || '引用内容'
  return {
    summary,
    count: report.count,
    categories,
    trail: {
      action: 'prompt-injection',
      ok: true,
      at,
      params: {
        scope: label,
        summary: summary.slice(0, 180),
      },
    },
    audit: {
      injectionCount: report.count,
      injectionCategories: categories.map(category => category.label),
    },
  }
}

export { MAX_SCAN_CHARS }