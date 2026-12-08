import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(import.meta.dirname, '..')
const read = file => readFileSync(join(ROOT, file), 'utf8')

test('the pinpoint view shows a screenshot and returns a page point', () => {
  const html = read('electron/pinpoint.html')
  assert.match(html, /id="shot"/)
  assert.match(html, /id="marker"/)
  assert.match(html, /id="confirm"/)
  const js = read('electron/pinpoint.js')
  assert.match(js, /viewport.*width/)
  assert.match(js, /shot\.naturalWidth/)
  assert.match(js, /window\.pinpoint\.reply\(id, \{ accepted: true, point: chosen \}\)/)
  const preload = read('electron/pinpoint-preload.cjs')
  assert.match(preload, /workbench:pinpoint-reply/)
})

test('the main process shows a pinpoint view only for interactive runs', () => {
  const main = read('electron/main.js')
  assert.match(main, /PINPOINT_HTML/)
  assert.match(main, /async function requestPinpoint/)
  assert.match(main, /DEFO_AGENT_AUTO_APPROVE === '1'\) return null/)
  assert.match(main, /workbench:pinpoint-reply/)
  assert.match(main, /onPinpoint: \(payload\) => requestPinpoint\(payload\)/)
  assert.match(main, /action: 'pinpoint'/)
})

test('the agent falls back to a human pinpoint and caches the result', () => {
  const server = read('electron/agent-server.js')
  assert.match(server, /async function pinpointFallback/)
  assert.match(server, /state\.onPinpoint/)
  assert.match(server, /截图：/)
  assert.match(server, /selectorCache\.set\(site, key, \{/)
  assert.match(server, /point: \{ x: Number\(point\.x\), y: Number\(point\.y\) \}/)
  assert.match(server, /目标位于 iframe 内/)
  const cache = read('electron/selector-cache.js')
  assert.match(cache, /record\.point/)
})

test('the rail labels pinpoint entries and exports the source', () => {
  const rail = read('electron/rail.js')
  assert.match(rail, /entry\.pinpoint\.source === 'model' \? '模型指认' : '人工指认'/)
  assert.match(rail, /entry\.pinpoint/)
  const filter = read('electron/audit-filter.js')
  assert.match(filter, /entry\.pinpoint\.source === 'model' \? '模型' : '人工'/)
})