import { lstatSync, readdirSync, unlinkSync } from 'node:fs'
import { lstat, readdir, unlink } from 'node:fs/promises'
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
  } catch (error) {
    return { removed: 0, failed: 0, error: String(error?.message || error) }
  }
  let removed = 0
  let failed = 0
  let firstError = ''
  for (const entry of entries) {
    if (!entry.isFile()) continue
    const result = removeFileInside(join(root, entry.name), root)
    if (result.ok) {
      removed += 1
      continue
    }
    failed += 1
    if (!firstError) firstError = `${entry.name}: ${result.error}`
  }
  return { removed, failed, ...(firstError ? { error: firstError } : {}) }
}

// 列出目录下的普通文件（不递归），用于清空前先记下删了哪些路径。
export function listFilesInDirectory(root) {
  try {
    return readdirSync(root, { withFileTypes: true })
      .filter(entry => entry.isFile())
      .map(entry => join(root, entry.name))
  } catch {
    return []
  }
}

// 异步版本：删文件时让出事件循环，避免几百个文件把主进程卡住好几秒。
export async function removeFileInsideAsync(filePath, root) {
  const target = resolve(String(filePath ?? ''))
  if (!isPathInside(root, target)) return { ok: false, error: 'outside' }
  let stat
  try {
    stat = await lstat(target)
  } catch {
    return { ok: false, error: 'missing' }
  }
  if (!stat.isFile()) return { ok: false, error: 'not-file' }
  try {
    await unlink(target)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: String(error?.message || error) }
  }
}

// 批量删除：每删若干个就 yield 一次，主进程不会长时间卡住。
export async function clearFilesInDirectoryAsync(root, { chunk = 20 } = {}) {
  let entries
  try {
    entries = await readdir(root, { withFileTypes: true })
  } catch (error) {
    return { removed: 0, failed: 0, error: String(error?.message || error) }
  }
  let removed = 0
  let failed = 0
  let firstError = ''
  let processed = 0
  for (const entry of entries) {
    if (!entry.isFile()) continue
    const result = await removeFileInsideAsync(join(root, entry.name), root)
    if (result.ok) {
      removed += 1
    } else {
      failed += 1
      if (!firstError) firstError = `${entry.name}: ${result.error}`
    }
    processed += 1
    if (processed % chunk === 0) await new Promise(resolve => setTimeout(resolve, 0))
  }
  return { removed, failed, ...(firstError ? { error: firstError } : {}) }
}

export function clearTrailState(history, dir) {
  const entries = Array.isArray(history) ? history.length : 0
  if (Array.isArray(history)) history.length = 0
  const files = clearFilesInDirectory(dir)
  return { entries, files: files.removed }
}

// 步骤截图被删掉后，引用它的轨迹条目会变成打不开的记录，一并去掉。
export function dropTrailEntriesForScreenshots(history, paths) {
  const wanted = new Set()
  for (const item of Array.isArray(paths) ? paths : []) {
    const text = String(item ?? '').trim()
    if (text) wanted.add(resolve(text))
  }
  if (!Array.isArray(history) || wanted.size === 0) return 0
  let removed = 0
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const shot = history[index]?.screenshot
    if (!shot) continue
    if (!wanted.has(resolve(String(shot)))) continue
    history.splice(index, 1)
    removed += 1
  }
  return removed
}