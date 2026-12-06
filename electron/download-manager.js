import { existsSync } from 'node:fs'

const MAX_RECORDS = 200

function safeNumber(value) {
  const number = Number(value)
  return Number.isFinite(number) ? number : 0
}

// 只记录本次会话的下载；不落盘、不保存历史，清空记录也不删除磁盘文件。
export class DownloadManager {
  constructor({ onChange, resolveContext, savePathFor, openPath, showItemInFolder, throttleMs = 120 } = {}) {
    this.onChange = onChange
    this.resolveContext = resolveContext
    this.savePathFor = savePathFor
    this.openPath = openPath
    this.showItemInFolder = showItemInFolder
    this.throttleMs = Math.max(0, Number(throttleMs) || 0)
    this.records = new Map()
    this.sessions = new Map()
    this.sequence = 0
    this.timer = undefined
  }

  watch(session) {
    if (!session || this.sessions.has(session)) return
    const handler = (_event, item, webContents) => this.track(item, webContents)
    this.sessions.set(session, handler)
    session.on('will-download', handler)
  }

  dispose() {
    clearTimeout(this.timer)
    this.timer = undefined
    for (const [session, handler] of this.sessions) {
      try { session.removeListener('will-download', handler) } catch {}
    }
    this.sessions.clear()
  }

  track(item, webContents) {
    if (!item) return undefined
    let context = {}
    try { context = this.resolveContext?.(webContents) ?? {} } catch {}
    const id = `download-${Date.now()}-${++this.sequence}`
    const record = {
      id,
      filename: String(item.getFilename?.() || '下载文件'),
      url: String(item.getURL?.() || ''),
      mimeType: String(item.getMimeType?.() || ''),
      state: 'progressing',
      paused: false,
      receivedBytes: 0,
      totalBytes: Math.max(0, safeNumber(item.getTotalBytes?.())),
      tabLabel: String(context.label || context.url || '当前页面'),
      tabKind: String(context.kind || ''),
      tabId: String(context.id || ''),
      startedAt: new Date().toISOString(),
      endedAt: '',
      savePath: '',
    }
    this.records.set(id, record)
    this.trim()
    try {
      const savePath = String(this.savePathFor?.(record) || '')
      if (savePath) {
        item.setSavePath?.(savePath)
        record.savePath = savePath
      }
    } catch {}
    this.publish()

    const update = () => {
      if (!this.records.has(id)) return
      record.receivedBytes = Math.max(0, safeNumber(item.getReceivedBytes?.()))
      record.totalBytes = Math.max(record.totalBytes, safeNumber(item.getTotalBytes?.()))
      record.paused = item.isPaused?.() === true
      this.publish()
    }
    item.on?.('updated', (_event, state) => {
      if (!this.records.has(id)) return
      record.state = state === 'interrupted' ? 'interrupted' : 'progressing'
      update()
    })
    item.once?.('done', (_event, state) => {
      if (!this.records.has(id)) return
      record.state = ['completed', 'cancelled', 'interrupted'].includes(state) ? state : 'interrupted'
      record.paused = false
      record.endedAt = new Date().toISOString()
      record.receivedBytes = Math.max(record.receivedBytes, safeNumber(item.getReceivedBytes?.()))
      record.totalBytes = Math.max(record.totalBytes, safeNumber(item.getTotalBytes?.()))
      try { record.savePath = String(item.getSavePath?.() || '') } catch {}
      this.publishNow()
    })
    return id
  }

  trim() {
    if (this.records.size <= MAX_RECORDS) return
    for (const [id, record] of this.records) {
      if (record.state === 'progressing') continue
      this.records.delete(id)
      if (this.records.size <= MAX_RECORDS) break
    }
  }

  snapshot() {
    return [...this.records.values()]
      .sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)))
      .map(record => ({
        id: record.id,
        filename: record.filename,
        url: record.url,
        mimeType: record.mimeType,
        state: record.state,
        paused: record.paused,
        receivedBytes: record.receivedBytes,
        totalBytes: record.totalBytes,
        tabLabel: record.tabLabel,
        tabKind: record.tabKind,
        startedAt: record.startedAt,
        endedAt: record.endedAt,
        canOpen: record.state === 'completed' && Boolean(record.savePath),
      }))
  }

  publish() {
    if (this.throttleMs <= 0) {
      this.publishNow()
      return
    }
    if (this.timer) return
    this.timer = setTimeout(() => {
      this.timer = undefined
      this.publishNow()
    }, this.throttleMs)
  }

  publishNow() {
    clearTimeout(this.timer)
    this.timer = undefined
    try { this.onChange?.(this.snapshot()) } catch {}
  }

  pathOf(id) {
    const record = this.records.get(String(id ?? ''))
    if (!record) return ''
    return record.savePath
  }

  async open(id) {
    const record = this.records.get(String(id ?? ''))
    if (!record) return { ok: false, error: '下载记录不存在' }
    if (record.state !== 'completed' || !record.savePath) return { ok: false, error: '文件尚未下载完成' }
    if (!existsSync(record.savePath)) return { ok: false, error: '文件已被移动或删除' }
    if (!this.openPath) return { ok: false, error: '打开文件功能不可用' }
    const error = await this.openPath(record.savePath)
    return error ? { ok: false, error: String(error) } : { ok: true }
  }

  showInFolder(id) {
    const record = this.records.get(String(id ?? ''))
    if (!record) return { ok: false, error: '下载记录不存在' }
    if (!record.savePath) return { ok: false, error: '文件尚未下载完成' }
    if (!existsSync(record.savePath)) return { ok: false, error: '文件已被移动或删除' }
    if (!this.showItemInFolder) return { ok: false, error: '定位文件功能不可用' }
    this.showItemInFolder(record.savePath)
    return { ok: true }
  }

  remove(id) {
    const key = String(id ?? '')
    if (!this.records.delete(key)) return { ok: false, error: '下载记录不存在' }
    this.publishNow()
    return { ok: true }
  }

  clear() {
    this.records.clear()
    this.publishNow()
    return { ok: true }
  }
}