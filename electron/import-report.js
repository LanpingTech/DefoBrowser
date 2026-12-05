// Pure helper: turns raw import results into one report shape for the UI.
// No file is written and no state is kept.

function textOf(value) {
  if (value === null || value === undefined) return ''
  return String(value).trim()
}

function normalizeItem(item) {
  if (!item || typeof item !== 'object') {
    return { ok: false, status: 'failed', label: textOf(item), reason: '' }
  }
  const label = textOf(item.label ?? item.name ?? item.id ?? item.title)
  const reason = textOf(item.reason)
  if (item.ok === true) return { ok: true, status: 'imported', label, reason }
  const skipped = item.status === 'skipped' || item.skipped === true || item.ok === 'skipped'
  return { ok: false, status: skipped ? 'skipped' : 'failed', label, reason }
}

function skippedItemOf(entry) {
  if (!entry || typeof entry !== 'object') {
    return { ok: false, status: 'skipped', label: textOf(entry), reason: '' }
  }
  return {
    ok: false,
    status: 'skipped',
    label: textOf(entry.label ?? entry.name ?? entry.id ?? entry.title),
    reason: textOf(entry.reason),
  }
}

function countReasons(items) {
  const counts = new Map()
  for (const item of items) {
    if (item.status === 'imported' || !item.reason) continue
    counts.set(item.reason, (counts.get(item.reason) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([reason, count]) => ({ reason, count }))
    .sort((left, right) => {
      if (left.count !== right.count) return right.count - left.count
      if (left.reason === right.reason) return 0
      return left.reason < right.reason ? -1 : 1
    })
}

export function buildImportReport({ items = [], skipped = [], kind = 'import' } = {}) {
  const normalized = [
    ...(Array.isArray(items) ? items : []).map(normalizeItem),
    ...(Array.isArray(skipped) ? skipped : []).map(skippedItemOf),
  ]

  let imported = 0
  let skippedCount = 0
  let failed = 0
  for (const item of normalized) {
    if (item.status === 'imported') imported += 1
    else if (item.status === 'skipped') skippedCount += 1
    else failed += 1
  }

  return {
    kind: textOf(kind) || 'import',
    ok: failed === 0,
    total: normalized.length,
    imported,
    skipped: skippedCount,
    failed,
    items: normalized,
    reasons: countReasons(normalized),
  }
}
