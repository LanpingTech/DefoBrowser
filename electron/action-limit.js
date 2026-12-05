const COUNTED_METHODS = new Set([
  'Input.dispatchMouseEvent',
  'Input.dispatchKeyEvent',
  'Input.insertText',
  'Page.navigate',
  'DOM.setFileInputFiles',
  'frame-click',
  'download',
])

export function isCountedAction(method) {
  return COUNTED_METHODS.has(String(method ?? ''))
}

export class ActionLimit {
  constructor(limit = 300) {
    this.limit = Math.max(1, Number(limit) || 300)
    this.counts = new Map()
  }

  hit(key, method) {
    if (!isCountedAction(method)) return { counted: false, allowed: true, count: 0 }
    const count = (this.counts.get(String(key)) ?? 0) + 1
    this.counts.set(String(key), count)
    return { counted: true, allowed: count <= this.limit, count }
  }

  clear(key) {
    this.counts.delete(String(key))
  }

  prune(keys) {
    const keep = keys instanceof Set ? keys : new Set(keys)
    for (const key of this.counts.keys()) {
      if (!keep.has(key)) this.counts.delete(key)
    }
  }
}