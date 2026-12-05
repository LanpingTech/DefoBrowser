export const OFFICIAL_UPDATE_HOSTS = Object.freeze(['lanping.tech', 'www.lanping.tech'])
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]'])

export function normalizeSha256(value) {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return /^[0-9a-f]{64}$/.test(text) ? text : ''
}

export function validateUpdateVersion(value) {
  const text = typeof value === 'string' ? value.trim() : ''
  return /^\d+\.\d+\.\d+(?:\.\d+)*(?:[-+][0-9A-Za-z.-]+)?$/.test(text) ? text : ''
}

export function validateUpdateUrl(value, { allowDevLoopback = false } = {}) {
  let url
  try {
    url = new URL(String(value ?? '').trim())
  } catch {
    return { ok: false, error: '更新地址无效' }
  }
  if (url.username || url.password) return { ok: false, error: '更新地址不能包含账号信息' }
  const host = url.hostname.toLowerCase()
  const devLoopback = allowDevLoopback && LOOPBACK_HOSTS.has(host)
  if (url.protocol !== 'https:' && !(devLoopback && url.protocol === 'http:')) {
    return { ok: false, error: '更新地址必须使用 HTTPS' }
  }
  if (url.port !== '' && url.port !== '443' && !devLoopback) {
    return { ok: false, error: '更新地址端口不受信任' }
  }
  if (!OFFICIAL_UPDATE_HOSTS.includes(host) && !devLoopback) {
    return { ok: false, error: '更新地址不在官方白名单内' }
  }
  if (!url.pathname || url.pathname === '/') {
    return { ok: false, error: '更新地址无效' }
  }
  return { ok: true, url: url.toString() }
}

export function validateUpdateManifest(manifest, options = {}) {
  if (!manifest || typeof manifest !== 'object') return { ok: false, error: '更新清单格式无效' }
  const version = validateUpdateVersion(manifest.version)
  if (!version) return { ok: false, error: '更新清单版本号无效' }
  const url = validateUpdateUrl(manifest.url, options)
  if (!url.ok) return { ok: false, error: url.error }
  const sha256 = normalizeSha256(manifest.sha256)
  if (!sha256) return { ok: false, error: '更新清单缺少有效的 sha256' }
  return {
    ok: true,
    version,
    url: url.url,
    sha256,
    notes: typeof manifest.notes === 'string' ? manifest.notes.trim().slice(0, 2000) : '',
  }
}

export function isRedirectStatus(status) {
  return status === 301 || status === 302 || status === 303 || status === 307 || status === 308
}