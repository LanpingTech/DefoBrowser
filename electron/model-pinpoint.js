const MAX_IMAGE_BYTES = 8 * 1024 * 1024

export const VISION_PINPOINT_PROMPT = [
  'You are helping a browser automation agent locate one target element in a screenshot.',
  'Only identify the element; never decide whether clicking is allowed.',
  'Reply with one JSON object only: {"x":<number>,"y":<number>,"confidence":<0..1>}.',
  'Coordinates must be CSS pixels in the viewport coordinate space, with the origin at the top-left.',
].join(' ')

function trimBaseURL(value) {
  return String(value ?? '').trim().replace(/\/+$/, '')
}

function splitDataUrl(dataUrl) {
  const match = /^data:([^;,]+);base64,(.+)$/s.exec(String(dataUrl ?? ''))
  if (!match) throw new Error('截图不是有效的 base64 图片')
  const mimeType = match[1]
  if (!/^image\//i.test(mimeType)) throw new Error('截图不是图片')
  const base64 = match[2]
  if (Buffer.byteLength(base64, 'base64') > MAX_IMAGE_BYTES) throw new Error('截图过大')
  return { mimeType, base64 }
}

function targetDescription({ tool, locator, reason, target }) {
  const bits = [`Operation: ${String(tool || 'browser_click')}`]
  if (target) bits.push(`Target: ${String(target).slice(0, 300)}`)
  if (locator && typeof locator === 'object') {
    bits.push(`Locator: ${JSON.stringify(locator).slice(0, 600)}`)
  }
  if (reason) bits.push(`Why it failed: ${String(reason).slice(0, 400)}`)
  bits.push('Find the single most likely actionable element.')
  return bits.join('\n')
}

export function buildVisionRequest({ protocol, baseURL, model, apiKey, image, tool, locator, reason, target, viewport }) {
  const base = trimBaseURL(baseURL)
  if (!base) throw new Error('视觉模型没有配置 Base URL')
  const id = String(model ?? '').trim()
  if (!id) throw new Error('视觉模型缺少模型 ID')
  const text = [
    VISION_PINPOINT_PROMPT,
    `Viewport: ${Number(viewport?.width) || 0} x ${Number(viewport?.height) || 0}`,
    targetDescription({ tool, locator, reason, target }),
  ].join('\n\n')
  const { mimeType, base64 } = splitDataUrl(image)
  const key = String(apiKey ?? '').trim()
  if (protocol === 'openai-completions') {
    return {
      url: `${base}/chat/completions`,
      headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) },
      body: {
        model: id,
        temperature: 0,
        messages: [{
          role: 'user',
          content: [
            { type: 'text', text },
            { type: 'image_url', image_url: { url: image } },
          ],
        }],
      },
    }
  }
  if (protocol === 'openai-responses') {
    return {
      url: `${base}/responses`,
      headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) },
      body: {
        model: id,
        temperature: 0,
        max_output_tokens: 800,
        input: [{
          role: 'user',
          content: [
            { type: 'input_text', text },
            { type: 'input_image', image_url: image },
          ],
        }],
      },
    }
  }
  if (protocol === 'anthropic-messages') {
    return {
      url: `${/\/v1$/i.test(base) ? base : `${base}/v1`}/messages`,
      headers: {
        'content-type': 'application/json',
        'anthropic-version': '2023-06-01',
        'x-api-key': key,
      },
      body: {
        model: id,
        max_tokens: 2000,
        temperature: 0,
        messages: [{
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: mimeType, data: base64 } },
            { type: 'text', text },
          ],
        }],
      },
    }
  }
  if (protocol === 'google-generative-ai') {
    return {
      url: `${/\/v1beta$/i.test(base) ? base : `${base}/v1beta`}/models/${encodeURIComponent(id)}:generateContent?key=${encodeURIComponent(key)}`,
      headers: { 'content-type': 'application/json' },
      body: {
        contents: [{ role: 'user', parts: [{ text }, { inline_data: { mime_type: mimeType, data: base64 } }] }],
        generationConfig: { temperature: 0, maxOutputTokens: 800 },
      },
    }
  }
  throw new Error(`不支持视觉指认的协议：${String(protocol || '')}`)
}

function collectText(value, out = []) {
  if (typeof value === 'string') out.push(value)
  else if (Array.isArray(value)) for (const item of value) collectText(item, out)
  else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      if (key === 'text' || key === 'output_text') collectText(item, out)
    }
  }
  return out
}

export function extractVisionText(protocol, payload) {
  if (protocol === 'openai-completions') {
    const content = payload?.choices?.[0]?.message?.content
    return collectText(content).join('\n')
  }
  if (protocol === 'openai-responses') {
    return collectText(payload?.output_text ?? payload?.output).join('\n')
  }
  if (protocol === 'anthropic-messages') {
    return (payload?.content ?? []).filter(part => part?.type === 'text').map(part => part.text).join('\n')
  }
  if (protocol === 'google-generative-ai') {
    return (payload?.candidates?.[0]?.content?.parts ?? []).filter(part => typeof part?.text === 'string').map(part => part.text).join('\n')
  }
  return ''
}

export function parseVisionPoint(text, viewport = {}) {
  const value = String(text ?? '')
  const start = value.indexOf('{')
  const end = value.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  let parsed
  try {
    parsed = JSON.parse(value.slice(start, end + 1))
  } catch {
    return null
  }
  const point = parsed?.point && typeof parsed.point === 'object' ? parsed.point : parsed
  const x = Number(point?.x)
  const y = Number(point?.y)
  const width = Number(viewport?.width)
  const height = Number(viewport?.height)
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null
  if (x < 0 || y < 0) return null
  if (Number.isFinite(width) && width > 0 && x > width) return null
  if (Number.isFinite(height) && height > 0 && y > height) return null
  const confidence = Number(point?.confidence)
  return {
    x: Math.round(x * 100) / 100,
    y: Math.round(y * 100) / 100,
    confidence: Number.isFinite(confidence) ? Math.max(0, Math.min(1, confidence)) : 0.5,
  }
}

export async function suggestPoint({
  protocol,
  baseURL,
  model,
  apiKey,
  image,
  tool,
  locator,
  reason,
  target,
  viewport,
  fetchImpl = fetch,
  timeoutMs = 15_000,
  minConfidence = 0.3,
}) {
  const request = buildVisionRequest({ protocol, baseURL, model, apiKey, image, tool, locator, reason, target, viewport })
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), Math.max(1000, Number(timeoutMs) || 15_000))
  timer.unref?.()
  let response
  try {
    response = await fetchImpl(request.url, {
      method: 'POST',
      headers: request.headers,
      body: JSON.stringify(request.body),
      signal: controller.signal,
    })
  } catch (error) {
    return { ok: false, error: controller.signal.aborted ? '视觉模型请求超时' : String(error?.message || error) }
  } finally {
    clearTimeout(timer)
  }
  if (!response.ok) {
    return { ok: false, error: `视觉模型返回 HTTP ${response.status}` }
  }
  let payload
  try {
    payload = await response.json()
  } catch {
    return { ok: false, error: '视觉模型返回的不是 JSON' }
  }
  const text = extractVisionText(protocol, payload)
  const point = parseVisionPoint(text, viewport)
  if (!point) return { ok: false, error: '视觉模型没有给出有效坐标' }
  if (point.confidence < minConfidence) return { ok: false, error: `视觉模型置信度过低（${point.confidence}）` }
  return { ok: true, point }
}