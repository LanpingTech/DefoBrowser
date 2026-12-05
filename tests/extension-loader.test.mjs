import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadBrowserExtensions } from '../electron/extension-loader.js'

function extension(id, overrides = {}) {
  return {
    id,
    name: `Extension ${id}`,
    version: '1.0.0',
    browser: 'Chrome',
    path: `C:/Users/test/Extensions/${id}/1.0.0`,
    manifestVersion: 3,
    loadable: true,
    reason: '',
    permissions: [],
    ...overrides,
  }
}

function mockSession({ loaded = [], load = () => undefined } = {}) {
  const calls = []
  return {
    calls,
    getAllExtensions: () => loaded,
    loadExtension: async (path, options) => {
      calls.push({ path, options })
      return load(path, options)
    },
  }
}

test('loads every loadable extension and reports the summary', async () => {
  const session = mockSession()
  const extensions = [extension('aaa'), extension('bbb', { name: 'Second' })]
  const result = await loadBrowserExtensions({ session, extensions })

  assert.equal(session.calls.length, 2)
  assert.deepEqual(session.calls[0], {
    path: extensions[0].path,
    options: { allowFileAccess: false },
  })
  assert.deepEqual(result.loaded, [
    { id: 'aaa', name: 'Extension aaa', version: '1.0.0', path: extensions[0].path },
    { id: 'bbb', name: 'Second', version: '1.0.0', path: extensions[1].path },
  ])
  assert.deepEqual(result.skipped, [])
  assert.deepEqual(result.failed, [])
  assert.equal(result.scanned, 2)
  assert.equal(result.loadable, 2)
})

test('skips extensions that the session already reports as loaded', async () => {
  const session = mockSession({ loaded: [{ id: 'aaa', path: 'C:/elsewhere/aaa' }] })
  const extensions = [extension('aaa'), extension('bbb')]
  const result = await loadBrowserExtensions({ session, extensions })

  assert.deepEqual(result.skipped, [
    { id: 'aaa', name: 'Extension aaa', reason: 'already loaded' },
  ])
  assert.deepEqual(result.loaded.map(item => item.id), ['bbb'])
  assert.equal(session.calls.length, 1)
})

test('keeps going when one loadExtension call fails', async () => {
  const session = mockSession({
    load: (path) => {
      if (path.includes('/bbb/')) throw new Error('manifest is missing')
      return undefined
    },
  })
  const result = await loadBrowserExtensions({ session, extensions: [extension('aaa'), extension('bbb')] })

  assert.deepEqual(result.failed, [
    {
      id: 'bbb',
      name: 'Extension bbb',
      path: extension('bbb').path,
      error: 'manifest is missing',
    },
  ])
  assert.deepEqual(result.loaded.map(item => item.id), ['aaa'])
  assert.equal(result.scanned, 2)
  assert.equal(result.loadable, 2)
})

test('reports non-loadable extensions with their discovery reason', async () => {
  const session = mockSession()
  const extensions = [
    extension('aaa'),
    extension('ccc', { loadable: false, reason: 'manifest v3 without background service worker' }),
  ]
  const result = await loadBrowserExtensions({ session, extensions })

  assert.deepEqual(result.skipped, [
    { id: 'ccc', name: 'Extension ccc', reason: 'manifest v3 without background service worker' },
  ])
  assert.deepEqual(result.loaded.map(item => item.id), ['aaa'])
  assert.equal(session.calls.length, 1)
  assert.equal(result.scanned, 2)
  assert.equal(result.loadable, 1)
})

test('forwards allowFileAccess as a boolean option', async () => {
  const session = mockSession()
  await loadBrowserExtensions({
    session,
    extensions: [extension('aaa'), extension('bbb')],
    allowFileAccess: 1,
  })

  assert.deepEqual(session.calls.map(call => call.options), [
    { allowFileAccess: true },
    { allowFileAccess: true },
  ])
})

test('uses the id and metadata returned by loadExtension when present', async () => {
  const session = mockSession({
    load: () => ({ id: 'electron-id', name: 'Loaded name', version: '2.0.0', path: 'C:/loaded' }),
  })
  const result = await loadBrowserExtensions({ session, extensions: [extension('aaa')] })

  assert.deepEqual(result.loaded, [
    { id: 'electron-id', name: 'Loaded name', version: '2.0.0', path: 'C:/loaded' },
  ])
})

test('rejects invalid input instead of guessing', async () => {
  const session = mockSession()

  await assert.rejects(() => loadBrowserExtensions(), /session must provide/)
  await assert.rejects(() => loadBrowserExtensions({ session: {}, extensions: [extension('aaa')] }), /getAllExtensions/)
  await assert.rejects(
    () => loadBrowserExtensions({ session: { getAllExtensions: () => [] }, extensions: [extension('aaa')] }),
    /loadExtension/,
  )
  await assert.rejects(() => loadBrowserExtensions({ session, extensions: [] }), /non-empty array/)
  await assert.rejects(() => loadBrowserExtensions({ session }), /non-empty array/)
  await assert.rejects(() => loadBrowserExtensions({ session, extensions: 'aaa' }), /non-empty array/)
})
