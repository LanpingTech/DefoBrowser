import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const MAX_TABS = 20

export function normalizeSavedTabs(value) {
  const tabs = []
  for (const tab of Array.isArray(value?.tabs) ? value.tabs : []) {
    const url = String(tab?.url ?? '')
    if (!/^https?:\/\//i.test(url)) continue
    const profileKey = typeof tab?.profileKey === 'string' && /^[a-z0-9_-]+$/i.test(tab.profileKey)
      ? tab.profileKey
      : undefined
    const groupId = typeof tab?.groupId === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(tab.groupId)
      ? tab.groupId
      : undefined
    tabs.push({
      workspaceId: String(tab?.workspaceId ?? 'default').slice(0, 80) || 'default',
      url,
      label: String(tab?.label ?? '').slice(0, 120),
      ...(profileKey ? { profileKey } : {}),
      ...(groupId ? { groupId } : {}),
    })
    if (tabs.length >= MAX_TABS) break
  }
  return {
    activeWorkspaceId: String(value?.activeWorkspaceId ?? 'default').slice(0, 80) || 'default',
    tabs,
  }
}

export function loadHumanTabs(file) {
  if (!file || !existsSync(file)) return { activeWorkspaceId: 'default', tabs: [] }
  try {
    return normalizeSavedTabs(JSON.parse(readFileSync(file, 'utf8')))
  } catch {
    return { activeWorkspaceId: 'default', tabs: [] }
  }
}

export function saveHumanTabs(file, payload) {
  if (!file) return
  try {
    mkdirSync(dirname(file), { recursive: true })
    const normalized = normalizeSavedTabs(payload)
    writeFileSync(file, `${JSON.stringify({ version: 1, ...normalized }, null, 2)}\n`, 'utf8')
  } catch {}
}

export function humanTabsFromRecords(records, activeWorkspaceId) {
  const tabs = []
  for (const record of records) {
    if (!record || record.kind !== 'human') continue
    const url = String(record.url ?? '')
    if (!/^https?:\/\//i.test(url)) continue
    tabs.push({
      workspaceId: String(record.workspaceId || 'default'),
      url,
      label: String(record.label ?? ''),
      ...(record.profileKey && record.profileKey !== 'default' ? { profileKey: record.profileKey } : {}),
      ...(typeof record.groupId === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(record.groupId) ? { groupId: record.groupId } : {}),
    })
    if (tabs.length >= MAX_TABS) break
  }
  return normalizeSavedTabs({ activeWorkspaceId, tabs })
}