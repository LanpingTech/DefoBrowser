// 页内查找的状态机：只依赖 WebContents 的 findInPage / stopFindInPage 与
// found-in-page 事件，方便在单元测试里用假对象验证计数与请求序号。
export class FindController {
  constructor({ onUpdate } = {}) {
    this.onUpdate = onUpdate
    this.target = null
    this.open = false
    this.query = ''
    this.label = ''
    this.requestId = undefined
    this.matches = 0
    this.activeMatch = 0
    this.final = true
    this.handleResult = this.handleResult.bind(this)
    this.handleDestroyed = this.handleDestroyed.bind(this)
  }

  openTarget(target, { label = '', query = '' } = {}) {
    if (!target) return false
    const changed = this.target !== target
    if (changed) {
      this.detach()
      this.target = target
      try { target.on?.('found-in-page', this.handleResult) } catch {}
      try { target.once?.('destroyed', this.handleDestroyed) } catch {}
      this.query = ''
      this.matches = 0
      this.activeMatch = 0
      this.requestId = undefined
      this.final = true
    }
    this.open = true
    this.label = String(label || '')
    if (query) this.setQuery(query)
    else this.emit()
    return true
  }

  setQuery(value) {
    this.query = String(value ?? '')
    this.matches = 0
    this.activeMatch = 0
    this.final = true
    if (!this.target || !this.open || !this.query.trim()) {
      this.stopFind()
      this.emit()
      return
    }
    this.requestId = this.find(true, false)
    this.final = false
    this.emit()
  }

  next(forward = true) {
    if (!this.target || !this.open || !this.query.trim()) return
    this.requestId = this.find(forward !== false, true)
    this.final = false
    this.emit()
  }

  close({ restoreFocus = true } = {}) {
    const target = this.target
    this.stopFind()
    this.detach()
    this.open = false
    this.query = ''
    this.label = ''
    this.matches = 0
    this.activeMatch = 0
    this.requestId = undefined
    this.final = true
    this.emit()
    if (restoreFocus) {
      try {
        if (target && !target.isDestroyed?.()) target.focus?.()
      } catch {}
    }
  }

  find(forward, findNext) {
    try {
      const options = { forward: forward === true }
      if (findNext === true) options.findNext = true
      return this.target.findInPage(this.query, options)
    } catch {
      return undefined
    }
  }

  stopFind() {
    try {
      if (this.target && !this.target.isDestroyed?.()) this.target.stopFindInPage('clearSelection')
    } catch {}
  }

  detach() {
    if (!this.target) return
    try { this.target.removeListener?.('found-in-page', this.handleResult) } catch {}
    try { this.target.removeListener?.('destroyed', this.handleDestroyed) } catch {}
    this.target = null
  }

  handleDestroyed() {
    this.detach()
    this.open = false
    this.query = ''
    this.label = ''
    this.matches = 0
    this.activeMatch = 0
    this.requestId = undefined
    this.final = true
    this.emit()
  }

  handleResult(_event, result) {
    if (result === undefined) result = _event
    if (!this.open) return
    if (result?.requestId !== undefined && this.requestId !== undefined && result.requestId !== this.requestId) return
    this.matches = Math.max(0, Number(result?.matches) || 0)
    this.activeMatch = Math.max(0, Number(result?.activeMatchOrdinal) || 0)
    this.final = result?.finalUpdate !== false
    this.emit()
  }

  state() {
    return {
      open: this.open,
      query: this.query,
      label: this.label,
      matches: this.matches,
      activeMatch: this.activeMatch,
      final: this.final,
    }
  }

  emit() {
    try { this.onUpdate?.(this.state()) } catch {}
  }
}