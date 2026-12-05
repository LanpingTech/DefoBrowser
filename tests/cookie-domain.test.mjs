import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cookieHostMatches } from '../scripts/cookie-domain.mjs'

test('matches exact hosts and forward subdomains only', () => {
  assert.equal(cookieHostMatches('1688.com', '1688.com'), true)
  assert.equal(cookieHostMatches('s.1688.com', '1688.com'), true)
  assert.equal(cookieHostMatches('.login.1688.com', '1688.com'), true)
  assert.equal(cookieHostMatches('1688.com', 's.1688.com'), false)
  assert.equal(cookieHostMatches('not1688.com', '1688.com'), false)
  assert.equal(cookieHostMatches('1688.com.evil.test', '1688.com'), false)
})