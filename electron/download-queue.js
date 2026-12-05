export class PerPageDownloadQueue {
  constructor() {
    this.queues = new Map()
  }

  run(pageId, task) {
    const key = String(pageId)
    const previous = this.queues.get(key) ?? Promise.resolve()
    const current = previous.catch(() => {}).then(task)
    const tracked = current.then(
      (value) => {
        this.cleanup(key, tracked)
        return value
      },
      (error) => {
        this.cleanup(key, tracked)
        throw error
      },
    )
    this.queues.set(key, tracked)
    tracked.catch(() => {})
    return current
  }

  has(pageId) {
    return this.queues.has(String(pageId))
  }

  cleanup(key, tracked) {
    if (this.queues.get(key) === tracked) this.queues.delete(key)
  }
}

function normalizeUrl(value) {
  try {
    const url = new URL(String(value ?? ''))
    url.hash = ''
    const path = url.pathname.replace(/\/+$/, '')
    url.pathname = path || '/'
    return url.toString()
  } catch {
    return String(value ?? '')
  }
}

export function downloadRequestMatches({ pageId, webContentsId, url, urlChain }) {
  if (Number(webContentsId) !== Number(pageId)) return false
  const target = normalizeUrl(url)
  const chain = Array.isArray(urlChain) ? urlChain : [urlChain]
  return chain.some(item => normalizeUrl(item) === target)
}