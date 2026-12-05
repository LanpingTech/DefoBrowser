import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compareVersions } from '../electron/version-compare.js'

test('compares release versions and extra numeric segments', () => {
  assert.ok(compareVersions('0.0.5', '0.0.4') > 0)
  assert.ok(compareVersions('0.0.5.1', '0.0.5') > 0)
  assert.ok(compareVersions('0.0.5', '0.0.5.1') < 0)
  assert.equal(compareVersions('0.0.5', '0.0.5+build.1'), 0)
})

test('places prereleases before the final release', () => {
  assert.ok(compareVersions('0.0.5-beta.1', '0.0.5') < 0)
  assert.ok(compareVersions('0.0.5', '0.0.5-beta.1') > 0)
  assert.ok(compareVersions('0.0.5-beta.1', '0.0.5-beta.2') < 0)
  assert.ok(compareVersions('0.0.5-alpha.1', '0.0.5-beta.1') < 0)
  assert.ok(compareVersions('0.0.5-beta', '0.0.5-beta.1') < 0)
  assert.ok(compareVersions('0.0.5-1', '0.0.5-alpha') < 0)
})

test('orders numeric prerelease identifiers and ignores build metadata', () => {
  assert.ok(compareVersions('0.0.5-beta.10', '0.0.5-beta.2') > 0)
  assert.ok(compareVersions('0.0.5-rc.1', '0.0.5-beta.10') > 0)
  assert.ok(compareVersions('0.0.5-alpha', '0.0.5-alpha.1') < 0)
  assert.equal(compareVersions('0.0.5-rc.1+build.1', 'v0.0.5-rc.1+build.9'), 0)
  assert.equal(compareVersions('0.0.5', '0.0.5.0'), 0)
})