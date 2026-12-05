import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hardConfirmAction } from '../electron/hard-confirm.js'

test('always requires confirmation for scripts, downloads and uploads', () => {
  assert.equal(hardConfirmAction('browser_execute', { script: 'return 1' }, ['execute']).required, true)
  assert.equal(hardConfirmAction('browser_batch', { steps: [{ tool: 'browser_execute', args: { script: '1' } }] }, []).required, true)
  assert.equal(hardConfirmAction('browser_download', { url: 'https://example.com/a' }, ['download']).required, true)
  assert.equal(hardConfirmAction('browser_upload_file', { filePath: 'a.txt' }, ['upload']).required, true)
})

test('detects sensitive click labels and text but leaves normal clicks alone', () => {
  assert.equal(hardConfirmAction('browser_click_ref', { ref: 1 }, ['interact'], '提交订单').required, true)
  assert.equal(hardConfirmAction('browser_click', { text: '立即支付' }, ['interact']).required, true)
  assert.equal(hardConfirmAction('browser_click', { selector: '#more' }, ['interact']).required, false)
  assert.equal(hardConfirmAction('browser_handoff', { state: 'human' }, ['interact']).required, false)
})

test('requires confirmation for a batch containing a sensitive step', () => {
  const result = hardConfirmAction('browser_batch', {
    steps: [
      { tool: 'browser_click', args: { text: '正常按钮' } },
      { tool: 'browser_click', args: { text: '删除账户' } },
    ],
  }, [])
  assert.equal(result.required, true)
  assert.match(result.reason, /敏感页面操作/)
})