import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  VISION_PINPOINT_PROMPT,
  buildVisionRequest,
  extractVisionText,
  parseVisionPoint,
  suggestPoint,
} from '../electron/model-pinpoint.js'

const IMAGE = 'data:image/png;base64,iVBORw0KGgo='

test('builds OpenAI-compatible vision requests with the image and key', () => {
  const request = buildVisionRequest({
    protocol: 'openai-completions',
    baseURL: 'https://api.example.com/v1/',
    model: 'vision-model',
    apiKey: 'sk-test',
    image: IMAGE,
    tool: 'browser_click',
    locator: { text: '购买' },
    reason: 'not found',
    viewport: { width: 800, height: 600 },
  })
  assert.equal(request.url, 'https://api.example.com/v1/chat/completions')
  assert.equal(request.headers.authorization, 'Bearer sk-test')
  assert.equal(request.body.model, 'vision-model')
  assert.match(JSON.stringify(request.body), /image_url/)
  assert.match(JSON.stringify(request.body), new RegExp(VISION_PINPOINT_PROMPT.slice(0, 20)))
})

test('builds Anthropic, Responses and Google request shapes', () => {
  const anthropic = buildVisionRequest({
    protocol: 'anthropic-messages',
    baseURL: 'https://api.anthropic.com/v1',
    model: 'claude',
    apiKey: 'key-1',
    image: IMAGE,
    viewport: { width: 1, height: 1 },
  })
  assert.equal(anthropic.url, 'https://api.anthropic.com/v1/messages')
  assert.equal(anthropic.headers['x-api-key'], 'key-1')
  assert.equal(anthropic.body.messages[0].content[0].source.media_type, 'image/png')

  const responses = buildVisionRequest({
    protocol: 'openai-responses',
    baseURL: 'https://api.example.com/v1',
    model: 'gpt',
    apiKey: 'k',
    image: IMAGE,
    viewport: { width: 1, height: 1 },
  })
  assert.equal(responses.url, 'https://api.example.com/v1/responses')
  assert.match(JSON.stringify(responses.body), /input_image/)

  const google = buildVisionRequest({
    protocol: 'google-generative-ai',
    baseURL: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-vision',
    apiKey: 'a b',
    image: IMAGE,
    viewport: { width: 1, height: 1 },
  })
  assert.match(google.url, /models\/gemini-vision:generateContent\?key=a%20b$/)
  assert.equal(google.body.contents[0].parts[1].inline_data.mime_type, 'image/png')
})

test('rejects unknown protocols and invalid images', () => {
  assert.throws(() => buildVisionRequest({
    protocol: 'unknown',
    baseURL: 'https://example.com',
    model: 'm',
    image: IMAGE,
  }), /不支持/)
  assert.throws(() => buildVisionRequest({
    protocol: 'openai-completions',
    baseURL: 'https://example.com',
    model: 'm',
    image: 'not-an-image',
  }), /截图/)
})

test('extracts text from each protocol response', () => {
  assert.equal(extractVisionText('openai-completions', {
    choices: [{ message: { content: [{ type: 'text', text: '{"x":1,"y":2}' }] } }],
  }), '{"x":1,"y":2}')
  assert.equal(extractVisionText('openai-responses', { output_text: '{"x":1}' }), '{"x":1}')
  assert.equal(extractVisionText('anthropic-messages', {
    content: [{ type: 'text', text: 'a' }, { type: 'tool_use' }, { type: 'text', text: 'b' }],
  }), 'a\nb')
  assert.equal(extractVisionText('google-generative-ai', {
    candidates: [{ content: { parts: [{ text: '{"x":3,"y":4}' }] } }],
  }), '{"x":3,"y":4}')
})

test('parses coordinates from fenced or nested JSON and clamps confidence', () => {
  assert.deepEqual(parseVisionPoint('```json\n{"x":10,"y":20,"confidence":1.4}\n```', { width: 100, height: 200 }), {
    x: 10,
    y: 20,
    confidence: 1,
  })
  assert.deepEqual(parseVisionPoint('{"point":{"x":"5","y":"6"}}', { width: 100, height: 100 }), {
    x: 5,
    y: 6,
    confidence: 0.5,
  })
  assert.equal(parseVisionPoint('{"x":-1,"y":2}', { width: 100, height: 100 }), null)
  assert.equal(parseVisionPoint('{"x":101,"y":2}', { width: 100, height: 100 }), null)
  assert.equal(parseVisionPoint('no json', { width: 100, height: 100 }), null)
})

test('suggestPoint posts and returns a point, or a short error', async () => {
  const requests = []
  const ok = await suggestPoint({
    protocol: 'openai-completions',
    baseURL: 'https://api.example.com/v1',
    model: 'vision',
    apiKey: 'sk-secret',
    image: IMAGE,
    viewport: { width: 100, height: 100 },
    fetchImpl: async (url, init) => {
      requests.push({ url, init })
      return { ok: true, json: async () => ({ choices: [{ message: { content: '{"x":12,"y":34,"confidence":0.8}' } }] }) }
    },
  })
  assert.equal(requests.length, 1)
  assert.equal(ok.ok, true)
  assert.deepEqual(ok.point, { x: 12, y: 34, confidence: 0.8 })

  const failed = await suggestPoint({
    protocol: 'openai-completions',
    baseURL: 'https://api.example.com/v1',
    model: 'vision',
    image: IMAGE,
    viewport: { width: 100, height: 100 },
    fetchImpl: async () => ({ ok: false, status: 401 }),
  })
  assert.equal(failed.ok, false)
  assert.match(failed.error, /HTTP 401/)
  assert.doesNotMatch(failed.error, /sk-secret/)
})