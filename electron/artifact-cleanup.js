import { lstatSync, readdirSync, unlinkSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'

export function isPathInside(root, target) {
  const rootPath = resolve(String(root ?? ''))
  const targetPath = resolve(String(target ?? ''))
  if (!rootPath || !targetPath) return false
  const rel = relative(rootPath, targetPath)
  return rel !== '' && !rel.startsWith('..') && !rel.includes(':') && !isAbsolute(rel)
}

export function removeFileInside(filePath, root) {
  const target = resolve(String(filePath ?? ''))
  if (!isPathInside(root, target)) return { ok: false, error: 'outside' }
  let stat
  try {
    stat = lstatSync(target)
  } catch {
    return { ok: false, error: 'missing' }
  }
  if (!stat.isFile()) return { ok: false, error: 'not-file' }
  try {
    unlinkSync(target)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: String(error?.message || error) }
  }
}

export function clearFilesInDirectory(root) {
  let entries
  try {
    entries = readdirSync(root, { withFileTypes: true })
  } catch {
    return { removed: 0 }
  }
  let removed = 0
  for (const entry of entries) {
    if (!entry.isFile()) continue
    if (removeFileInside(join(root, entry.name), root).ok) removed += 1
  }
  return { removed }
}

export function clearTrailState(history, dir) {
  const entries = Array.isArray(history) ? history.length : 0
  if (Array.isArray(history)) history.length = 0
  const files = clearFilesInDirectory(dir)
  return { entries, files: files.removed }
}