import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SelectorCache, normalizeCacheSite } from '../electron/selector-cache.js'

test('normalizes selector-cache site keys', () => {
  assert.equal(normalizeCacheSite('https://www.Example.com/path'), 'example.com')
  assert.equal(normalizeCacheSite('example.com:443'), 'example.com')
  assert.equal(normalizeCacheSite(''), '')
})

test('stores and reloads cached selectors per site', () => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-selector-cache-'))
  try {
    const cache = new SelectorCache(dir)
    assert.equal(cache.get('example.com', '#old'), null)
    cache.set('https://www.example.com/x', '#old', { label: '登录', selector: '#new' })
    cache.set('example.com', '#canvas-btn', { label: '画布按钮', selector: 'canvas', point: { x: 120.5, y: 80 } })
    const stored = cache.get('example.com', '#old')
    assert.equal(stored.label, '登录')
    assert.equal(stored.selector, '#new')
    assert.deepEqual(cache.get('example.com', '#canvas-btn').point, { x: 120.5, y: 80 })

    const reloaded = new SelectorCache(dir)
    assert.equal(reloaded.get('example.com', '#old').label, '登录')
    assert.deepEqual(reloaded.get('example.com', '#canvas-btn').point, { x: 120.5, y: 80 })
    assert.equal(reloaded.get('other.com', '#old'), null)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('removes one cached selector without touching others', () => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-selector-cache-'))
  try {
    const cache = new SelectorCache(dir)
    cache.set('a.com', '#a', { label: 'A', selector: '#a2' })
    cache.set('a.com', '#b', { label: 'B', selector: '#b2' })
    assert.equal(cache.remove('a.com', '#a'), true)
    assert.equal(cache.get('a.com', '#a'), null)
    assert.equal(cache.get('a.com', '#b').label, 'B')
    assert.equal(cache.remove('a.com', '#missing'), false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('bounds each site to the newest 200 selectors', () => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-selector-cache-'))
  try {
    const cache = new SelectorCache(dir)
    for (let index = 0; index < 205; index += 1) {
      cache.set('many.com', `#item-${index}`, { label: `项目 ${index}`, selector: `#item-${index}` })
    }
    const data = JSON.parse(readFileSync(join(dir, 'selectors.json'), 'utf8'))
    assert.equal(Object.keys(data.sites['many.com']).length, 200)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})