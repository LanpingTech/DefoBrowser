// Loads discovered browser extensions into an injected Electron session.
// The caller owns the session; this module never reads the disk, never runs
// extension code and never accepts an arbitrary path from the caller.

function textOf(value) {
  if (value === null || value === undefined) return ''
  return String(value).trim()
}

function errorText(error) {
  if (error instanceof Error) return textOf(error.message) || textOf(error.name) || 'load failed'
  return textOf(error) || 'load failed'
}

function sessionOf(session) {
  if (!session || typeof session !== 'object') {
    throw new TypeError('session must provide getAllExtensions() and loadExtension(path, options)')
  }
  if (typeof session.getAllExtensions !== 'function') {
    throw new TypeError('session.getAllExtensions() is required')
  }
  if (typeof session.loadExtension !== 'function') {
    throw new TypeError('session.loadExtension(path, options) is required')
  }
  return session
}

// getAllExtensions() returns Electron Extension objects; a plain id string is
// tolerated as well so the helper stays independent from the Electron runtime.
function loadedIdentity(list) {
  const ids = new Set()
  const paths = new Set()
  for (const item of Array.isArray(list) ? list : []) {
    if (typeof item === 'string') {
      const id = textOf(item)
      if (id) ids.add(id)
      continue
    }
    if (!item || typeof item !== 'object') continue
    const id = textOf(item.id)
    if (id) ids.add(id)
    const path = textOf(item.path)
    if (path) paths.add(path)
  }
  return { ids, paths }
}

export async function loadBrowserExtensions({ session, extensions, allowFileAccess = false } = {}) {
  const api = sessionOf(session)
  if (!Array.isArray(extensions) || extensions.length === 0) {
    throw new TypeError('extensions must be a non-empty array from discoverBrowserExtensions()')
  }

  const known = loadedIdentity(api.getAllExtensions())
  const loaded = []
  const skipped = []
  const failed = []
  const options = { allowFileAccess: Boolean(allowFileAccess) }
  let loadable = 0

  for (const ext of extensions) {
    if (!ext || typeof ext !== 'object') {
      failed.push({ id: '', name: '', path: '', error: 'invalid extension entry' })
      continue
    }
    const id = textOf(ext.id)
    const name = textOf(ext.name)
    const version = textOf(ext.version)
    const path = textOf(ext.path)
    if (ext.loadable !== true) {
      skipped.push({ id, name, reason: textOf(ext.reason) || 'not loadable' })
      continue
    }
    loadable += 1
    if (!path) {
      failed.push({ id, name, path: '', error: 'missing extension path' })
      continue
    }
    if ((id && known.ids.has(id)) || known.paths.has(path)) {
      skipped.push({ id, name, reason: 'already loaded' })
      continue
    }
    try {
      const result = await api.loadExtension(path, options)
      if (id) known.ids.add(id)
      known.paths.add(path)
      loaded.push({
        id: textOf(result?.id) || id,
        name: textOf(result?.name) || name,
        version: textOf(result?.version) || version,
        path: textOf(result?.path) || path,
      })
    } catch (error) {
      failed.push({ id, name, path, error: errorText(error) })
    }
  }

  return { loaded, skipped, failed, scanned: extensions.length, loadable }
}
