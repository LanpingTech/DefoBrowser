import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  KNOWN_PLAN_TOOLS,
  decodePlanFile,
  encodePlanFile,
  planConflictKey,
} from '../electron/plan-portability.js'

const toolkit = {
  type: 'toolkit',
  site: 'shop.example.com',
  name: '下单',
  enabled: true,
  notes: 'QA',
  steps: [
    { tool: 'browser_open', args: { url: 'https://shop.example.com/item' } },
    { tool: 'browser_click', args: { selector: '#buy' } },
  ],
}
const workflow = {
  type: 'workflow',
  site: '',
  name: '每日巡检',
  enabled: true,
  steps: [{ tool: 'browser_snapshot', args: { limit: 20 } }],
}

test('exports and imports toolkit and workflow plans without losing fields', () => {
  const text = encodePlanFile([toolkit, workflow], { appVersion: '0.0.8' })
  const decoded = decodePlanFile(text)
  assert.equal(decoded.appVersion, '0.0.8')
  assert.equal(decoded.plans.length, 2)
  assert.deepEqual(decoded.plans[0], {
    type: 'toolkit',
    site: 'shop.example.com',
    name: '下单',
    enabled: true,
    steps: toolkit.steps,
    notes: 'QA',
  })
  assert.equal(decoded.plans[1].type, 'workflow')
  assert.equal(planConflictKey(decoded.plans[0]), 'toolkit:shop.example.com:下单')
})

test('rejects unknown tools and non-browser tools', () => {
  assert.throws(() => decodePlanFile(JSON.stringify({
    kind: 'defo-plan',
    schemaVersion: 1,
    plans: [{ ...toolkit, steps: [{ tool: 'shell_exec', args: {} }] }],
  })), /未允许的工具/)
  assert.throws(() => decodePlanFile(JSON.stringify({
    kind: 'defo-plan',
    schemaVersion: 1,
    plans: [{ ...toolkit, steps: [{ tool: 'browser_toolkit', args: { action: 'run' } }] }],
  })), /未允许的工具/)
})

test('rejects nested batch steps that escape the allowlist', () => {
  assert.throws(() => decodePlanFile(JSON.stringify({
    kind: 'defo-plan',
    schemaVersion: 1,
    plans: [{
      ...toolkit,
      steps: [{ tool: 'browser_batch', args: { steps: [{ tool: 'browser_execute', args: { script: 'x' } }, { tool: 'shell_exec', args: {} }] } }],
    }],
  })), /未允许的工具/)
})

test('strips approval fields from imported args', () => {
  const decoded = decodePlanFile(JSON.stringify({
    kind: 'defo-plan',
    schemaVersion: 1,
    plans: [{
      ...toolkit,
      steps: [{ tool: 'browser_download', args: { url: 'https://example.com/a', allow: true, approve: true, autoApprove: true, policy: 'allow' } }],
    }],
  }))
  assert.deepEqual(decoded.plans[0].steps[0].args, { url: 'https://example.com/a' })
})

test('rejects malformed files and limits', () => {
  assert.throws(() => decodePlanFile('not json'), /合法 JSON/)
  assert.throws(() => decodePlanFile(JSON.stringify({ kind: 'other', schemaVersion: 1, plans: [toolkit] })), /不是 Defo/)
  assert.throws(() => decodePlanFile(JSON.stringify({ kind: 'defo-plan', schemaVersion: 2, plans: [toolkit] })), /不支持的方案版本/)
  assert.throws(() => decodePlanFile(JSON.stringify({ kind: 'defo-plan', schemaVersion: 1, plans: [] })), /没有方案/)
  assert.equal(KNOWN_PLAN_TOOLS.has('browser_toolkit'), false)
})