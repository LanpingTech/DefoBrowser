import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { UiSettingsStore } from '../electron/ui-settings.js'

test('defaults both UI switches to on', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-ui-settings-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const store = new UiSettingsStore(join(dir, 'ui-settings.json'))
  assert.deepEqual(store.get(), { selectionEntry: true, aiPanel: true, railVisible: true, verticalTabs: false, deepIndex: false, modelPinpoint: false })
})

test('persists UI switches and ignores unknown values', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-ui-settings-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'ui-settings.json')
  const store = new UiSettingsStore(file)
  store.set('selectionEntry', false)
  store.set('aiPanel', false)
  store.set('railVisible', false)
  store.set('verticalTabs', true)
  store.set('modelPinpoint', true)
  store.set('unknown', false)
  store.set('aiPanel', 'no')
  const reloaded = new UiSettingsStore(file)
  assert.deepEqual(reloaded.get(), { selectionEntry: false, aiPanel: false, railVisible: false, verticalTabs: true, deepIndex: false, modelPinpoint: true })
})