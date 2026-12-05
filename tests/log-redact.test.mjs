import { test } from 'node:test'
import assert from 'node:assert/strict'
import { redactSensitive } from '../electron/log-redact.js'

test('redacts query tokens and bearer credentials', () => {
  const text = 'url=http://127.0.0.1/?token=secret&x=1 Authorization: Bearer abc.def.ghi'
  const result = redactSensitive(text)
  assert.ok(!result.includes('secret'))
  assert.ok(!result.includes('abc.def.ghi'))
  assert.match(result, /token=\[redacted\]/)
  assert.match(result, /Bearer \[redacted\]/)
})

test('redacts common API key formats and JSON secret fields', () => {
  const text = 'key sk-1234567890abcdef and gho_abcdefghijklmnopqrstuvwxyz0123456789 {"apiKey":"hidden","password":"pw"}'
  const result = redactSensitive(text)
  assert.ok(!result.includes('sk-1234567890abcdef'))
  assert.ok(!result.includes('gho_abcdefghijklmnopqrstuvwxyz0123456789'))
  assert.ok(!result.includes('"hidden"'))
  assert.ok(!result.includes('"pw"'))
  assert.match(result, /sk-\[redacted\]/)
})

test('redacts refresh tokens and secrets in URL paths', () => {
  const text = 'refresh_token=refresh-secret path=https://api.example.com/token/plain-secret/resource api_key=abc'
  const result = redactSensitive(text)
  assert.ok(!result.includes('refresh-secret'))
  assert.ok(!result.includes('plain-secret'))
  assert.ok(!result.includes('api_key=abc'))
  assert.match(result, /refresh_token=\[redacted\]/)
  assert.match(result, /\/token\/\[redacted\]/)
})

test('leaves normal diagnostic text intact', () => {
  const text = 'dsh exited code=0 signal=null rows=42'
  assert.equal(redactSensitive(text), text)
})