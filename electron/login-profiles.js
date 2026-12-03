import { randomBytes, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const SITE_PATTERN = /^[a-z0-9][a-z0-9_-]{1,31}$/
const MAX_ACCOUNT_NAME = 40

function normalizeSite(value) {
  const site = String(value ?? '').trim().toLowerCase()
  if (!SITE_PATTERN.test(site)) throw new Error('站点标识需为 2-32 位小写字母、数字、下划线或短横线')
  return site
}

function normalizeName(value) {
  const name = String(value ?? '').trim()
  if (!name || name.length > MAX_ACCOUNT_NAME) throw new Error(`账号名称需为 1-${MAX_ACCOUNT_NAME} 个字符`)
  return name
}

function normalizeUrl(value) {
  const text = String(value ?? '').trim()
  if (!text) return ''
  let parsed
  try { parsed = new URL(text) } catch { throw new Error('登录网址必须是有效的 HTTP(S) 地址') }
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('登录网址必须是 HTTP(S)')
  return parsed.toString()
}

function accountKey(name) {
  const ascii = name
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24)
  return ascii || `acct-${randomBytes(3).toString('hex')}`
}

function profileKeyFor(site, key) {
  return `${site}-${key}`
}

function emptyStore() {
  return { version: 1, sites: {} }
}

export class LoginProfileStore {
  constructor(file) {
    this.file = file
  }

  read() {
    if (!existsSync(this.file)) return emptyStore()
    try {
      const value = JSON.parse(readFileSync(this.file, 'utf8'))
      if (!value || typeof value !== 'object' || typeof value.sites !== 'object') return emptyStore()
      return { version: 1, sites: value.sites ?? {} }
    } catch {
      return emptyStore()
    }
  }

  write(store) {
    mkdirSync(dirname(this.file), { recursive: true })
    writeFileSync(this.file, `${JSON.stringify(store, null, 2)}\n`, 'utf8')
  }

  list() {
    const store = this.read()
    const sites = Object.entries(store.sites)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([site, group]) => ({
        site,
        activeId: group.activeId ?? '',
        accounts: (Array.isArray(group.accounts) ? group.accounts : []).map(account => ({
          ...account,
          profileKey: profileKeyFor(site, account.key),
        })),
      }))
    return { sites }
  }

  get(siteValue, id) {
    const site = normalizeSite(siteValue)
    const group = this.read().sites[site]
    if (!group) return undefined
    const account = (group.accounts ?? []).find(item => item.id === id)
    if (!account) return undefined
    return { ...account, site, profileKey: profileKeyFor(site, account.key) }
  }

  add({ site: siteValue, name: nameValue, loginUrl: urlValue }) {
    const site = normalizeSite(siteValue)
    const name = normalizeName(nameValue)
    const loginUrl = normalizeUrl(urlValue)
    const store = this.read()
    if (!store.sites[site]) store.sites[site] = { activeId: '', accounts: [] }
    const group = store.sites[site]
    const baseKey = accountKey(name)
    let key = baseKey
    let suffix = 2
    while (group.accounts.some(item => item.key === key)) {
      key = `${baseKey}-${suffix}`
      suffix += 1
    }
    const account = {
      id: randomUUID(),
      name,
      key,
      loginUrl,
      createdAt: new Date().toISOString(),
      lastUsedAt: '',
    }
    group.accounts.push(account)
    group.activeId ||= account.id
    this.write(store)
    return { ...account, site, profileKey: profileKeyFor(site, key) }
  }

  update({ site: siteValue, id, name: nameValue, loginUrl: urlValue }) {
    const site = normalizeSite(siteValue)
    const name = normalizeName(nameValue)
    const loginUrl = normalizeUrl(urlValue)
    const store = this.read()
    const group = store.sites[site]
    const account = group?.accounts?.find(item => item.id === id)
    if (!account) throw new Error('账号不存在')
    account.name = name
    account.loginUrl = loginUrl
    this.write(store)
    return { ...account, site, profileKey: profileKeyFor(site, account.key) }
  }

  activate(siteValue, id) {
    const site = normalizeSite(siteValue)
    const store = this.read()
    const group = store.sites[site]
    const account = group?.accounts?.find(item => item.id === id)
    if (!account) throw new Error('账号不存在')
    group.activeId = account.id
    account.lastUsedAt = new Date().toISOString()
    this.write(store)
    return { ...account, site, profileKey: profileKeyFor(site, account.key) }
  }

  remove(siteValue, id) {
    const site = normalizeSite(siteValue)
    const store = this.read()
    const group = store.sites[site]
    if (!group) return undefined
    const index = group.accounts.findIndex(item => item.id === id)
    if (index < 0) return undefined
    const [account] = group.accounts.splice(index, 1)
    if (group.activeId === id) group.activeId = group.accounts[0]?.id ?? ''
    if (group.accounts.length === 0) delete store.sites[site]
    this.write(store)
    return { ...account, site, profileKey: profileKeyFor(site, account.key) }
  }

  activeAccount(siteValue) {
    const site = normalizeSite(siteValue)
    const group = this.read().sites[site]
    if (!group || !group.activeId) return undefined
    const account = group.accounts.find(item => item.id === group.activeId)
    if (!account) return undefined
    return { ...account, site, profileKey: profileKeyFor(site, account.key) }
  }
}