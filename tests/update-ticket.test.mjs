import { test } from 'node:test'
import assert from 'node:assert/strict'
import { consumeUpdateTicket, createUpdateTicket, matchUpdateTicket } from '../electron/update-ticket.js'

const manifest = {
  version: '0.0.5',
  url: 'https://lanping.tech/defo/Defo-Setup-0.0.5.exe',
  sha256: 'a'.repeat(64),
}

test('binds an install request to the manifest returned by check-update', () => {
  const ticket = createUpdateTicket(manifest, { nonce: 'nonce-1', now: 1000 })
  assert.equal(matchUpdateTicket(ticket, {
    nonce: 'nonce-1',
    version: manifest.version,
    url: manifest.url,
    sha256: manifest.sha256,
  }, { now: 2000 }), true)
})

test('rejects forged URL, hash, version or nonce', () => {
  const ticket = createUpdateTicket(manifest, { nonce: 'nonce-1', now: 1000 })
  const base = { nonce: 'nonce-1', version: manifest.version, url: manifest.url, sha256: manifest.sha256 }
  assert.equal(matchUpdateTicket(ticket, { ...base, nonce: 'other' }, { now: 2000 }), false)
  assert.equal(matchUpdateTicket(ticket, { ...base, version: '0.0.4' }, { now: 2000 }), false)
  assert.equal(matchUpdateTicket(ticket, { ...base, url: 'https://lanping.tech/defo/evil.exe' }, { now: 2000 }), false)
  assert.equal(matchUpdateTicket(ticket, { ...base, sha256: 'b'.repeat(64) }, { now: 2000 }), false)
})

test('consumes a ticket exactly once', () => {
  let ticket = createUpdateTicket(manifest, { nonce: 'nonce-1', now: 1000 })
  const input = { nonce: 'nonce-1', version: manifest.version, url: manifest.url, sha256: manifest.sha256 }
  let result = consumeUpdateTicket(ticket, input, { now: 2000 })
  assert.equal(result.ok, true)
  ticket = result.ticket
  result = consumeUpdateTicket(ticket, input, { now: 2000 })
  assert.equal(result.ok, false)
})

test('rejects expired tickets', () => {
  const ticket = createUpdateTicket(manifest, { nonce: 'nonce-1', now: 1000 })
  assert.equal(matchUpdateTicket(ticket, {
    nonce: 'nonce-1',
    version: manifest.version,
    url: manifest.url,
    sha256: manifest.sha256,
  }, { now: 1000 + 10 * 60 * 1000 + 1 }), false)
})