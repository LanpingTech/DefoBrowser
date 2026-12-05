import { realpathSync } from 'node:fs'
import { isAbsolute, relative, sep } from 'node:path'

export function isPathInside(root, file) {
  try {
    const base = realpathSync(String(root))
    const target = realpathSync(String(file))
    const rel = relative(base, target)
    if (!rel || isAbsolute(rel)) return false
    const normalized = process.platform === 'win32' ? rel.toLowerCase() : rel
    return normalized !== '..' && !normalized.startsWith(`..${sep}`)
  } catch {
    return false
  }
}