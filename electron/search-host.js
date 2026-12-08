import { Worker } from 'node:worker_threads'
import { join } from 'node:path'

const WORKER_FILE = join(import.meta.dirname, 'search-worker.mjs')
const QUERY_TIMEOUT_MS = 1500

// 全文检索的查询端：索引写仍在主进程，查询放 worker；worker 失败时由调用方降级。
export class SearchHost {
  constructor({ bookmarkFile, historyFile, fallback }) {
    this.files = { bookmarks: bookmarkFile, history: historyFile }
    this.fallback = fallback
    this.sequence = 0
    this.pending = new Map()
    this.worker = null
    this.workerError = ''
    this.metrics = { requests: 0, failures: 0, fallbacks: 0, lastMs: 0 }
    this.spawn()
  }

  spawn() {
    try {
      this.worker = new Worker(WORKER_FILE)
      this.worker.on('message', message => {
        const pending = this.pending.get(message?.id)
        if (!pending) return
        this.pending.delete(message.id)
        clearTimeout(pending.timer)
        if (message.ok) pending.resolve(message.result)
        else pending.reject(new Error(message.error || 'search worker failed'))
      })
      this.worker.on('error', error => this.fail(error))
      this.worker.on('exit', code => {
        if (code !== 0) this.fail(new Error(`search worker exited with ${code}`))
      })
    } catch (error) {
      this.fail(error)
    }
  }

  fail(error) {
    this.workerError = String(error?.message || error)
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer)
      pending.reject(new Error(this.workerError))
    }
    this.pending.clear()
    try { this.worker?.terminate() } catch {}
    this.worker = null
  }

  search(kind, query, options) {
    if (!this.worker) return Promise.reject(new Error(this.workerError || 'search worker unavailable'))
    const file = this.files[kind]
    if (!file) return Promise.reject(new Error(`unknown search index: ${kind}`))
    const id = ++this.sequence
    const startedAt = Date.now()
    this.metrics.requests += 1
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        this.metrics.failures += 1
        reject(new Error('search worker timed out'))
      }, QUERY_TIMEOUT_MS)
      this.pending.set(id, {
        resolve: (value) => {
          this.metrics.lastMs = Date.now() - startedAt
          resolve(value)
        },
        reject: (error) => {
          this.metrics.failures += 1
          reject(error)
        },
        timer,
      })
      this.worker.postMessage({ id, kind, file, query, options })
    })
  }

  async searchWithFallback(kind, query, options) {
    try {
      return await this.search(kind, query, options)
    } catch {
      this.metrics.fallbacks += 1
      return this.fallback?.(kind, query, options) ?? []
    }
  }

  stats() {
    return {
      running: Boolean(this.worker),
      error: this.workerError,
      ...this.metrics,
    }
  }

  async close() {
    try { await this.worker?.terminate() } catch {}
    this.worker = null
  }
}