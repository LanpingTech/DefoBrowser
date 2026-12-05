import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

export function windowsAccountName(env = process.env) {
  const user = String(env.USERNAME ?? '').trim()
  if (!user) return ''
  const domain = String(env.USERDOMAIN ?? '').trim()
  return domain ? `${domain}\\${user}` : user
}

export function restrictAclArgs(file, account) {
  return [String(file), '/inheritance:r', '/grant:r', `${account}:F`]
}

export async function restrictFileToCurrentUser(file, { platform = process.platform, env = process.env, runner = execFileAsync } = {}) {
  if (platform !== 'win32') return { ok: true, skipped: true }
  const account = windowsAccountName(env)
  if (!account) return { ok: false, error: '无法确定当前 Windows 用户' }
  try {
    await runner('icacls.exe', restrictAclArgs(file, account), { windowsHide: true })
    return { ok: true, account }
  } catch (error) {
    return { ok: false, error: String(error?.message || error) }
  }
}