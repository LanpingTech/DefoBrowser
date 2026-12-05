const RULES = [
  [/([?&](?:token|access_token|refresh_token|id_token|api_key|apikey|key|code|client_secret|password|secret)=)[^&\s]*/gi, '$1[redacted]'],
  [/(\bBearer\s+)[A-Za-z0-9._~+/=-]+/gi, '$1[redacted]'],
  [/((?:authorization|proxy-authorization)\s*[:=]\s*)(?!Bearer\b)[^\s,;]+/gi, '$1[redacted]'],
  [/\bsk-[A-Za-z0-9_-]{8,}\b/g, 'sk-[redacted]'],
  [/\b(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{20,}\b/g, '[redacted-token]'],
  [/(["']?(?:apiKey|api_key|token|access_token|refresh_token|id_token|client_secret|password|secret)["']?\s*[:=]\s*["']?)[^"'\s,}]+/gi, '$1[redacted]'],
  [/(\/(?:token|access_token|refresh_token|id_token|api-?key|key|secret|password)\/)[^/?#\s]+/gi, '$1[redacted]'],
  [/((?:cookie|set-cookie)\s*:\s*).+/gi, '$1[redacted]'],
]

export function redactSensitive(value) {
  let text = String(value ?? '')
  for (const [pattern, replacement] of RULES) text = text.replace(pattern, replacement)
  return text
}