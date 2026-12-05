import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  actionCategory,
  authorizeToolCall,
  toolCategories,
} from '../electron/agent-server.js'

function fakeState(overrides = {}) {
  return {
    label: 'test-space',
    session: {},
    provider: {
      listTabs: async () => [{ url: 'https://shop.example.com/item', active: true }],
    },
    onAuthorize: async () => 'ask',
    onApproval: async () => true,
    ...overrides,
  }
}

test('classifies script-capable tools as execute', () => {
  assert.equal(actionCategory('browser_execute'), 'execute')
  assert.equal(actionCategory('browser_workflow'), 'execute')
  assert.equal(actionCategory('browser_handoff'), 'interact')
  assert.equal(actionCategory('browser_ai_query'), 'read')
  assert.deepEqual(toolCategories('browser_assert', { expression: 'document.title' }), ['execute'])
  assert.deepEqual(toolCategories('browser_assert', { selector: '#title' }), ['read'])
  assert.deepEqual(toolCategories('browser_wait_for', { kind: 'function', expression: 'true' }), ['execute'])
  assert.deepEqual(toolCategories('browser_wait_for', { selector: '#done' }), ['read'])
  assert.deepEqual(toolCategories('browser_batch', {
    steps: [
      { tool: 'browser_execute', args: { script: 'return 1' } },
      { tool: 'browser_assert', args: { selector: '#title' } },
      { tool: 'browser_upload_file' },
    ],
  }), ['execute', 'read', 'upload'])
})

test('executing a page script goes through onAuthorize and onApproval', async () => {
  const authorized = []
  const approvals = []
  const meta = {}
  const state = fakeState({
    onAuthorize: async (info) => { authorized.push(info); return 'ask' },
    onApproval: async (info) => { approvals.push(info); return true },
  })
  const result = await authorizeToolCall(state, 'browser_assert', { expression: 'document.title' }, meta)
  assert.equal(result.decision, 'ask')
  assert.equal(authorized[0].category, 'execute')
  assert.equal(authorized[0].site, 'shop.example.com')
  assert.equal(approvals.length, 1)
  assert.equal(approvals[0].category, 'execute')
  assert.equal(meta.site, 'shop.example.com')
  assert.equal(meta.category, 'execute')
  assert.equal(meta.policy, 'ask-allowed')
})

test('blocked or denied execute operations never run', async () => {
  const blocked = fakeState({ onAuthorize: async () => 'block' })
  await assert.rejects(
    authorizeToolCall(blocked, 'browser_wait_for', { expression: 'true' }),
    /站点策略禁止/,
  )

  const denied = fakeState({ onApproval: async () => false })
  await assert.rejects(
    authorizeToolCall(denied, 'browser_assert', { expression: 'true' }),
    /用户拒绝/,
  )
})

test('hard confirmation cannot be bypassed by an allow policy', async () => {
  const approvals = []
  const state = fakeState({
    onAuthorize: async () => 'allow',
    onApproval: async (info) => { approvals.push(info); return true },
  })
  const result = await authorizeToolCall(state, 'browser_execute', { script: 'return 1' })
  assert.equal(result.decision, 'ask')
  assert.equal(approvals.length, 1)
  assert.equal(approvals[0].hardConfirm, true)
  assert.match(approvals[0].summary, /执行脚本/)
})

test('sensitive click labels require confirmation even when interaction is allowed', async () => {
  const approvals = []
  const state = fakeState({
    onAuthorize: async () => 'allow',
    onApproval: async (info) => { approvals.push(info); return true },
    lastSnapshot: {
      elements: [{ ref: 2, label: '提交订单' }],
    },
  })
  const result = await authorizeToolCall(state, 'browser_click_ref', { snapshotId: 's1', ref: 2 })
  assert.equal(result.decision, 'ask')
  assert.equal(approvals.length, 1)
  assert.equal(approvals[0].hardConfirm, true)
  assert.match(approvals[0].reason, /敏感页面操作/)
})

test('an ask decision fails closed without an approval channel', async () => {
  const state = fakeState({ onApproval: undefined })
  await assert.rejects(
    authorizeToolCall(state, 'browser_execute', { script: 'return 1' }),
    /审批通道不可用/,
  )
})

test('handoff remains an interact operation', async () => {
  const authorized = []
  const state = fakeState({ onAuthorize: async (info) => { authorized.push(info); return 'allow' } })
  const result = await authorizeToolCall(state, 'browser_handoff', { state: 'human' })
  assert.equal(result.decision, 'allow')
  assert.equal(authorized[0].category, 'interact')
})