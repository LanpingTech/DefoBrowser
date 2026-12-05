export const POLICY_CATEGORIES = ['read', 'navigate', 'interact', 'execute', 'download', 'upload']
export const POLICY_LEVELS = ['allow', 'ask', 'block']

export const POLICY_LABELS = {
  read: '读取页面',
  navigate: '页面导航',
  interact: '页面交互',
  execute: '执行脚本',
  download: '下载文件',
  upload: '上传文件',
}

export const DEFAULT_POLICY_LEVELS = {
  read: 'allow',
  navigate: 'allow',
  interact: 'allow',
  execute: 'ask',
  download: 'ask',
  upload: 'ask',
}

export function defaultPolicy() {
  return { version: 3, defaults: { ...DEFAULT_POLICY_LEVELS }, sites: {} }
}

export function normalizeSite(site) {
  const text = String(site ?? '').trim().toLowerCase()
  if (!text) return ''
  try {
    return new URL(text.includes('://') ? text : `http://${text}`).hostname.replace(/^www\./, '')
  } catch {
    return text.replace(/^https?:\/\//, '').split('/')[0].replace(/:\d+$/, '').replace(/^www\./, '')
  }
}

function categoryLevel(value) {
  return POLICY_LEVELS.includes(value) ? value : undefined
}

export function normalizePolicy(value) {
  const policy = defaultPolicy()
  if (!value || typeof value !== 'object') return policy
  if (value.version === 1 && value.sites && typeof value.sites === 'object') {
    for (const [site, level] of Object.entries(value.sites)) {
      const key = normalizeSite(site)
      if (!key || level !== 'allow') continue
      policy.sites[key] = { download: 'allow', upload: 'allow' }
    }
    return policy
  }
  const legacy = Number(value.version) < 3
  if (value.defaults && typeof value.defaults === 'object') {
    for (const category of POLICY_CATEGORIES) {
      const level = categoryLevel(value.defaults[category])
      if (level) policy.defaults[category] = level
    }
  }
  if (legacy && policy.defaults.execute === 'allow') policy.defaults.execute = 'ask'
  if (value.sites && typeof value.sites === 'object') {
    for (const [site, levels] of Object.entries(value.sites)) {
      const key = normalizeSite(site)
      if (!key || !levels || typeof levels !== 'object') continue
      const entry = {}
      for (const category of POLICY_CATEGORIES) {
        const level = categoryLevel(levels[category])
        if (level) entry[category] = level
      }
      if (Object.keys(entry).length > 0) policy.sites[key] = entry
    }
  }
  return policy
}

export function decidePolicy(policy, site, category) {
  const normalized = normalizePolicy(policy)
  const key = POLICY_CATEGORIES.includes(category) ? category : 'interact'
  const siteKey = normalizeSite(site)
  const override = siteKey ? normalized.sites[siteKey]?.[key] : undefined
  if (POLICY_LEVELS.includes(override)) return override
  return normalized.defaults[key] ?? DEFAULT_POLICY_LEVELS[key]
}

export function setPolicyLevel(policy, site, category, level) {
  const normalized = normalizePolicy(policy)
  if (!POLICY_CATEGORIES.includes(category)) return normalized
  const nextLevel = categoryLevel(level)
  if (!nextLevel) return normalized
  const siteKey = normalizeSite(site)
  if (!siteKey) {
    normalized.defaults[category] = nextLevel
    return normalized
  }
  normalized.sites[siteKey] = { ...(normalized.sites[siteKey] ?? {}), [category]: nextLevel }
  return normalized
}

export function removeSitePolicy(policy, site) {
  const normalized = normalizePolicy(policy)
  const siteKey = normalizeSite(site)
  if (siteKey) delete normalized.sites[siteKey]
  return normalized
}

export function clearSitePolicies(policy) {
  const normalized = normalizePolicy(policy)
  normalized.sites = {}
  return normalized
}

export function resetPolicy() {
  return defaultPolicy()
}

export function serializePolicy(policy) {
  return `${JSON.stringify(normalizePolicy(policy), null, 2)}\n`
}