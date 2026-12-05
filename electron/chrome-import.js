import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'

const CHROME_EPOCH_OFFSET_MS = 11644473600000
const CHROMIUM_PROFILE_PATTERN = /^(Default|Profile \d+|Guest Profile)$/i

function rootInfo(root) {
  if (typeof root === 'string') return { path: root, name: '', kind: 'chromium' }
  return {
    path: String(root?.path ?? ''),
    name: String(root?.name ?? ''),
    kind: root?.kind === 'firefox' ? 'firefox' : 'chromium',
  }
}

function profileSource(root, profile) {
  return `${root.name}${profile ? ` · ${profile}` : ''}`
}

export function defaultBrowserRoots() {
  const local = process.env.LOCALAPPDATA || ''
  const roaming = process.env.APPDATA || ''
  const roots = [
    { name: 'Chrome', path: process.env.DEFO_CHROME_USER_DATA || join(local, 'Google', 'Chrome', 'User Data'), kind: 'chromium' },
    { name: 'Edge', path: process.env.DEFO_EDGE_USER_DATA || join(local, 'Microsoft', 'Edge', 'User Data'), kind: 'chromium' },
    { name: 'Firefox', path: process.env.DEFO_FIREFOX_PROFILES || join(roaming, 'Mozilla', 'Firefox', 'Profiles'), kind: 'firefox' },
  ]
  return roots.filter(root => root.path && existsSync(root.path))
}

export function defaultChromiumRoots() {
  return defaultBrowserRoots().filter(root => root.kind === 'chromium')
}

export function discoverProfiles(root) {
  const info = rootInfo(root)
  let entries
  try { entries = readdirSync(info.path, { withFileTypes: true }) } catch { return [] }
  const directories = entries.filter(entry => entry.isDirectory()).map(entry => entry.name)
  if (info.kind === 'firefox') {
    return directories.filter(name => existsSync(join(info.path, name, 'places.sqlite')))
  }
  return directories
    .filter(name => CHROMIUM_PROFILE_PATTERN.test(name))
    .filter(name => existsSync(join(info.path, name, 'Bookmarks')) || existsSync(join(info.path, name, 'History')))
}

function copySqlite(source, tempDir, name) {
  const target = join(tempDir, name)
  copyFileSync(source, target)
  for (const suffix of ['-wal', '-shm']) {
    const sidecar = `${source}${suffix}`
    if (existsSync(sidecar)) copyFileSync(sidecar, `${target}${suffix}`)
  }
  return target
}

function walkBookmarkNode(node, folder, source, output) {
  if (!node || typeof node !== 'object') return
  if (node.type === 'url' && typeof node.url === 'string' && /^https?:\/\//i.test(node.url)) {
    output.push({
      title: String(node.name || node.url).trim(),
      url: node.url,
      folder,
      source,
    })
    return
  }
  if (node.type === 'folder') {
    const name = String(node.name ?? '').trim()
    const nextFolder = name ? (folder ? `${folder} / ${name}` : name) : folder
    for (const child of Array.isArray(node.children) ? node.children : []) {
      walkBookmarkNode(child, nextFolder, source, output)
    }
  }
}

export function parseBookmarkJson(text, { source = '', profile = '' } = {}) {
  let value
  try { value = JSON.parse(String(text ?? '')) } catch { return [] }
  const roots = value?.roots
  if (!roots || typeof roots !== 'object') return []
  const output = []
  for (const node of Object.values(roots)) {
    if (!node || typeof node !== 'object') continue
    walkBookmarkNode(node, '', source ? `${source}${profile ? ` · ${profile}` : ''}` : profile, output)
  }
  return output
}

function readFirefoxBookmarks(root, profile) {
  const source = join(root.path, profile, 'places.sqlite')
  if (!existsSync(source)) return []
  const tempDir = mkdtempSync(join(tmpdir(), 'defo-firefox-bookmarks-'))
  let db
  try {
    const dbPath = copySqlite(source, tempDir, 'places.sqlite')
    db = new DatabaseSync(dbPath, { readBigInts: true })
    const rows = db.prepare('SELECT id,type,parent,title,fk FROM moz_bookmarks WHERE type IN (1,2)').all()
    const places = new Map(
      db.prepare('SELECT id,url,title FROM moz_places').all().map(row => [Number(row.id), row]),
    )
    const nodes = new Map(rows.map(row => [Number(row.id), row]))
    const folderOf = (row) => {
      const parts = []
      let parent = Number(row.parent)
      let guard = 0
      while (parent && nodes.has(parent) && guard < 30) {
        const node = nodes.get(parent)
        if (Number(node.type) === 2) {
          const title = String(node.title ?? '').trim()
          if (title) parts.unshift(title)
        }
        parent = Number(node.parent)
        guard += 1
      }
      return parts.join(' / ')
    }
    const items = []
    for (const row of rows) {
      if (Number(row.type) !== 1) continue
      const place = places.get(Number(row.fk))
      const url = String(place?.url ?? '')
      if (!/^https?:\/\//i.test(url)) continue
      items.push({
        title: String(row.title || place?.title || url).trim(),
        url,
        folder: folderOf(row),
        source: profileSource(root, profile),
      })
    }
    return items
  } catch {
    return []
  } finally {
    try { db?.close() } catch {}
    try { rmSync(tempDir, { recursive: true, force: true }) } catch {}
  }
}

export function readBrowserBookmarks(roots = defaultBrowserRoots()) {
  const items = []
  for (const rawRoot of roots) {
    const root = rootInfo(rawRoot)
    if (!root.path || !existsSync(root.path)) continue
    for (const profile of discoverProfiles(root)) {
      if (root.kind === 'firefox') {
        items.push(...readFirefoxBookmarks(root, profile))
        continue
      }
      const file = join(root.path, profile, 'Bookmarks')
      if (!existsSync(file)) continue
      try {
        items.push(...parseBookmarkJson(readFileSync(file, 'utf8'), { source: root.name, profile }))
      } catch {}
    }
  }
  return items
}

export const readChromeBookmarks = readBrowserBookmarks

function chromeTimeToMs(value) {
  try {
    const microseconds = typeof value === 'bigint' ? value : BigInt(String(value ?? 0))
    if (microseconds <= 0n) return 0
    return Number(microseconds / 1000n) - CHROME_EPOCH_OFFSET_MS
  } catch {
    return 0
  }
}

function firefoxTimeToMs(value) {
  try {
    const microseconds = typeof value === 'bigint' ? value : BigInt(String(value ?? 0))
    if (microseconds <= 0n) return 0
    return Number(microseconds / 1000n)
  } catch {
    return 0
  }
}

function readChromiumHistory(root, profile, max) {
  const source = join(root.path, profile, 'History')
  if (!existsSync(source)) return []
  const tempDir = mkdtempSync(join(tmpdir(), 'defo-chrome-history-'))
  let db
  try {
    const dbPath = copySqlite(source, tempDir, 'History')
    db = new DatabaseSync(dbPath, { readBigInts: true })
    const rows = db.prepare(
      'SELECT url,title,visit_count,last_visit_time FROM urls WHERE hidden = 0 AND last_visit_time > 0 ORDER BY last_visit_time DESC LIMIT ?',
    ).all(max)
    return rows.map(row => ({
      url: String(row.url ?? ''),
      title: String(row.title ?? '').trim(),
      visitedAt: chromeTimeToMs(row.last_visit_time),
      visitCount: Number(row.visit_count ?? 0),
      source: profileSource(root, profile),
    })).filter(item => /^https?:\/\//i.test(item.url) && item.visitedAt > 0)
  } catch {
    return []
  } finally {
    try { db?.close() } catch {}
    try { rmSync(tempDir, { recursive: true, force: true }) } catch {}
  }
}

function readFirefoxHistory(root, profile, max) {
  const source = join(root.path, profile, 'places.sqlite')
  if (!existsSync(source)) return []
  const tempDir = mkdtempSync(join(tmpdir(), 'defo-firefox-history-'))
  let db
  try {
    const dbPath = copySqlite(source, tempDir, 'places.sqlite')
    db = new DatabaseSync(dbPath, { readBigInts: true })
    const rows = db.prepare(
      'SELECT url,title,visit_count,last_visit_date FROM moz_places WHERE hidden = 0 AND last_visit_date > 0 ORDER BY last_visit_date DESC LIMIT ?',
    ).all(max)
    return rows.map(row => ({
      url: String(row.url ?? ''),
      title: String(row.title ?? '').trim(),
      visitedAt: firefoxTimeToMs(row.last_visit_date),
      visitCount: Number(row.visit_count ?? 0),
      source: profileSource(root, profile),
    })).filter(item => /^https?:\/\//i.test(item.url) && item.visitedAt > 0)
  } catch {
    return []
  } finally {
    try { db?.close() } catch {}
    try { rmSync(tempDir, { recursive: true, force: true }) } catch {}
  }
}

export function readBrowserHistory(roots = defaultBrowserRoots(), { limit = 1000 } = {}) {
  const items = []
  const seen = new Set()
  const max = Math.max(1, Math.min(5000, Number(limit) || 1000))
  for (const rawRoot of roots) {
    const root = rootInfo(rawRoot)
    if (!root.path || !existsSync(root.path)) continue
    for (const profile of discoverProfiles(root)) {
      const rows = root.kind === 'firefox'
        ? readFirefoxHistory(root, profile, max)
        : readChromiumHistory(root, profile, max)
      for (const row of rows) {
        if (seen.has(row.url)) continue
        seen.add(row.url)
        items.push({ ...row, title: row.title || row.url })
        if (items.length >= max) return items
      }
    }
  }
  return items
}

export const readChromeHistory = readBrowserHistory