import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { defineTool } from '@deepseek-ai/dsh-tools'

const ADAPTER_ID = /^[a-z0-9][a-z0-9_-]{1,31}$/
const CAPABILITY = /^[a-z0-9][a-z0-9_-]{1,31}$/
const MAX_ROWS = 500
const DEFAULT_HUMAN_TIMEOUT_MS = 15 * 60 * 1000
const DEFAULT_TOOL_TIMEOUT_MS = 20 * 60 * 1000

function normalizeName(adapterId, capability) {
  // Model-facing function names are [A-Za-z0-9_-] and at most 64 characters;
  // dotted logical ids stay in the registry, UI and audit trail.
  return `${adapterId}_${capability}`.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64)
}

function extractOutputSchema() {
  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      adapterId: { type: 'string', required: true },
      title: { type: 'string', required: true },
      count: { type: 'number', required: true },
      columns: {
        type: 'array',
        required: true,
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            key: { type: 'string', required: true },
            label: { type: 'string', required: true },
          },
        },
      },
      rows: { type: 'array', required: true },
      capturedAt: { type: 'string', required: true },
      sourceUrl: { type: 'string' },
      needsHuman: { type: 'boolean' },
      humanReason: { type: 'string' },
    },
  }
}

function renderRows(value) {
  const rows = Array.isArray(value.rows) ? value.rows : []
  const preview = rows.slice(0, 50).map(row => Object.entries(row ?? {})
    .map(([key, entry]) => {
      const text = typeof entry === 'string' ? entry : JSON.stringify(entry)
      return `${key}: ${String(text ?? '').slice(0, 500)}`
    })
    .join(' | '))
    .join('\n')
  const suffix = value.count > 50 ? `\n… ${value.count - 50} more row(s) are available in the sidebar result table.` : ''
  return [{
    type: 'text',
    text: `Extracted ${value.count} row(s) from ${value.title} via ${value.adapterId}.\n${preview}${suffix}`,
  }]
}

function assertAdapter(adapter) {
  if (!adapter || typeof adapter !== 'object') throw new Error('site adapter must be an object')
  if (!ADAPTER_ID.test(adapter.id ?? '')) throw new Error(`invalid adapter id: ${String(adapter.id)}`)
  if (typeof adapter.displayName !== 'string' || adapter.displayName === '') throw new Error(`adapter ${adapter.id}: displayName is required`)
  if (typeof adapter.matchUrl !== 'function') throw new Error(`adapter ${adapter.id}: matchUrl is required`)
  if (typeof adapter.extract !== 'function') throw new Error(`adapter ${adapter.id}: extract is required`)
  if (typeof adapter.getResultSchema !== 'function') throw new Error(`adapter ${adapter.id}: getResultSchema is required`)
}

/**
 * Registry for business adapters. It owns logical tool ids, tool building,
 * profile-key routing, the human-intervention wait, result validation and the
 * hand-off to the shell sidebar.
 */
export class SiteAdapterRegistry {
  constructor(ctx, { publishResult, requestHuman, loginProfilesPath } = {}) {
    this.ctx = ctx
    this.publishResult = publishResult ?? (() => {})
    this.requestHuman = requestHuman
    this.loginProfilesPath = loginProfilesPath
    this.adapters = new Map()
    this.tools = new Map()
  }

  activeAccountFor(site) {
    if (!this.loginProfilesPath || !existsSync(this.loginProfilesPath)) return undefined
    try {
      const store = JSON.parse(readFileSync(this.loginProfilesPath, 'utf8'))
      const group = store?.sites?.[site]
      if (!group || !group.activeId) return undefined
      const account = (group.accounts ?? []).find(item => item.id === group.activeId)
      return account?.key
    } catch {
      return undefined
    }
  }

  withActiveAccount(adapter, args = {}) {
    if (typeof args.account === 'string' && args.account.trim() !== '') return args
    const account = this.activeAccountFor(adapter.id)
    return account === undefined ? args : { ...args, account }
  }

  register(adapter) {
    assertAdapter(adapter)
    if (this.adapters.has(adapter.id)) throw new Error(`site adapter already registered: ${adapter.id}`)
    this.adapters.set(adapter.id, adapter)
    const disposers = []
    try {
      const scoped = this.scopedContext(adapter, disposers)
      if (typeof adapter.registerTools === 'function') adapter.registerTools(scoped)
    } catch (error) {
      for (const dispose of disposers.reverse()) {
        try { dispose() } catch {}
      }
      this.adapters.delete(adapter.id)
      throw error
    }
    this.ctx.logger?.info?.(`site adapter registered: ${adapter.id} (${adapter.displayName})`)
    return () => this.unregister(adapter.id)
  }

  unregister(adapterId) {
    const adapter = this.adapters.get(adapterId)
    if (!adapter) return
    this.adapters.delete(adapterId)
    for (const [logical, dispose] of this.tools) {
      if (!logical.startsWith(adapterId + '.')) continue
      try { dispose() } catch {}
      this.tools.delete(logical)
    }
    this.ctx.logger?.info?.(`site adapter unregistered: ${adapterId}`)
  }

  match(url) {
    for (const adapter of this.adapters.values()) {
      try {
        if (adapter.matchUrl(url)) return adapter
      } catch {}
    }
    return undefined
  }

  get(id) {
    return this.adapters.get(id)
  }

  list() {
    return [...this.adapters.values()].map(adapter => ({
      id: adapter.id,
      displayName: adapter.displayName,
      profileKey: this.profileKeyFor(adapter, {}),
      quickActions: typeof adapter.getQuickActions === 'function' ? adapter.getQuickActions() : [],
    }))
  }

  profileKeyFor(adapter, args = {}) {
    if (typeof adapter.profileKeyFor === 'function') {
      const value = adapter.profileKeyFor(args)
      if (typeof value === 'string' && value !== '') return value
    }
    return typeof adapter.profileKey === 'string' && adapter.profileKey !== '' ? adapter.profileKey : undefined
  }

  windowKeyFor(adapter, taskKey, args = {}) {
    const profileKey = this.profileKeyFor(adapter, args)
    return profileKey === undefined ? taskKey : `${profileKey}::${taskKey}`
  }

  scopedContext(adapter, disposers) {
    return {
      adapter,
      runExtract: (exec, options) => this.runExtract(adapter, exec, options),
      registerExtractTool: options => this.registerExtractTool(adapter, options, disposers),
      registerSearchExtractTool: options => this.registerSearchExtractTool(adapter, options, disposers),
      registerTool: definition => this.registerAdapterTool(adapter, definition, disposers),
    }
  }

  registerExtractTool(adapter, options = {}, disposers) {
    const capability = options.capability ?? 'extract'
    if (!CAPABILITY.test(capability)) throw new Error(`adapter ${adapter.id}: invalid capability ${capability}`)
    const logical = `${adapter.id}.${capability}`
    if (this.tools.has(logical)) throw new Error(`tool already registered: ${logical}`)
    const registry = this
    const definition = defineTool({
      name: normalizeName(adapter.id, capability),
      description: options.description
        ?? `Extract structured rows from the current ${adapter.displayName} page.`,
      parameters: options.parameters ?? {},
      output: { schema: extractOutputSchema(), render: (_args, value) => renderRows(value) },
      timeoutMs: options.timeoutMs ?? DEFAULT_TOOL_TIMEOUT_MS,
      isConcurrencySafe: () => false,
      async execute(args, exec) {
        return await registry.runExtract(adapter, exec, { args })
      },
    })
    const dispose = this.ctx.tools.register(definition)
    this.tools.set(logical, dispose)
    disposers.push(dispose)
    process.stderr.write(`[workbench-platform] tool registered: ${logical} -> ${definition.name}\n`)
    return dispose
  }

  registerSearchExtractTool(adapter, options = {}, disposers) {
    const capability = options.capability ?? 'search'
    if (!CAPABILITY.test(capability)) throw new Error(`adapter ${adapter.id}: invalid capability ${capability}`)
    if (typeof options.buildUrl !== 'function') throw new Error(`adapter ${adapter.id}: search tool needs buildUrl`)
    const logical = `${adapter.id}.${capability}`
    if (this.tools.has(logical)) throw new Error(`tool already registered: ${logical}`)
    const registry = this
    const definition = defineTool({
      name: normalizeName(adapter.id, capability),
      description: options.description
        ?? `Search ${adapter.displayName} for a keyword and extract structured result rows. First use may pause for human login or verification in the shared browser.`,
      parameters: options.parameters ?? {},
      output: { schema: extractOutputSchema(), render: (_args, value) => renderRows(value) },
      timeoutMs: options.timeoutMs ?? DEFAULT_TOOL_TIMEOUT_MS,
      isConcurrencySafe: () => false,
      async execute(args, exec) {
        const resolvedArgs = registry.withActiveAccount(adapter, args)
        const url = await options.buildUrl(resolvedArgs, { taskKey: exec?.agent?.id })
        return await registry.runExtract(adapter, exec, { url, args: resolvedArgs, timeoutMs: options.timeoutMs })
      },
    })
    const dispose = this.ctx.tools.register(definition)
    this.tools.set(logical, dispose)
    disposers.push(dispose)
    process.stderr.write(`[workbench-platform] tool registered: ${logical} -> ${definition.name}\n`)
    return dispose
  }

  registerAdapterTool(adapter, definition, disposers) {
    const capability = definition.name
    if (!CAPABILITY.test(capability)) throw new Error(`adapter ${adapter.id}: invalid capability ${capability}`)
    const logical = `${adapter.id}.${capability}`
    if (this.tools.has(logical)) throw new Error(`tool already registered: ${logical}`)
    const tool = defineTool({
      ...definition,
      name: normalizeName(adapter.id, capability),
    })
    const dispose = this.ctx.tools.register(tool)
    this.tools.set(logical, dispose)
    disposers.push(dispose)
    process.stderr.write(`[workbench-platform] tool registered: ${logical} -> ${tool.name}\n`)
    return dispose
  }

  pageContext(browser, session, pageInfo, exec) {
    return {
      ...pageInfo,
      evaluate: async (script, pageArgs = []) => {
        const result = await browser.execute(session, { script, args: pageArgs }, exec?.signal)
        if (!result.ok) throw new Error(result.exception)
        return result.value
      },
      content: async (format = 'markdown', contentOptions = {}) => {
        const result = await browser.content(session, { format, ...contentOptions }, exec?.signal)
        return result.content
      },
      network: networkOptions => browser.networkRequests(session, networkOptions),
      snapshot: snapshotOptions => browser.snapshot(session, snapshotOptions, exec?.signal),
    }
  }

  async checkSession(adapter, pageInfo) {
    if (typeof adapter.checkSession !== 'function') return { status: 'valid' }
    return await adapter.checkSession(pageInfo)
  }

  async runExtract(adapter, exec, options = {}) {
    const browser = this.ctx.get('browser')
    if (!browser) throw new Error('workbench: browser service unavailable')
    const args = this.withActiveAccount(adapter, options.args ?? {})
    const taskKey = exec?.agent?.id ?? 'default'
    const windowKey = this.windowKeyFor(adapter, taskKey, args)
    const profileKey = this.profileKeyFor(adapter, args)
    const session = await browser.open({ key: windowKey })

    if (options.url) {
      await browser.openUrl(session, { url: options.url }, exec?.signal)
    }

    let snapshot = await browser.snapshot(session, { limit: 1 }, exec?.signal)
    if (!adapter.matchUrl(snapshot.url || '') && !options.url) {
      throw new Error(`workbench: ${adapter.id} does not match the current page (${snapshot.url || 'blank'}); open a matching page first`)
    }
    let pageInfo = {
      url: snapshot.url || '',
      title: snapshot.title ?? '',
      taskKey: windowKey,
      profileKey,
      keyword: typeof args.keyword === 'string' ? args.keyword : undefined,
    }
    let page = this.pageContext(browser, session, pageInfo, exec)
    let sessionCheck = await this.checkSession(adapter, page)
    if (sessionCheck?.status === 'needs-human') {
      if (!this.requestHuman) throw new Error('workbench: human intervention service is unavailable')
      try {
        await browser.updateTask(session, {
          status: 'waiting-user',
          control: 'human',
          latestAction: 'waiting for human login/verification',
        })
      } catch {}
      await this.requestHuman({
        id: randomUUID(),
        taskKey: windowKey,
        adapterId: adapter.id,
        displayName: adapter.displayName,
        reason: sessionCheck.reason ?? 'login or verification required',
        url: pageInfo.url,
        timeoutMs: options.humanTimeoutMs ?? DEFAULT_HUMAN_TIMEOUT_MS,
      })
      try {
        await browser.updateTask(session, {
          status: 'running',
          control: 'agent',
          latestAction: 'human completed; resuming',
        })
      } catch {}
      if (options.url) {
        await browser.openUrl(session, { url: options.url }, exec?.signal)
      }
      snapshot = await browser.snapshot(session, { limit: 1 }, exec?.signal)
      pageInfo = {
        url: snapshot.url || '',
        title: snapshot.title ?? '',
        taskKey: windowKey,
        profileKey,
        keyword: typeof args.keyword === 'string' ? args.keyword : undefined,
      }
      page = this.pageContext(browser, session, pageInfo, exec)
      sessionCheck = await this.checkSession(adapter, page)
      if (sessionCheck?.status === 'needs-human') {
        throw new Error(`workbench: ${adapter.id} still requires human intervention: ${sessionCheck.reason ?? 'login required'}`)
      }
    }

    const extracted = await adapter.extract(page, args)
    const rows = Array.isArray(extracted?.rows) ? extracted.rows.slice(0, MAX_ROWS) : []
    // Adapters may keep private helper fields (they start with "_") for sorting
    // and filtering. They must not leak into the model-facing tool output, and
    // they may contain undefined values that are not lossless JSON.
    const publicRows = rows.map(row => Object.fromEntries(
      Object.entries(row ?? {}).filter(([key]) => !key.startsWith('_')),
    ))
    const schema = extracted?.schema ?? adapter.getResultSchema()
    const columns = Array.isArray(schema?.columns) ? schema.columns : []
    const title = schema?.title ?? adapter.displayName
    const capturedAt = new Date().toISOString()
    const result = {
      adapterId: adapter.id,
      title,
      columns,
      rows: publicRows,
      count: publicRows.length,
      capturedAt,
      sourceUrl: page.url,
    }
    await this.publishResult(result)
    return {
      adapterId: adapter.id,
      title,
      count: publicRows.length,
      columns,
      rows: publicRows,
      capturedAt,
      sourceUrl: page.url,
    }
  }
}