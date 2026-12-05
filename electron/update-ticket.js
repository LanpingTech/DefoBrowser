export const UPDATE_TICKET_TTL_MS = 10 * 60 * 1000

export function createUpdateTicket(manifest, { nonce, now = Date.now() } = {}) {
  return {
    nonce: String(nonce ?? ''),
    version: manifest.version,
    url: manifest.url,
    sha256: manifest.sha256,
    at: now,
  }
}

export function matchUpdateTicket(ticket, input, { now = Date.now(), ttl = UPDATE_TICKET_TTL_MS } = {}) {
  if (!ticket || typeof input !== 'object' || input === null) return false
  const nonce = typeof input.nonce === 'string' ? input.nonce.trim() : ''
  if (!nonce || ticket.nonce !== nonce) return false
  if (typeof input.version !== 'string' || ticket.version !== input.version) return false
  if (typeof input.url !== 'string' || ticket.url !== input.url) return false
  if (typeof input.sha256 !== 'string' || ticket.sha256 !== input.sha256.toLowerCase()) return false
  return now - ticket.at <= ttl
}

export function consumeUpdateTicket(ticket, input, options = {}) {
  if (!matchUpdateTicket(ticket, input, options)) return { ok: false, ticket }
  return { ok: true, ticket: null }
}