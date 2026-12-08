export const AUDIT_RESULT_LABELS = {
  allowed: '允许',
  asked: '询问',
  blocked: '阻止',
  failed: '失败',
}

export const AUDIT_CATEGORY_LABELS = {
  read: '读取',
  navigate: '导航',
  interact: '交互',
  execute: '脚本',
  download: '下载',
  upload: '上传',
}

export function auditCategories(entry) {
  return String(entry?.category ?? '')
    .split(',')
    .map(value => value.trim())
    .filter(Boolean)
}

export function auditResult(entry) {
  const policy = String(entry?.policy ?? '')
  if (policy === 'block' || policy === 'ask-denied') return 'blocked'
  if (entry?.ok === false) return 'failed'
  if (policy === 'ask') return 'asked'
  return 'allowed'
}

export function auditMatches(entry, { site = '', category = '', result = '' } = {}) {
  const wantedSite = String(site ?? '').trim()
  if (wantedSite && String(entry?.site ?? '').trim() !== wantedSite) return false
  if (category) {
    if (!auditCategories(entry).includes(String(category))) return false
  }
  if (result && auditResult(entry) !== String(result)) return false
  return true
}

export function filterAuditEntries(entries, filters = {}) {
  return (Array.isArray(entries) ? entries : []).filter(entry => auditMatches(entry, filters))
}

export function auditCsvRows(entries) {
  return (Array.isArray(entries) ? entries : []).map(entry => ({
    at: entry?.at ?? '',
    site: entry?.site ?? '',
    category: auditCategories(entry).map(value => AUDIT_CATEGORY_LABELS[value] ?? value).join('/'),
    result: AUDIT_RESULT_LABELS[auditResult(entry)] ?? auditResult(entry),
    policy: entry?.policy ?? '',
    tool: entry?.tool ?? '',
    space: entry?.space ?? '',
    ok: entry?.ok === true ? '是' : '否',
    requestId: entry?.requestId ?? '',
    injectionCount: Number(entry?.injectionCount) > 0 ? Number(entry.injectionCount) : '',
    pinpoint: entry?.pinpoint ? (entry.pinpoint.source === 'model' ? '模型' : '人工') : '',
    retry: Number(entry?.retry?.attempts) > 1 ? Number(entry.retry.attempts) : '',
    imported: entry?.imported ? '是' : '',
  }))
}