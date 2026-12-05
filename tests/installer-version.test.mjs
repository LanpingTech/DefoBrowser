import { test } from 'node:test'
import assert from 'node:assert/strict'
import { installerDefines, numericInstallerVersion } from '../scripts/installer-version.mjs'

test('creates a four-part numeric installer version', () => {
  assert.equal(numericInstallerVersion('0.0.4'), '0.0.4.0')
  assert.equal(numericInstallerVersion('0.0.5-beta.1'), '0.0.5.0')
  assert.equal(numericInstallerVersion('1'), '1.0.0.0')
})

test('passes the package version to Inno Setup', () => {
  assert.deepEqual(installerDefines('0.0.5'), [
    '/DMyAppVersion=0.0.5',
    '/DMyAppVersionNumeric=0.0.5.0',
  ])
})