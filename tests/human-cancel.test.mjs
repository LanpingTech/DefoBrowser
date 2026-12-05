import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { waitForHumanDecision } from '../platform/index.js'

function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'defo-human-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('human request resolves on done and removes the signal file', async (t) => {
  const dir = tempDir(t)
  writeFileSync(join(dir, 'req-1.done'), 'done')
  const result = await waitForHumanDecision({ dir, id: 'req-1', timeoutMs: 500, pollMs: 5 })
  assert.deepEqual(result, { status: 'done' })
  assert.equal(existsSync(join(dir, 'req-1.done')), false)
})

test('human request rejects with cancellation instead of resuming', async (t) => {
  const dir = tempDir(t)
  writeFileSync(join(dir, 'req-2.cancel'), 'cancel')
  writeFileSync(join(dir, 'req-2.done'), 'done')
  await assert.rejects(
    () => waitForHumanDecision({ dir, id: 'req-2', timeoutMs: 500, pollMs: 5 }),
    /human intervention cancelled/,
  )
  assert.equal(existsSync(join(dir, 'req-2.cancel')), false)
  assert.equal(existsSync(join(dir, 'req-2.done')), false)
})

test('human request times out when no signal appears', async (t) => {
  const dir = tempDir(t)
  await assert.rejects(
    () => waitForHumanDecision({ dir, id: 'req-3', timeoutMs: 60, pollMs: 20 }),
    /human intervention timed out/,
  )
})