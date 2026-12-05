import { TAB_GROUP_COLORS } from './tab-groups.js'

export const TAB_ORGANIZER_MAX_GROUPS = 8
export const TAB_ORGANIZER_MIN_TABS = 2

// 已知站点的展示名：分组名取品牌名，未收录的域名原样保留。
const SITE_NAMES = Object.freeze({
  'github.com': 'GitHub',
  'gitee.com': 'Gitee',
  'gitlab.com': 'GitLab',
  'stackoverflow.com': 'Stack Overflow',
  'developer.mozilla.org': 'MDN',
  'npmjs.com': 'npm',
  'google.com': 'Google',
  'youtube.com': 'YouTube',
  'bilibili.com': '哔哩哔哩',
  'zhihu.com': '知乎',
  'weibo.com': '微博',
  'xiaohongshu.com': '小红书',
  'taobao.com': '淘宝',
  'tmall.com': '天猫',
  'jd.com': '京东',
  'amazon.com': '亚马逊',
  'notion.so': 'Notion',
  'notion.site': 'Notion',
  'feishu.cn': '飞书',
  'outlook.com': 'Outlook',
  '163.com': '网易',
  'qq.com': '腾讯',
  'baidu.com': '百度',
  'csdn.net': 'CSDN',
  'juejin.cn': '掘金',
  'medium.com': 'Medium',
  'wikipedia.org': '维基百科',
  'x.com': 'X',
  'twitter.com': 'X',
  'linkedin.com': 'LinkedIn',
  'reddit.com': 'Reddit',
  'figma.com': 'Figma',
  'openai.com': 'OpenAI',
  'chatgpt.com': 'ChatGPT',
  'microsoft.com': 'Microsoft',
  'apple.com': 'Apple',
  'aliyun.com': '阿里云',
})

// 标题关键词聚类：按顺序匹配，得分相同取靠前的一组。
const KEYWORD_GROUPS = Object.freeze([
  Object.freeze({
    name: '文档',
    keywords: Object.freeze(['文档', '文档中心', '手册', '帮助中心', '指南', 'docs', 'documentation', 'doc', 'wiki', 'manual', 'guide']),
  }),
  Object.freeze({
    name: '购物',
    keywords: Object.freeze(['购物', '购物车', '商品', '订单', '商城', '比价', '价格', '优惠', '下单', 'cart', 'shop', 'shopping', 'order', 'checkout', 'price', 'deal', 'ebay']),
  }),
  Object.freeze({
    name: '邮箱',
    keywords: Object.freeze(['邮箱', '邮件', '收件箱', '未读', 'mail', 'email', 'inbox', 'gmail', 'imap', 'smtp']),
  }),
  Object.freeze({
    name: '招聘',
    keywords: Object.freeze(['招聘', '职位', '岗位', '求职', '简历', '面试', '内推', 'job', 'jobs', 'career', 'hiring', 'recruit', 'resume', 'interview']),
  }),
  Object.freeze({
    name: '视频课程',
    keywords: Object.freeze(['视频', '课程', '教程', '网课', '直播', '播放', '影视', 'course', 'courses', 'video', 'lecture', 'tutorial', 'lesson', 'webinar']),
  }),
  Object.freeze({
    name: '开发',
    keywords: Object.freeze(['开发', '开发者', '接口', '调试', '代码', '仓库', '部署', '编译', 'api', 'sdk', 'npm', 'dev', 'developer', 'debug', 'repository', 'repo', 'pull request', 'commit', 'build', 'deploy', 'cli']),
  }),
  Object.freeze({
    name: '新闻资讯',
    keywords: Object.freeze(['新闻', '资讯', '快讯', '头条', 'news', 'press', '日报']),
  }),
])

function cleanText(value) {
  return String(value ?? '').trim()
}

function clampInt(value, fallback, min, max) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, Math.trunc(number)))
}

function roundConfidence(value) {
  return Math.round(Math.min(1, Math.max(0, value)) * 100) / 100
}

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error ?? '未知错误')
}

// 标签按 key 去重，保留原始顺序；不修改入参。
function normalizeTabs(tabs) {
  const list = []
  const seen = new Set()
  for (const tab of Array.isArray(tabs) ? tabs : []) {
    const key = cleanText(tab?.key)
    if (!key || seen.has(key)) continue
    seen.add(key)
    list.push({
      key,
      label: cleanText(tab?.label),
      url: cleanText(tab?.url),
      groupId: cleanText(tab?.groupId),
      workspaceId: cleanText(tab?.workspaceId),
    })
  }
  return list
}

function siteOf(url) {
  try {
    const parsed = new URL(url)
    if (!/^https?:$/i.test(parsed.protocol)) return ''
    return parsed.hostname.toLowerCase().replace(/^www\./, '')
  } catch {
    return ''
  }
}

function siteName(domain) {
  if (SITE_NAMES[domain]) return SITE_NAMES[domain]
  const parts = domain.split('.')
  if (parts.length > 2) {
    const root = parts.slice(-2).join('.')
    if (SITE_NAMES[root]) return SITE_NAMES[root]
  }
  return domain
}

function keywordHits(text, keyword) {
  const haystack = text.toLowerCase()
  const word = keyword.toLowerCase()
  if (!/^[a-z0-9 .-]+$/.test(word)) return haystack.includes(word)
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`).test(haystack)
}

function classifyLabel(label) {
  const text = cleanText(label)
  if (!text) return null
  let best = null
  for (const category of KEYWORD_GROUPS) {
    let score = 0
    for (const keyword of category.keywords) {
      if (keywordHits(text, keyword)) score += 1
    }
    if (score > 0 && (!best || score > best.score)) best = { category, score }
  }
  return best ? best.category : null
}

export function organizeTabs(tabs, groups = [], options = {}) {
  const maxGroups = clampInt(options?.maxGroups, TAB_ORGANIZER_MAX_GROUPS, 1, TAB_ORGANIZER_MAX_GROUPS)
  const minTabs = clampInt(options?.minTabs, TAB_ORGANIZER_MIN_TABS, TAB_ORGANIZER_MIN_TABS, 50)
  const source = Array.isArray(tabs) ? tabs : []
  const groupList = Array.isArray(groups) ? groups : []
  const list = normalizeTabs(source)
  const suggestions = []
  const assigned = new Set()
  const ungrouped = []

  // a. 已在分组里的标签保持原组，不进入任何建议。
  const pool = list.filter(tab => !tab.groupId)

  // b. 同域名（去掉 www）≥ minTabs 个标签成一组。
  const domainBuckets = new Map()
  pool.forEach((tab, index) => {
    const domain = siteOf(tab.url)
    if (!domain) return
    const bucket = domainBuckets.get(domain)
    if (bucket) {
      bucket.keys.push(tab.key)
      return
    }
    domainBuckets.set(domain, { keys: [tab.key], first: index })
  })
  const domainCandidates = [...domainBuckets.entries()]
    .map(([domain, bucket]) => ({ domain, keys: bucket.keys, first: bucket.first }))
    .filter(item => item.keys.length >= minTabs)
    .sort((a, b) => b.keys.length - a.keys.length || a.first - b.first)
  for (const candidate of domainCandidates) {
    if (suggestions.length >= maxGroups) break
    suggestions.push({
      name: siteName(candidate.domain),
      color: TAB_GROUP_COLORS[suggestions.length % TAB_GROUP_COLORS.length],
      tabKeys: candidate.keys.slice(),
      reason: `${candidate.keys.length} 个标签来自同一站点 ${candidate.domain}`,
      confidence: roundConfidence(0.82 + candidate.keys.length * 0.03),
      kind: 'domain',
    })
    for (const key of candidate.keys) assigned.add(key)
  }

  // c. 标题关键词聚类，占用剩余未被域名组带走的标签。
  const keywordBuckets = new Map()
  pool.forEach((tab, index) => {
    if (assigned.has(tab.key)) return
    const category = classifyLabel(tab.label)
    if (!category) return
    const bucket = keywordBuckets.get(category.name)
    if (bucket) {
      bucket.keys.push(tab.key)
      return
    }
    keywordBuckets.set(category.name, { category, keys: [tab.key], first: index })
  })
  const keywordCandidates = [...keywordBuckets.values()]
    .filter(item => item.keys.length >= minTabs)
    .sort((a, b) => b.keys.length - a.keys.length || a.first - b.first)
  for (const candidate of keywordCandidates) {
    if (suggestions.length >= maxGroups) break
    suggestions.push({
      name: candidate.category.name,
      color: TAB_GROUP_COLORS[suggestions.length % TAB_GROUP_COLORS.length],
      tabKeys: candidate.keys.slice(),
      reason: `${candidate.keys.length} 个标签标题都涉及「${candidate.category.name}」相关关键词`,
      confidence: roundConfidence(0.5 + candidate.keys.length * 0.05),
      kind: 'keyword',
    })
    for (const key of candidate.keys) assigned.add(key)
  }

  // d. 剩余标签不强行分组。
  for (const tab of list) {
    if (tab.groupId || assigned.has(tab.key)) continue
    ungrouped.push(tab.key)
  }

  return {
    suggestions,
    ungrouped,
    stats: {
      total: list.length,
      skipped: source.length - list.length,
      existingGroups: groupList.length,
      alreadyGrouped: list.length - pool.length,
      suggested: assigned.size,
      ungrouped: ungrouped.length,
      groups: suggestions.length,
    },
  }
}

export function applySuggestions(suggestions, { createGroup, assignTab } = {}) {
  const created = []
  const assigned = []
  const failed = []
  const done = new Set()

  for (const suggestion of Array.isArray(suggestions) ? suggestions : []) {
    const name = cleanText(suggestion?.name)
    const keys = []
    for (const key of Array.isArray(suggestion?.tabKeys) ? suggestion.tabKeys : []) {
      const value = cleanText(key)
      if (!value || done.has(value) || keys.includes(value)) continue
      keys.push(value)
    }
    if (!name) {
      failed.push({ name, tabKey: '', error: '分组名称不能为空' })
      continue
    }
    if (keys.length === 0) {
      failed.push({ name, tabKey: '', error: '没有可分配的标签' })
      continue
    }
    if (typeof createGroup !== 'function') {
      for (const key of keys) failed.push({ name, tabKey: key, error: 'createGroup 不可用' })
      continue
    }

    let group
    try {
      group = createGroup({ name, color: suggestion?.color })
    } catch (error) {
      failed.push({ name, tabKey: '', error: errorMessage(error) })
      continue
    }
    const groupId = cleanText(group?.id)
    if (!groupId) {
      failed.push({ name, tabKey: '', error: 'createGroup 未返回分组 id' })
      continue
    }
    created.push(group)

    for (const key of keys) {
      if (typeof assignTab !== 'function') {
        failed.push({ name, tabKey: key, error: 'assignTab 不可用' })
        continue
      }
      try {
        assignTab(key, groupId)
        assigned.push({ tabKey: key, groupId })
        done.add(key)
      } catch (error) {
        failed.push({ name, tabKey: key, error: errorMessage(error) })
      }
    }
  }

  return { created, assigned, failed }
}
