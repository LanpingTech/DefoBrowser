import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dirname } from 'node:path'

const LOCK_VERSION = 1
const DEFAULT_STALE_MS = 120_000
const CORRUPT_GRACE_MS = 5_000

function defaultIsAlive(pid) {
  const value = Number(pid)
  if (!Number.isInteger(value) || value <= 0) return false
  try {
    process.kill(value, 0)
    return true
  } catch (error) {
    return error?.code === 'EPERM'
  }
}

export function readInstanceLock(file) {
  try {
    const value = JSON.parse(readFileSync(file, 'utf8'))
    if (!value || value.version !== LOCK_VERSION) return undefined
    return value
  } catch {
    return undefined
  }
}

function writeRecord(file, record) {
  const temp = `${file}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`
  try {
    writeFileSync(temp, `${JSON.stringify(record)}\n`, { encoding: 'utf8', mode: 0o600 })
    renameSync(temp, file)
    return true
  } catch {
    try { unlinkSync(temp) } catch {}
    return false
  }
}

function tryCreate(file, record) {
  let fd
  try {
    fd = openSync(file, 'wx', 0o600)
    writeFileSync(fd, `${JSON.stringify(record)}\n`, 'utf8')
    return true
  } catch {
    return false
  } finally {
    if (fd !== undefined) {
      try { closeSync(fd) } catch {}
    }
  }
}

function ownerSummary(record) {
  if (!record) return undefined
  return {
    pid: Number(record.pid) || 0,
    startedAt: Number(record.startedAt) || 0,
  }
}

export function acquireInstanceLock({
  file,
  pid = process.pid,
  now = Date.now(),
  isAlive = defaultIsAlive,
  staleMs = DEFAULT_STALE_MS,
} = {}) {
  if (!file) throw new Error('lock file is required')
  const path = String(file)
  try { mkdirSync(dirname(path), { recursive: true, mode: 0o700 }) } catch {}
  const token = randomUUID()
  const record = {
    version: LOCK_VERSION,
    pid: Number(pid) || process.pid,
    token,
    startedAt: now,
    heartbeatAt: now,
  }

  const busy = (reason, owner) => ({ ok: false, reason, owner: ownerSummary(owner), file: path })

  if (tryCreate(path, record)) return handle()

  let current = readInstanceLock(path)
  if (!current) {
    let age = 0
    try { age = now - statSync(path).mtimeMs } catch {}
    if (age < CORRUPT_GRACE_MS) return busy('starting')
    try { unlinkSync(path) } catch {}
    if (tryCreate(path, record)) return handle()
    current = readInstanceLock(path)
    return busy('busy', current)
  }

  const ownerPid = Number(current.pid) || 0
  const heartbeat = Number(current.heartbeatAt ?? current.startedAt) || 0
  const alive = isAlive(ownerPid)
  const fresh = now - heartbeat < staleMs
  if (alive && fresh) return busy('busy', current)

  try { unlinkSync(path) } catch {}
  if (tryCreate(path, record)) return handle()
  current = readInstanceLock(path)
  return busy('busy', current)

  function handle() {
    let released = false
    return {
      ok: true,
      file: path,
      pid: record.pid,
      token,
      refresh(at = Date.now()) {
        if (released) return false
        const latest = readInstanceLock(path)
        if (!latest || latest.token !== token) return false
        return writeRecord(path, { ...latest, heartbeatAt: at })
      },
      ensure(at = Date.now()) {
        if (released) return false
        const latest = readInstanceLock(path)
        if (!latest) {
          if (tryCreate(path, { ...record, heartbeatAt: at })) return true
          const owner = readInstanceLock(path)
          return Boolean(owner && owner.token === token)
        }
        if (latest.token !== token) return false
        return writeRecord(path, { ...latest, heartbeatAt: at })
      },
      release() {
        if (released) return false
        released = true
        const latest = readInstanceLock(path)
        if (!latest || latest.token !== token) return false
        try {
          unlinkSync(path)
          return true
        } catch {
          return false
        }
      },
    }
  }
}

export { DEFAULT_STALE_MS }