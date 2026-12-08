import { parentPort } from 'node:worker_threads'
import { statSync } from 'node:fs'
import { BookmarkIndex } from './bookmark-index.js'
import { HistoryIndex } from './history-index.js'

const indexes = new Map()

function loadIndex(kind, file) {
  const mtime = (() => { try { return statSync(file).mtimeMs } catch { return -1 } })()
  const cached = indexes.get(kind)
  if (cached && cached.file === file && cached.mtime === mtime) return cached.index
  const index = kind === 'bookmarks' ? new BookmarkIndex({ file }) : new HistoryIndex(file)
  indexes.set(kind, { file, mtime, index })
  return index
}

parentPort?.on('message', (message) => {
  const { id, kind, file, query, options } = message ?? {}
  try {
    const index = loadIndex(kind, file)
    const result = index.search(String(query ?? ''), options ?? {})
    parentPort?.postMessage({ id, ok: true, result })
  } catch (error) {
    parentPort?.postMessage({ id, ok: false, error: String(error?.message || error) })
  }
})