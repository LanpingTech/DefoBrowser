export function pickHumanSeedUrl(records, { preferKey = '', workspaceId = 'default', workspaceOf = () => '' } = {}) {
  const humans = (Array.isArray(records) ? records : []).filter(record => {
    if (record?.kind !== 'human') return false
    return /^https?:\/\//i.test(String(record?.url ?? ''))
  })
  if (humans.length === 0) return ''
  const preferred = humans.find(record => record.key === preferKey)
  if (preferred) return String(preferred.url)
  const scoped = humans.filter(record => (String(workspaceOf(record.key) ?? '') || 'default') === (workspaceId || 'default'))
  const pool = scoped.length > 0 ? scoped : humans
  return String(pool[pool.length - 1].url)
}