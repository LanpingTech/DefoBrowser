import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_POLICY_LEVELS,
  clearSitePolicies,
  decidePolicy,
  defaultPolicy,
  normalizePolicy,
  normalizeSite,
  removeSitePolicy,
  serializePolicy,
  setPolicyLevel,
} from '../electron/agent-policy.js'

test('normalizes site names to host keys', () => {
  assert.equal(normalizeSite('https://www.Example.com/path?q=1'), 'example.com')
  assert.equal(normalizeSite('example.com:3000'), 'example.com')
  assert.equal(normalizeSite('  www.example.com  '), 'example.com')
  assert.equal(normalizeSite(''), '')
})

test('ships safe default levels', () => {
  const policy = defaultPolicy()
  assert.equal(decidePolicy(policy, 'example.com', 'read'), 'allow')
  assert.equal(decidePolicy(policy, 'example.com', 'execute'), 'ask')
  assert.equal(decidePolicy(policy, 'example.com', 'download'), 'ask')
  assert.equal(decidePolicy(policy, 'example.com', 'upload'), 'ask')
  assert.deepEqual(policy.defaults, DEFAULT_POLICY_LEVELS)
})

test('migrates legacy v2 execute allow to ask and keeps site overrides', () => {
  const policy = normalizePolicy({
    version: 2,
    defaults: { execute: 'allow', download: 'block' },
    sites: { 'shop.example.com': { execute: 'allow' } },
  })
  assert.equal(policy.version, 3)
  assert.equal(policy.defaults.execute, 'ask')
  assert.equal(policy.defaults.download, 'block')
  assert.equal(decidePolicy(policy, 'other.example.com', 'execute'), 'ask')
  assert.equal(decidePolicy(policy, 'shop.example.com', 'execute'), 'allow')
})

test('migrates the legacy allow-site file to per-category overrides', () => {
  const policy = normalizePolicy({ version: 1, sites: { 'www.example.com': 'allow', other: 'deny' } })
  assert.deepEqual(policy.sites, { 'example.com': { download: 'allow', upload: 'allow' } })
})

test('applies site overrides over defaults', () => {
  let policy = defaultPolicy()
  policy = setPolicyLevel(policy, 'shop.example.com', 'download', 'allow')
  policy = setPolicyLevel(policy, 'shop.example.com', 'upload', 'block')
  assert.equal(decidePolicy(policy, 'https://shop.example.com/x', 'download'), 'allow')
  assert.equal(decidePolicy(policy, 'shop.example.com', 'upload'), 'block')
  assert.equal(decidePolicy(policy, 'other.example.com', 'download'), 'ask')
})

test('updates defaults and clears only site overrides', () => {
  let policy = defaultPolicy()
  policy = setPolicyLevel(policy, '', 'download', 'block')
  policy = setPolicyLevel(policy, 'a.example.com', 'read', 'block')
  assert.equal(decidePolicy(policy, 'b.example.com', 'download'), 'block')
  assert.equal(decidePolicy(policy, 'a.example.com', 'read'), 'block')
  policy = clearSitePolicies(policy)
  assert.deepEqual(policy.sites, {})
  assert.equal(decidePolicy(policy, 'a.example.com', 'read'), 'allow')
  assert.equal(decidePolicy(policy, 'b.example.com', 'download'), 'block')
})

test('removes a site policy without touching other sites', () => {
  let policy = defaultPolicy()
  policy = setPolicyLevel(policy, 'a.example.com', 'interact', 'ask')
  policy = setPolicyLevel(policy, 'b.example.com', 'interact', 'block')
  policy = removeSitePolicy(policy, 'a.example.com')
  assert.equal(decidePolicy(policy, 'a.example.com', 'interact'), 'allow')
  assert.equal(decidePolicy(policy, 'b.example.com', 'interact'), 'block')
})

test('serialized policy is normalized and ends with a newline', () => {
  const text = serializePolicy({ version: 2, defaults: { download: 'block' }, sites: { 'www.a.com': { read: 'ask' } } })
  assert.ok(text.endsWith('\n'))
  const parsed = JSON.parse(text)
  assert.equal(parsed.version, 3)
  assert.deepEqual(parsed.sites, { 'a.com': { read: 'ask' } })
  assert.equal(parsed.defaults.download, 'block')
  assert.equal(parsed.defaults.execute, 'ask')
})