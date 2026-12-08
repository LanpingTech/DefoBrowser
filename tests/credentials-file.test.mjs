import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseCredentialRefs, readCredentialRef } from '../electron/credentials-file.js'

test('parses plain, quoted and commented refs only', () => {
  const refs = parseCredentialRefs([
    'version: 1',
    'refs:',
    '  DEEPSEEK_API_KEY: sk-plain',
    '  OPENAI_API_KEY: "sk-quoted"',
    "  ANTHROPIC_API_KEY: 'sk-single''quote'",
    '  COMMENTED: value # trailing comment',
    '  # SKIPPED: nope',
    'records:',
    '  llm-pi-ai/openai:',
    '    kind: api-key',
  ].join('\n'))
  assert.deepEqual(refs, {
    DEEPSEEK_API_KEY: 'sk-plain',
    OPENAI_API_KEY: 'sk-quoted',
    ANTHROPIC_API_KEY: "sk-single'quote",
    COMMENTED: 'value',
  })
})

test('parses block scalar values', () => {
  const refs = parseCredentialRefs([
    'refs:',
    '  MULTI_LINE: |',
    '    line-one',
    '    line-two',
    '  FOLDED: >',
    '    folded one',
    '    folded two',
    'records: {}',
  ].join('\n'))
  assert.equal(refs.MULTI_LINE, 'line-one\nline-two')
  assert.equal(refs.FOLDED, 'folded one folded two')
})

test('reads the store value first and falls back to the environment', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-credentials-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, '.credentials.yaml')
  writeFileSync(file, 'refs:\n  VISION_KEY: stored-key\n')
  assert.equal(readCredentialRef({ file, ref: 'VISION_KEY', env: { VISION_KEY: 'env-key' } }), 'stored-key')
  assert.equal(readCredentialRef({ file, ref: 'OTHER_KEY', env: { OTHER_KEY: 'env-key' } }), 'env-key')
  assert.equal(readCredentialRef({ file, ref: 'MISSING', env: {} }), '')
})

test('missing or corrupt files fall back without throwing', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-credentials-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, '.credentials.yaml')
  writeFileSync(file, 'refs: [not-a-map]\n')
  assert.equal(readCredentialRef({ file, ref: 'KEY', env: { KEY: 'fallback' } }), 'fallback')
  assert.equal(readCredentialRef({ file: join(dir, 'nope.yaml'), ref: 'KEY', env: {} }), '')
})