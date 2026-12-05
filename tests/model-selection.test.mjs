import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  EMPTY_MODEL_CATALOG_MESSAGE,
  SessionModelStore,
  describeModelCatalog,
  hasModel,
  modelSelectionValue,
  normalizeModelCatalog,
  normalizeModelSelection,
  parseModelSelectionValue,
  resolveModelSelection,
} from '../electron/model-selection.js'

function tempFile(t) {
  const dir = mkdtempSync(join(tmpdir(), 'defo-model-selection-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return join(dir, 'session-models.json')
}

const CATALOG = normalizeModelCatalog({
  default: { provider: 'deepseek', model: 'deepseek-chat' },
  groups: [
    {
      id: 'deepseek',
      name: 'DeepSeek',
      models: [
        { id: 'deepseek-chat', name: 'DeepSeek Chat' },
        { id: 'deepseek-reasoner', name: 'DeepSeek Reasoner' },
      ],
    },
    {
      id: 'local',
      name: '本地模型',
      models: [{ id: 'qwen3:8b', name: 'Qwen3 8B' }],
    },
  ],
  failures: [{ id: 'broken', name: 'Broken', message: '无密钥' }],
})

test('normalizes catalog groups, dedupes models and keeps failures', () => {
  const catalog = normalizeModelCatalog({
    default: { provider: 'a', model: 'm1' },
    groups: [
      { id: 'a', name: 'A', models: [{ id: 'm1' }, { id: 'm1' }, { id: '' }] },
      { id: 'a', name: 'dup', models: [{ id: 'm2' }] },
      { id: '', models: [{ id: 'x' }] },
      { id: 'empty', models: [] },
      { id: 'b', models: [{ id: 'm3', name: 'M3' }] },
    ],
    failures: [{ id: 'f', message: 'x' }, { id: '' }],
  })
  assert.deepEqual(catalog.groups.map(group => group.id), ['a', 'b'])
  assert.deepEqual(catalog.groups[0].models, [{ id: 'm1', name: 'm1' }])
  assert.deepEqual(catalog.groups[1].models, [{ id: 'm3', name: 'M3' }])
  assert.deepEqual(catalog.defaultSelection, { provider: 'a', model: 'm1' })
  assert.deepEqual(catalog.failures, [{ id: 'f', name: 'f', message: 'x' }])
  assert.equal(catalog.empty, false)
})

test('resolves saved selection, then default, then first model, then none', () => {
  assert.deepEqual(
    resolveModelSelection(CATALOG, { provider: 'local', model: 'qwen3:8b' }),
    { selection: { provider: 'local', model: 'qwen3:8b' }, source: 'saved' },
  )
  assert.deepEqual(
    resolveModelSelection(CATALOG, { provider: 'local', model: 'removed' }),
    { selection: { provider: 'deepseek', model: 'deepseek-chat' }, source: 'default' },
  )
  const withoutDefault = { ...CATALOG, defaultSelection: undefined }
  assert.deepEqual(
    resolveModelSelection(withoutDefault, { provider: 'nope', model: 'nope' }),
    { selection: { provider: 'deepseek', model: 'deepseek-chat' }, source: 'first' },
  )
  assert.deepEqual(resolveModelSelection({ groups: [], failures: [], empty: true }), {
    selection: undefined,
    source: 'none',
  })
})

test('validates selections and encodes select values', () => {
  assert.equal(hasModel(CATALOG, { provider: 'deepseek', model: 'deepseek-reasoner' }), true)
  assert.equal(hasModel(CATALOG, { provider: 'deepseek', model: 'missing' }), false)
  assert.equal(hasModel(CATALOG, undefined), false)
  assert.equal(normalizeModelSelection({ provider: '  ', model: 'x' }), undefined)

  const value = modelSelectionValue({ provider: 'local', model: 'qwen3:8b' })
  assert.deepEqual(parseModelSelectionValue(value), { provider: 'local', model: 'qwen3:8b' })
  assert.equal(parseModelSelectionValue('not json'), undefined)
  assert.equal(parseModelSelectionValue('["only"]'), undefined)
  assert.equal(modelSelectionValue(undefined), '')
})

test('describes empty and partially failing catalogs', () => {
  assert.equal(describeModelCatalog(normalizeModelCatalog({})), EMPTY_MODEL_CATALOG_MESSAGE)
  assert.equal(
    describeModelCatalog(normalizeModelCatalog({ groups: [{ id: 'a', models: [] }] })),
    EMPTY_MODEL_CATALOG_MESSAGE,
  )
  assert.match(
    describeModelCatalog(normalizeModelCatalog({
      groups: [{ id: 'a', models: [{ id: 'm' }] }],
      failures: [{ id: 'b', name: 'B', message: 'x' }],
    })),
    /1 个提供商不可用：B/,
  )
  assert.match(describeModelCatalog(CATALOG), /1 个提供商不可用：Broken/)
})

test('persists per-session selections and ignores corrupt files', (t) => {
  const file = tempFile(t)
  const store = new SessionModelStore(file)
  assert.equal(store.get('s1'), undefined)
  assert.deepEqual(store.set('s1', { provider: 'local', model: 'qwen3:8b' }), {
    provider: 'local',
    model: 'qwen3:8b',
  })
  assert.equal(store.set('', { provider: 'a', model: 'b' }), undefined)
  assert.equal(store.set('s2', { provider: 'a' }), undefined)

  const reopened = new SessionModelStore(file)
  assert.deepEqual(reopened.get('s1'), { provider: 'local', model: 'qwen3:8b' })
  assert.equal(reopened.get('s2'), undefined)

  assert.equal(reopened.remove('s1'), true)
  assert.equal(reopened.remove('s1'), false)
  assert.equal(new SessionModelStore(file).get('s1'), undefined)

  writeFileSync(file, '{broken')
  assert.deepEqual(new SessionModelStore(file).get('s1'), undefined)
})