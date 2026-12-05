import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  MODEL_PRESETS,
  findModelPreset,
  isModelPresetId,
  listModelPresets,
  presetModelExists,
  presetToProvider,
} from '../electron/model-presets.js'

test('ships the presets the plan requires', () => {
  const ids = MODEL_PRESETS.map(preset => preset.id)
  for (const id of ['openai', 'anthropic', 'gemini', 'deepseek', 'ollama']) {
    assert.ok(ids.includes(id), `缺少预设：${id}`)
  }
})

test('every preset has a usable provider shape', () => {
  for (const preset of MODEL_PRESETS) {
    assert.ok(preset.label, `${preset.id} 缺少显示名`)
    assert.ok(preset.api, `${preset.id} 缺少协议`)
    assert.match(preset.baseURL, /^https?:\/\//, `${preset.id} 的 Base URL 不合法`)
    assert.ok(preset.keyHint, `${preset.id} 缺少密钥提示`)
    assert.ok(preset.note, `${preset.id} 缺少说明`)
    if (!preset.local) assert.ok(preset.models.length > 0, `${preset.id} 远端预设必须带模型`)
  }
})

test('local presets are marked local and do not require a key', () => {
  const local = MODEL_PRESETS.filter(preset => preset.local)
  assert.ok(local.length >= 2)
  for (const preset of local) {
    const provider = presetToProvider(preset.id)
    assert.equal(provider.needsKey, false)
    assert.match(provider.baseURL, /^http:\/\/127\.0\.0\.1:/)
  }
  const remote = presetToProvider('deepseek')
  assert.equal(remote.needsKey, true)
})

test('maps a preset into a provider configuration', () => {
  const provider = presetToProvider('deepseek')
  assert.equal(provider.route, 'deepseek')
  assert.equal(provider.displayName, 'DeepSeek')
  assert.equal(provider.api, 'openai-completions')
  assert.equal(provider.baseURL, 'https://api.deepseek.com/v1')
  assert.deepEqual(provider.models.map(model => model.id), ['deepseek-chat', 'deepseek-reasoner'])
})

test('discovered models override the preset model list', () => {
  const provider = presetToProvider('ollama', { models: ['qwen2.5:7b', { id: 'llama3.1:8b', name: 'Llama' }] })
  assert.deepEqual(provider.models, [
    { id: 'qwen2.5:7b', name: 'qwen2.5:7b' },
    { id: 'llama3.1:8b', name: 'Llama' },
  ])
})

test('rejects an unknown preset', () => {
  assert.equal(isModelPresetId('nope'), false)
  assert.equal(isModelPresetId('deepseek'), true)
  assert.equal(findModelPreset('nope'), undefined)
  assert.throws(() => presetToProvider('nope'), /未知的模型预设/)
})

test('lists presets for the UI without leaking anything sensitive', () => {
  const list = listModelPresets()
  assert.equal(list.length, MODEL_PRESETS.length)
  const json = JSON.stringify(list)
  assert.equal(json.includes('apiKey'), false)
  assert.ok(list.every(preset => typeof preset.label === 'string'))
})

test('knows which preset models still exist', () => {
  assert.equal(presetModelExists('ollama', 'qwen2.5:7b'), true)
  assert.equal(presetModelExists('ollama', 'not-installed'), false)
})
