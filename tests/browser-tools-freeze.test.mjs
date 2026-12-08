import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { KNOWN_PLAN_TOOLS } from '../electron/plan-portability.js'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const server = readFileSync(join(ROOT, 'electron', 'agent-server.js'), 'utf8')
const doc = readFileSync(join(ROOT, 'docs', 'browser-tools-freeze.md'), 'utf8')
const names = new Set([...server.matchAll(/case '([^']+)':/g)].map(match => match[1]).filter(name => name.startsWith('browser_')))
names.add('browser_close_space')

test('the 1.0 freeze list covers every server browser tool', () => {
  const missing = [...names].filter(name => !doc.includes(name))
  assert.deepEqual(missing, [])
})

test('every importable plan tool is frozen', () => {
  const missing = [...KNOWN_PLAN_TOOLS].filter(name => !names.has(name))
  assert.deepEqual(missing, [])
})

test('the freeze list records the no-new-tools rule', () => {
  assert.match(doc, /不再新增、改名或删除/)
  assert.match(doc, /1\.0/)
})