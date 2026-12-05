import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  discoverLocalModels,
  isLoopbackURL,
  mergeDiscoveredModels,
  normalizeLocalModels,
} from '../electron/local-model-discovery.js'
import { listModelPresets } from '../electron/model-presets.js'

function jsonResponse(payload, ok = true, status = 200) {
  return {
    ok,
    status,
    json: async () => payload,
    text: async () => JSON.stringify(payload),
  }
}

test('only probes loopback addresses', () => {
  assert.equal(isLoopbackURL('http://127.0.0.1:11434/v1/models'), true)
  assert.equal(isLoopbackURL('http://localhost:1234/v1/models'), true)
  assert.equal(isLoopbackURL('https://api.openai.com/v1/models'), false)
  assert.equal(isLoopbackURL('file:///c:/tmp'), false)
  assert.equal(isLoopbackURL(''), false)
})

test('normalizes OpenAI-style and Ollama-style model lists', () => {
  assert.deepEqual(normalizeLocalModels({ data: [{ id: 'qwen2.5:7b' }] }), [{ id: 'qwen2.5:7b', name: 'qwen2.5:7b' }])
  assert.deepEqual(normalizeLocalModels({ models: [{ name: 'llama3.1:8b' }] }), [{ id: 'llama3.1:8b', name: 'llama3.1:8b' }])
  assert.deepEqual(normalizeLocalModels({}), [])
  assert.deepEqual(normalizeLocalModels(null), [])
})

test('detects a running Ollama and lists its models', async () => {
  const seen = []
  const fetchImpl = async (url) => {
    seen.push(url)
    if (url.includes('11434/v1/models')) return jsonResponse({ data: [{ id: 'qwen2.5:7b' }] })
    return jsonResponse({}, false, 404)
  }
  const result = await discoverLocalModels({ fetchImpl })
  const ollama = result.targets.find(item => item.id === 'ollama')
  assert.equal(ollama.available, true)
  assert.deepEqual(ollama.models, [{ id: 'qwen2.5:7b', name: 'qwen2.5:7b' }])
  assert.equal(result.anyAvailable, true)
  assert.ok(seen.every(url => url.includes('127.0.0.1')))
})

test('reports a missing local service instead of throwing', async () => {
  const fetchImpl = async () => { throw new Error('fetch failed') }
  const result = await discoverLocalModels({ fetchImpl })
  assert.equal(result.anyAvailable, false)
  for (const target of result.targets) {
    assert.equal(target.available, false)
    assert.ok(target.error)
    assert.deepEqual(target.models, [])
  }
})

test('a reachable service with no models is still available', async () => {
  const fetchImpl = async () => jsonResponse({ data: [] })
  const result = await discoverLocalModels({ fetchImpl })
  assert.equal(result.anyAvailable, true)
  assert.deepEqual(result.targets[0].models, [])
})

test('merges discovered models into the preset list', () => {
  const presets = listModelPresets()
  const merged = mergeDiscoveredModels(presets, {
    targets: [
      { id: 'ollama', label: 'Ollama', provider: 'http://127.0.0.1:11434', available: true, models: [{ id: 'qwen3:8b', name: 'Qwen3' }] },
      { id: 'lmstudio', label: 'LM Studio', provider: 'http://127.0.0.1:1234', available: false, models: [] },
    ],
  })
  const ollama = merged.find(preset => preset.id === 'ollama')
  assert.equal(ollama.available, true)
  assert.deepEqual(ollama.models, [{ id: 'qwen3:8b', name: 'Qwen3' }])
  const lmstudio = merged.find(preset => preset.id === 'lmstudio')
  assert.equal(lmstudio.available, false)
})

test('discovery works without a fetch implementation', async () => {
  const result = await discoverLocalModels({ fetchImpl: null })
  assert.deepEqual(result.targets, [])
  assert.equal(result.anyAvailable, false)
})
