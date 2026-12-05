import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { parseBookmarkJson, readBrowserBookmarks, readBrowserHistory, readChromeBookmarks, readChromeHistory } from '../electron/chrome-import.js'

test('parses nested Chrome bookmarks with folder paths', () => {
  const items = parseBookmarkJson(JSON.stringify({
    roots: {
      bookmark_bar: {
        type: 'folder',
        name: '书签栏',
        children: [
          { type: 'url', name: '示例', url: 'https://example.com/a' },
          { type: 'folder', name: '工作', children: [{ type: 'url', name: '文档', url: 'https://example.com/doc' }] },
        ],
      },
    },
  }), { source: 'Chrome', profile: 'Default' })
  assert.equal(items.length, 2)
  assert.deepEqual(items[0], { title: '示例', url: 'https://example.com/a', folder: '书签栏', source: 'Chrome · Default' })
  assert.equal(items[1].folder, '书签栏 / 工作')
})

test('reads bookmarks from a Chrome profile directory', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'defo-chrome-bookmarks-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'Default'), { recursive: true })
  writeFileSync(join(root, 'Default', 'Bookmarks'), JSON.stringify({
    roots: { bookmark_bar: { type: 'folder', name: '书签栏', children: [{ type: 'url', name: '示例', url: 'https://example.com/a' }] } },
  }))
  const items = readChromeBookmarks([{ name: 'Chrome', path: root }])
  assert.equal(items.length, 1)
  assert.equal(items[0].url, 'https://example.com/a')
})

test('reads Chrome history and converts the Chrome timestamp', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'defo-chrome-history-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const profile = join(root, 'Default')
  mkdirSync(profile, { recursive: true })
  const file = join(profile, 'History')
  const db = new DatabaseSync(file)
  db.exec('CREATE TABLE urls (url TEXT, title TEXT, visit_count INTEGER, last_visit_time INTEGER, hidden INTEGER DEFAULT 0)')
  const visitedAt = new Date(2026, 11, 4, 12, 0, 0).getTime()
  const chromeTime = BigInt(visitedAt + 11644473600000) * 1000n
  db.prepare('INSERT INTO urls (url,title,visit_count,last_visit_time,hidden) VALUES (?,?,?,?,0)')
    .run('https://example.com/a', '示例页面', 3, chromeTime)
  db.close()
  const items = readChromeHistory([{ name: 'Chrome', path: root }], { limit: 10 })
  assert.equal(items.length, 1)
  assert.equal(items[0].url, 'https://example.com/a')
  assert.equal(items[0].title, '示例页面')
  assert.equal(items[0].visitedAt, visitedAt)
  assert.equal(items[0].visitCount, 3)
})

test('reads Firefox bookmarks and history from places.sqlite', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'defo-firefox-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const profile = join(root, 'abc.default')
  mkdirSync(profile, { recursive: true })
  const db = new DatabaseSync(join(profile, 'places.sqlite'))
  db.exec(`
    CREATE TABLE moz_places (id INTEGER PRIMARY KEY, url TEXT, title TEXT, visit_count INTEGER, hidden INTEGER DEFAULT 0, last_visit_date INTEGER);
    CREATE TABLE moz_bookmarks (id INTEGER PRIMARY KEY, type INTEGER, fk INTEGER, parent INTEGER, position INTEGER, title TEXT);
  `)
  const visitedAt = new Date(2026, 11, 4, 12, 0, 0).getTime()
  db.prepare('INSERT INTO moz_places (id,url,title,visit_count,hidden,last_visit_date) VALUES (?,?,?,?,0,?)')
    .run(1, 'https://example.com/firefox', 'Firefox 示例', 2, BigInt(visitedAt) * 1000n)
  db.prepare('INSERT INTO moz_bookmarks (id,type,parent,position,title) VALUES (?,?,?,?,?)').run(10, 2, 0, 0, 'Bookmarks Menu')
  db.prepare('INSERT INTO moz_bookmarks (id,type,parent,position,title) VALUES (?,?,?,?,?)').run(11, 2, 10, 0, 'Work')
  db.prepare('INSERT INTO moz_bookmarks (id,type,fk,parent,position,title) VALUES (?,?,?,?,?,?)').run(12, 1, 1, 11, 0, 'Firefox 文档')
  db.close()
  const roots = [{ name: 'Firefox', path: root, kind: 'firefox' }]
  const bookmarks = readBrowserBookmarks(roots)
  assert.equal(bookmarks.length, 1)
  assert.equal(bookmarks[0].folder, 'Bookmarks Menu / Work')
  assert.equal(bookmarks[0].url, 'https://example.com/firefox')
  const history = readBrowserHistory(roots, { limit: 10 })
  assert.equal(history.length, 1)
  assert.equal(history[0].visitedAt, visitedAt)
  assert.equal(history[0].source, 'Firefox · abc.default')
})
