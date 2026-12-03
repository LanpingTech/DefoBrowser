import { randomUUID } from 'node:crypto'

const REQUEST_TIMEOUT_MS = 120_000

export class ShellViewHost {
  constructor({ baseUrl, token }) {
    this.baseUrl = baseUrl.replace(/\/$/, '')
    this.token = token
    this.handles = new Map()
    this.pending = new Map()
  }

  async request(path, body) {
    const response = await fetch(this.baseUrl + path, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.token}`,
      },
      body: JSON.stringify(body ?? {}),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    if (!response.ok) {
      const text = await response.text().catch(() => '')
      throw new Error(`workbench bridge ${path} failed: HTTP ${response.status} ${text.slice(0, 500)}`)
    }
    return response.json()
  }

  isAvailable() {
    return true
  }

  createView(key = 'default', label = '') {
    const id = randomUUID()
    const ready = this.request('/view/create', { id, key, label }).catch((error) => {
      throw error
    })
    // The provider calls sendCommand immediately after createView; every handle
    // method awaits this so the Electron view exists before the first CDP call.
    ready.catch(() => {})
    const host = this
    const handle = {
      id,
      async sendCommand(method, params = {}) {
        await ready
        const result = await host.request('/view/command', { id, method, params })
        return result.result ?? {}
      },
      async clearDialog() {
        await ready
        return (await host.request('/view/dialog/clear', { id })).dialog ?? null
      },
      async setDialogPolicy(policy) {
        await ready
        return (await host.request('/view/dialog/policy', { id, policy })).dialog ?? policy
      },
      async readConsole(clear = false) {
        await ready
        return { messages: (await host.request('/view/console', { id, clear })).messages ?? [] }
      },
      async readNetwork(clear = false) {
        await ready
        return { requests: (await host.request('/view/network', { id, clear })).requests ?? [] }
      },
      async clearCookies(filter = {}) {
        await ready
        return host.request('/view/cookies/clear', { id, filter })
      },
      async label(value) {
        await ready
        await host.request('/view/label', { id, label: value })
      },
      async reinstallChrome() {
        await ready
        await host.request('/view/reinstall-chrome', { id })
      },
      async printToPdf(options = {}) {
        await ready
        return host.request('/view/pdf', { id, options })
      },
      async download(url, target) {
        await ready
        return host.request('/view/download', { id, url, target })
      },
      async focusWindow() {
        await ready
        await host.request('/view/focus', { id })
      },
      async capture() {
        await ready
        return host.request('/view/capture', { id })
      },
      async snapshotFrames() {
        await ready
        return host.request('/view/frames', { id })
      },
      async clickFrame(frameToken, selector) {
        await ready
        return host.request('/view/frame-click', { id, frameToken, selector })
      },
    }
    this.handles.set(id, { handle, ready })
    return handle
  }

  destroyView(handle) {
    this.handles.delete(handle.id)
    this.request('/view/destroy', { id: handle.id }).catch(() => {})
  }

  showView(handle) {
    this.request('/view/show', { id: handle.id }).catch(() => {})
  }

  trace(viewId, entry) {
    this.request('/trail', { viewId, entry }).catch(() => {})
  }

  async listTasks() {
    return (await this.request('/task/list', {})).tasks ?? []
  }

  async getTask(key) {
    return (await this.request('/task/get', { key })).task
  }

  async updateTask(key, update) {
    return (await this.request('/task/update', { key, update })).task
  }

  async setTaskTodos(key, todos) {
    await this.request('/task/todos', { key, todos })
  }
}