import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, sep } from 'node:path'
import { discoverBrowserExtensions } from '../electron/extension-import.js'

function tempRoot(t, prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

function addExtension(root, id, version, manifest) {
  const dir = join(root, 'Default', 'Extensions', id, version)
  mkdirSync(dir, { recursive: true })
  if (manifest !== undefined) {
    writeFileSync(join(dir, 'manifest.json'), typeof manifest === 'string' ? manifest : JSON.stringify(manifest))
  }
  return dir
}

function addLocale(root, id, version, locale, messages) {
  const dir = join(root, 'Default', 'Extensions', id, version, '_locales', locale)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'messages.json'), JSON.stringify(messages))
}

test('discovers a manifest v3 service worker extension from Chrome', (t) => {
  const root = tempRoot(t, 'defo-ext-mv3-')
  const extPath = addExtension(root, 'abcdefghijklmnopabcdefghijklmnop', '1.2.3', {
    manifest_version: 3,
    name: 'Reader Mode',
    version: '1.2.3',
    permissions: ['storage', 'tabs'],
    host_permissions: ['https://example.com/*'],
    background: { service_worker: 'sw.js' },
  })
  const result = discoverBrowserExtensions({ roots: [{ name: 'Chrome', path: root }] })
  assert.equal(result.scanned, 1)
  assert.deepEqual(result.skipped, [])
  assert.deepEqual(result.unsupported, [])
  assert.equal(result.extensions.length, 1)
  assert.deepEqual(result.extensions[0], {
    id: 'abcdefghijklmnopabcdefghijklmnop',
    name: 'Reader Mode',
    version: '1.2.3',
    browser: 'Chrome',
    path: extPath,
    manifestVersion: 3,
    loadable: true,
    reason: '',
    permissions: ['storage', 'tabs', 'https://example.com/*'],
  })
})

test('detects manifest v2 background scripts from Edge', (t) => {
  const root = tempRoot(t, 'defo-ext-mv2-')
  addExtension(root, 'ponmlkjihgfedcbaponmlkjihgfedcba', '0.9.0', {
    manifest_version: 2,
    name: 'Legacy Helper',
    version: '0.9.0',
    permissions: ['history'],
    background: { scripts: ['bg.js'] },
  })
  const result = discoverBrowserExtensions({ roots: [{ name: 'Edge', path: root }] })
  assert.equal(result.extensions.length, 1)
  assert.equal(result.extensions[0].browser, 'Edge')
  assert.equal(result.extensions[0].manifestVersion, 2)
  assert.equal(result.extensions[0].loadable, true)
  assert.equal(result.extensions[0].reason, '')
})

test('resolves __MSG_ names from _locales and keeps unknown messages raw', (t) => {
  const root = tempRoot(t, 'defo-ext-locale-')
  addExtension(root, 'localizeddefault0000000000000000', '1.0.0', {
    manifest_version: 3,
    name: '__MSG_extName__',
    version: '1.0.0',
    default_locale: 'zh_CN',
    background: { service_worker: 'sw.js' },
  })
  addLocale(root, 'localizeddefault0000000000000000', '1.0.0', 'zh_CN', { extName: { message: '中文扩展名' } })

  addExtension(root, 'localizedenglish0000000000000000', '1.0.0', {
    manifest_version: 3,
    name: '__MSG_appName__',
    version: '1.0.0',
    background: { service_worker: 'sw.js' },
  })
  addLocale(root, 'localizedenglish0000000000000000', '1.0.0', 'en', { appname: { message: 'English Name' } })

  addExtension(root, 'localizedmissing0000000000000000', '1.0.0', {
    manifest_version: 3,
    name: '__MSG_notFound__',
    version: '1.0.0',
    background: { service_worker: 'sw.js' },
  })
  addLocale(root, 'localizedmissing0000000000000000', '1.0.0', 'en', { other: { message: 'Other' } })

  const result = discoverBrowserExtensions({ roots: [{ path: root }] })
  const names = result.extensions.map(extension => extension.name)
  assert.deepEqual(names, ['English Name', '__MSG_notFound__', '中文扩展名'])
  assert.equal(result.extensions[0].browser, 'Chrome')
})

test('skips broken manifests and records the reason', (t) => {
  const root = tempRoot(t, 'defo-ext-broken-')
  addExtension(root, 'brokenjson00000000000000000000', '1.0.0', '{ "manifest_version": 3, ')
  addExtension(root, 'missingname0000000000000000000', '1.0.0', { manifest_version: 3, version: '1.0.0' })
  addExtension(root, 'missingversion00000000000000000', '1.0.0', { manifest_version: 3, name: 'No Version' })
  addExtension(root, 'nomanifest00000000000000000000', '1.0.0')

  const result = discoverBrowserExtensions({ roots: [{ name: 'Chrome', path: root }] })
  assert.equal(result.extensions.length, 0)
  assert.equal(result.scanned, 4)
  assert.equal(result.skipped.length, 4)
  const reasons = Object.fromEntries(result.skipped.map(entry => [entry.id, entry.reason]))
  assert.equal(reasons.brokenjson00000000000000000000, 'invalid manifest json')
  assert.equal(reasons.missingname0000000000000000000, 'missing name')
  assert.equal(reasons.missingversion00000000000000000, 'missing version')
  assert.equal(reasons.nomanifest00000000000000000000, 'missing manifest')
})

test('marks extensions without a usable background entry as unsupported', (t) => {
  const root = tempRoot(t, 'defo-ext-unsupported-')
  addExtension(root, 'mv3noworker0000000000000000000', '1.0.0', {
    manifest_version: 3,
    name: 'No Worker',
    version: '1.0.0',
    permissions: ['storage'],
  })
  addExtension(root, 'mv2noscripts000000000000000000', '1.0.0', {
    manifest_version: 2,
    name: 'No Scripts',
    version: '1.0.0',
    background: {},
  })
  addExtension(root, 'unknownversion0000000000000000', '1.0.0', {
    manifest_version: 4,
    name: 'Future',
    version: '1.0.0',
    background: { service_worker: 'sw.js' },
  })

  const result = discoverBrowserExtensions({ roots: [{ name: 'Chrome', path: root }] })
  assert.equal(result.extensions.length, 3)
  assert.deepEqual(result.unsupported.map(extension => extension.id), [
    'unknownversion0000000000000000',
    'mv2noscripts000000000000000000',
    'mv3noworker0000000000000000000',
  ])
  const reasons = Object.fromEntries(result.extensions.map(extension => [extension.id, extension.reason]))
  assert.equal(reasons.mv3noworker0000000000000000000, 'manifest v3 without background service worker')
  assert.equal(reasons.mv2noscripts000000000000000000, 'manifest v2 without background scripts')
  assert.equal(reasons.unknownversion0000000000000000, 'unsupported manifest')
  assert.ok(result.extensions.every(extension => extension.loadable === false))
})

test('uses the newest version directory and skips non-directory entries', (t) => {
  const root = tempRoot(t, 'defo-ext-versions-')
  addExtension(root, 'versioned0000000000000000000000', '1.0.0', {
    manifest_version: 3,
    name: 'Old',
    version: '1.0.0',
    background: { service_worker: 'sw.js' },
  })
  addExtension(root, 'versioned0000000000000000000000', '1.10.0', {
    manifest_version: 3,
    name: 'New',
    version: '1.10.0',
    background: { service_worker: 'sw.js' },
  })
  writeFileSync(join(root, 'Default', 'Extensions', 'strayfile.txt'), 'not an extension')

  const result = discoverBrowserExtensions({ roots: [{ name: 'Chrome', path: root }] })
  assert.equal(result.extensions.length, 1)
  assert.equal(result.extensions[0].version, '1.10.0')
  assert.equal(result.extensions[0].name, 'New')
  assert.equal(result.scanned, 2)
  assert.deepEqual(result.skipped.map(entry => entry.reason), ['not a directory'])
})

test('rejects extension ids that escape the browser root', (t) => {
  const root = tempRoot(t, 'defo-ext-escape-')
  addExtension(root, 'goodextension0000000000000000', '1.0.0', {
    manifest_version: 3,
    name: 'Good',
    version: '1.0.0',
    background: { service_worker: 'sw.js' },
  })
  const extensionsDir = join(root, 'Default', 'Extensions')
  const evilName = `..${sep}..${sep}..${sep}escape`
  const fs = {
    existsSync: (...args) => existsSync(...args),
    statSync: (...args) => statSync(...args),
    readFileSync: (...args) => readFileSync(...args),
    readdirSync: (dir, options) => {
      if (dir === extensionsDir) {
        return [
          { name: 'goodextension0000000000000000', isDirectory: () => true },
          { name: evilName, isDirectory: () => true },
        ]
      }
      return readdirSync(dir, options)
    },
  }

  const result = discoverBrowserExtensions({ roots: [{ name: 'Chrome', path: root }], fs })
  assert.equal(result.extensions.length, 1)
  assert.equal(result.extensions[0].id, 'goodextension0000000000000000')
  assert.equal(result.scanned, 2)
  assert.equal(result.skipped.length, 1)
  assert.equal(result.skipped[0].reason, 'path outside root')
  assert.equal(result.skipped[0].id, evilName)
})

test('sorts by browser then name and ignores missing roots', (t) => {
  const chromeRoot = tempRoot(t, 'defo-ext-chrome-')
  const edgeRoot = tempRoot(t, 'defo-ext-edge-')
  addExtension(chromeRoot, 'zeta00000000000000000000000000', '1.0.0', {
    manifest_version: 3, name: 'Zeta', version: '1.0.0', background: { service_worker: 'sw.js' },
  })
  addExtension(chromeRoot, 'alpha0000000000000000000000000', '1.0.0', {
    manifest_version: 3, name: 'Alpha', version: '1.0.0', background: { service_worker: 'sw.js' },
  })
  addExtension(edgeRoot, 'beta00000000000000000000000000', '1.0.0', {
    manifest_version: 3, name: 'Beta', version: '1.0.0', background: { service_worker: 'sw.js' },
  })

  const result = discoverBrowserExtensions({
    roots: [
      { name: 'Edge', path: edgeRoot },
      { name: 'Chrome', path: chromeRoot },
      { name: 'Chrome', path: join(chromeRoot, 'does-not-exist') },
      { path: '' },
    ],
  })
  assert.deepEqual(
    result.extensions.map(extension => `${extension.browser}:${extension.name}`),
    ['Chrome:Alpha', 'Chrome:Zeta', 'Edge:Beta'],
  )
  assert.equal(result.scanned, 3)
})

test('returns an empty result when no roots are given', () => {
  assert.deepEqual(discoverBrowserExtensions(), { extensions: [], scanned: 0, skipped: [], unsupported: [] })
  assert.deepEqual(discoverBrowserExtensions({ roots: null }), { extensions: [], scanned: 0, skipped: [], unsupported: [] })
})
