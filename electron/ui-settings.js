import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const DEFAULTS = {
  selectionEntry: true,
  aiPanel: true,
  railVisible: true,
  verticalTabs: false,
  deepIndex: false,
  modelPinpoint: false,
}

export class UiSettingsStore {
  constructor(file) {
    this.file = String(file ?? '')
    this.values = { ...DEFAULTS }
    this.load()
  }

  load() {
    if (!this.file || !existsSync(this.file)) return
    try {
      const value = JSON.parse(readFileSync(this.file, 'utf8'))
      for (const key of Object.keys(DEFAULTS)) {
        if (typeof value?.[key] === 'boolean') this.values[key] = value[key]
      }
    } catch {}
  }

  save() {
    if (!this.file) return
    try {
      mkdirSync(dirname(this.file), { recursive: true })
      writeFileSync(this.file, `${JSON.stringify(this.values, null, 2)}\n`, 'utf8')
    } catch {}
  }

  get() {
    return { ...this.values }
  }

  set(key, value) {
    if (!(key in DEFAULTS) || typeof value !== 'boolean') return this.get()
    this.values[key] = value
    this.save()
    return this.get()
  }
}