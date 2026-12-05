export class KeyedSerialQueue {
  constructor() {
    this.queues = new Map()
  }

  run(key, task) {
    const normalized = String(key)
    const previous = this.queues.get(normalized) ?? Promise.resolve()
    const current = previous.catch(() => {}).then(task)
    const tracked = current.then(
      (value) => {
        this.cleanup(normalized, tracked)
        return value
      },
      (error) => {
        this.cleanup(normalized, tracked)
        throw error
      },
    )
    this.queues.set(normalized, tracked)
    tracked.catch(() => {})
    return current
  }

  has(key) {
    return this.queues.has(String(key))
  }

  cleanup(key, tracked) {
    if (this.queues.get(key) === tracked) this.queues.delete(key)
  }
}