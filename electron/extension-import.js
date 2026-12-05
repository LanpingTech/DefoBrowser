import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { compareVersions } from './version-compare.js'

// Only metadata is read: manifest.json and _locales messages. No extension code
// is executed and no user data file is touched.
const LOCALE_PATTERN = /^[A-Za-z0-9_-]{1,40}$/
const MESSAGE_PATTERN = /^__MSG_(.+)__$/i
const LOCALE_FALLBACKS = ['en', 'zh_CN']
const EXTENSIONS_SUBDIR = join('Default', 'Extensions')

function resolveFs(fs) {
  return {
    existsSync: fs?.existsSync ?? existsSync,
    readdirSync: fs?.readdirSync ?? readdirSync,
    readFileSync: fs?.readFileSync ?? readFileSync,
    statSync: fs?.statSync ?? statSync,
  }
}

function rootInfo(root) {
  if (typeof root === 'string') return { path: root, name: 'Chrome' }
  return {
    path: String(root?.path ?? ''),
    name: String(root?.name ?? '').trim() || 'Chrome',
  }
}

function entryIsDirectory(entry) {
  if (!entry) return false
  if (typeof entry.isDirectory === 'function') {
    try { return entry.isDirectory() } catch { return false }
  }
  return entry.isDirectory === true
}

function safeExists(fsi, target) {
  try { return Boolean(fsi.existsSync(target)) } catch { return false }
}

function safeStatDirectory(fsi, target) {
  try { return fsi.statSync(target).isDirectory() } catch { return false }
}

// Containment guard: every derived path must stay under the browser root.
function insideRoot(rootPath, candidate) {
  const base = resolve(rootPath)
  const target = resolve(candidate)
  const rel = relative(base, target)
  if (rel === '') return true
  if (isAbsolute(rel)) return false
  return !rel.split(/[\\/]/).includes('..')
}

function entriesOf(fsi, dir) {
  let entries
  try { entries = fsi.readdirSync(dir, { withFileTypes: true }) } catch { return [] }
  if (!Array.isArray(entries)) return []
  const output = []
  for (const entry of entries) {
    if (typeof entry === 'string') {
      if (entry) output.push({ name: entry, isDirectory: true })
      continue
    }
    const name = String(entry?.name ?? '')
    if (!name) continue
    output.push({ name, isDirectory: entryIsDirectory(entry) })
  }
  return output
}

function extensionsDirOf(fsi, rootPath) {
  const candidates = [join(rootPath, EXTENSIONS_SUBDIR), join(rootPath, 'Extensions')]
  for (const candidate of candidates) {
    if (safeExists(fsi, candidate) && safeStatDirectory(fsi, candidate)) return candidate
  }
  return ''
}

function readManifest(fsi, file) {
  let text
  try { text = String(fsi.readFileSync(file, 'utf8')) } catch { return { error: 'missing manifest' } }
  let manifest
  try { manifest = JSON.parse(text) } catch { return { error: 'invalid manifest json' } }
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) return { error: 'invalid manifest json' }
  const name = typeof manifest.name === 'string' ? manifest.name.trim() : ''
  if (!name) return { error: 'missing name' }
  const version = String(manifest.version ?? '').trim()
  if (!version) return { error: 'missing version' }
  return { manifest, name, version }
}

function readMessage(fsi, file, key) {
  let messages
  try { messages = JSON.parse(String(fsi.readFileSync(file, 'utf8'))) } catch { return '' }
  if (!messages || typeof messages !== 'object') return ''
  const direct = messages[key]
  if (direct && typeof direct.message === 'string' && direct.message.trim()) return direct.message.trim()
  const lowered = key.toLowerCase()
  for (const [name, value] of Object.entries(messages)) {
    if (name.toLowerCase() !== lowered) continue
    if (value && typeof value.message === 'string' && value.message.trim()) return value.message.trim()
  }
  return ''
}

function localizedName(rawName, { extPath, manifest, rootPath, fsi }) {
  const match = MESSAGE_PATTERN.exec(rawName)
  if (!match) return rawName
  const key = match[1].trim()
  if (!key) return rawName
  const locales = []
  const declared = typeof manifest?.default_locale === 'string' ? manifest.default_locale.trim() : ''
  if (declared) locales.push(declared)
  for (const fallback of LOCALE_FALLBACKS) {
    if (!locales.includes(fallback)) locales.push(fallback)
  }
  for (const locale of locales) {
    if (!LOCALE_PATTERN.test(locale)) continue
    const file = join(extPath, '_locales', locale, 'messages.json')
    if (!insideRoot(rootPath, file)) continue
    const value = readMessage(fsi, file, key)
    if (value) return value
  }
  return rawName
}

function permissionsOf(manifest) {
  const permissions = []
  for (const source of [manifest?.permissions, manifest?.host_permissions]) {
    if (!Array.isArray(source)) continue
    for (const value of source) {
      if (typeof value !== 'string') continue
      const trimmed = value.trim()
      if (trimmed && !permissions.includes(trimmed)) permissions.push(trimmed)
    }
  }
  return permissions
}

function loadability(manifest, manifestVersion) {
  const background = manifest?.background && typeof manifest.background === 'object' ? manifest.background : {}
  if (manifestVersion === 3) {
    const worker = background.service_worker
    if (typeof worker === 'string' && worker.trim()) return { loadable: true, reason: '' }
    return { loadable: false, reason: 'manifest v3 without background service worker' }
  }
  if (manifestVersion === 2) {
    const scripts = background.scripts
    if (Array.isArray(scripts) && scripts.length > 0) return { loadable: true, reason: '' }
    return { loadable: false, reason: 'manifest v2 without background scripts' }
  }
  return { loadable: false, reason: 'unsupported manifest' }
}

function readExtension({ fsi, rootPath, extPath, id, browser }) {
  const versions = entriesOf(fsi, extPath)
    .filter(entry => entry.isDirectory)
    .map(entry => entry.name)
    .sort((left, right) => compareVersions(right, left))
  if (versions.length === 0) return { error: 'no version directory' }
  let firstError = ''
  for (const version of versions) {
    const versionPath = join(extPath, version)
    if (!insideRoot(rootPath, versionPath)) {
      if (!firstError) firstError = 'path outside root'
      continue
    }
    const result = readManifest(fsi, join(versionPath, 'manifest.json'))
    if (result.error) {
      if (!firstError) firstError = result.error
      continue
    }
    const { manifest } = result
    const parsedVersion = Number(manifest.manifest_version)
    const manifestVersion = Number.isFinite(parsedVersion) ? parsedVersion : 0
    const { loadable, reason } = loadability(manifest, manifestVersion)
    return {
      extension: {
        id,
        name: localizedName(result.name, { extPath: versionPath, manifest, rootPath, fsi }),
        version: result.version,
        browser,
        path: versionPath,
        manifestVersion,
        loadable,
        reason,
        permissions: permissionsOf(manifest),
      },
    }
  }
  return { error: firstError || 'missing manifest' }
}

export function discoverBrowserExtensions({ roots = [], fs } = {}) {
  const fsi = resolveFs(fs)
  const extensions = []
  const skipped = []
  let scanned = 0

  for (const rawRoot of Array.isArray(roots) ? roots : []) {
    const root = rootInfo(rawRoot)
    if (!root.path) continue
    const rootPath = resolve(root.path)
    if (!safeExists(fsi, rootPath)) continue
    const extensionsDir = extensionsDirOf(fsi, rootPath)
    if (!extensionsDir) continue

    for (const entry of entriesOf(fsi, extensionsDir)) {
      scanned += 1
      const extPath = join(extensionsDir, entry.name)
      if (!insideRoot(rootPath, extPath)) {
        skipped.push({ id: entry.name, browser: root.name, path: extPath, reason: 'path outside root' })
        continue
      }
      if (!entry.isDirectory) {
        skipped.push({ id: entry.name, browser: root.name, path: extPath, reason: 'not a directory' })
        continue
      }
      const result = readExtension({ fsi, rootPath, extPath, id: entry.name, browser: root.name })
      if (result.error) {
        skipped.push({ id: entry.name, browser: root.name, path: extPath, reason: result.error })
        continue
      }
      extensions.push(result.extension)
    }
  }

  extensions.sort((left, right) => {
    if (left.browser !== right.browser) return left.browser < right.browser ? -1 : 1
    if (left.name !== right.name) return left.name < right.name ? -1 : 1
    return left.id < right.id ? -1 : left.id > right.id ? 1 : 0
  })

  return {
    extensions,
    scanned,
    skipped,
    unsupported: extensions.filter(extension => !extension.loadable),
  }
}
