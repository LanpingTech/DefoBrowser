import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  OFFICIAL_UPDATE_HOSTS,
  normalizeSha256,
  validateUpdateManifest,
  validateUpdateUrl,
  validateUpdateVersion,
} from '../electron/update-policy.js'

const SHA = 'a'.repeat(64)

test('accepts the official HTTPS update URLs', () => {
  for (const host of OFFICIAL_UPDATE_HOSTS) {
    const result = validateUpdateUrl(`https://${host}/defo/latest.json`)
    assert.equal(result.ok, true)
    assert.equal(new URL(result.url).hostname, host)
  }
})

test('rejects plain HTTP, spoofed hosts, credentials and untrusted ports', () => {
  assert.equal(validateUpdateUrl('http://lanping.tech/defo/latest.json').ok, false)
  assert.equal(validateUpdateUrl('https://lanping.tech.evil.test/defo/latest.json').ok, false)
  assert.equal(validateUpdateUrl('https://notlanping.tech/defo/latest.json').ok, false)
  assert.equal(validateUpdateUrl('https://user:pass@lanping.tech/defo/latest.json').ok, false)
  assert.equal(validateUpdateUrl('https://lanping.tech:8443/defo/latest.json').ok, false)
})

test('allows loopback only when development access is explicit', () => {
  assert.equal(validateUpdateUrl('http://127.0.0.1:1234/latest.json').ok, false)
  const dev = validateUpdateUrl('http://127.0.0.1:1234/latest.json', { allowDevLoopback: true })
  assert.equal(dev.ok, true)
  assert.equal(validateUpdateUrl('http://evil.test/latest.json', { allowDevLoopback: true }).ok, false)
})

test('requires a full 64-character sha256 and rejects prefixed values', () => {
  assert.equal(normalizeSha256(SHA), SHA)
  assert.equal(normalizeSha256(SHA.toUpperCase()), SHA)
  assert.equal(normalizeSha256('sha256:' + SHA), '')
  assert.equal(normalizeSha256('a'.repeat(63)), '')
  assert.equal(normalizeSha256('g'.repeat(64)), '')
})

test('validates versions without allowing path separators', () => {
  assert.equal(validateUpdateVersion('0.0.5'), '0.0.5')
  assert.equal(validateUpdateVersion('0.0.5-beta.1'), '0.0.5-beta.1')
  assert.equal(validateUpdateVersion('0.0.5.1'), '0.0.5.1')
  assert.equal(validateUpdateVersion('../../evil'), '')
  assert.equal(validateUpdateVersion('latest'), '')
})

test('rejects manifests without a valid hash or URL', () => {
  const missing = validateUpdateManifest({ version: '0.0.5', url: 'https://lanping.tech/defo/Defo-Setup-0.0.5.exe' })
  assert.equal(missing.ok, false)
  assert.match(missing.error, /sha256/)
  const badUrl = validateUpdateManifest({ version: '0.0.5', url: 'http://lanping.tech/defo/Defo-Setup-0.0.5.exe', sha256: SHA })
  assert.equal(badUrl.ok, false)
  assert.match(badUrl.error, /HTTPS/)
})

test('normalizes a valid manifest', () => {
  const result = validateUpdateManifest({
    version: '0.0.5',
    url: 'https://lanping.tech/defo/Defo-Setup-0.0.5.exe',
    sha256: SHA.toUpperCase(),
    notes: 'update',
  })
  assert.equal(result.ok, true)
  assert.equal(result.version, '0.0.5')
  assert.equal(result.sha256, SHA)
  assert.match(result.url, /^https:\/\/lanping\.tech\//)
})