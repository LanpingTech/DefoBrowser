export function cookieHostMatches(host, domain) {
  const normalizedHost = String(host ?? '').trim().toLowerCase().replace(/^\./, '')
  const normalizedDomain = String(domain ?? '').trim().toLowerCase().replace(/^\./, '')
  if (!normalizedHost || !normalizedDomain) return false
  return normalizedHost === normalizedDomain || normalizedHost.endsWith(`.${normalizedDomain}`)
}