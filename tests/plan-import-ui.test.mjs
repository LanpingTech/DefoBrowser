import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(import.meta.dirname, '..')
const read = file => readFileSync(join(ROOT, file), 'utf8')

test('plan export/import is wired through main, preload and rail', () => {
  const main = read('electron/main.js')
  assert.match(main, /plan-portability\.js/)
  assert.match(main, /workbench:plan-export/)
  assert.match(main, /workbench:plan-import-pick/)
  assert.match(main, /workbench:plan-import-apply/)
  assert.match(main, /recordPlanImportAudit/)
  assert.match(main, /sourceWorkflow: '导入方案'/)

  const preload = read('electron/rail-preload.cjs')
  assert.match(preload, /exportPlan: payload/)
  assert.match(preload, /pickPlanImport: \(\)/)
  assert.match(preload, /applyPlanImport: payload/)

  const rail = read('electron/rail.js')
  assert.match(rail, /data-workflow-export/)
  assert.match(rail, /data-site-toolkit-export/)
  assert.match(rail, /showPlanChoice/)
  assert.match(rail, /改名导入/)
  assert.match(rail, /来自导入方案/)

  const html = read('electron/rail.html')
  assert.match(html, /id="workflow-import"/)
  assert.match(html, /id="site-toolkit-import"/)
  assert.match(html, /id="rail-modal-extra"/)
})