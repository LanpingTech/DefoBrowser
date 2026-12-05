import { existsSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { SiteAdapterRegistry } from './adapters.js'
import { ShellViewHost } from './bridge-host.js'

export const name = 'workbench-platform'
export const inject = ['tools', 'systemPrompt']

const HUMAN_DIR = process.env.WORKBENCH_HUMAN_DIR
const DEFAULT_HUMAN_TIMEOUT_MS = 15 * 60 * 1000

export async function waitForHumanDecision({ dir, id, timeoutMs = DEFAULT_HUMAN_TIMEOUT_MS, pollMs = 1000, wait = delay } = {}) {
  if (!dir || !id) throw new Error('workbench: human directory and request id are required')
  const doneFile = join(dir, `${id}.done`)
  const cancelFile = join(dir, `${id}.cancel`)
  const deadline = Date.now() + (Number(timeoutMs) || DEFAULT_HUMAN_TIMEOUT_MS)
  while (Date.now() < deadline) {
    if (existsSync(cancelFile)) {
      try { unlinkSync(cancelFile) } catch {}
      try { unlinkSync(doneFile) } catch {}
      throw new Error('human intervention cancelled')
    }
    if (existsSync(doneFile)) {
      try { unlinkSync(doneFile) } catch {}
      return { status: 'done' }
    }
    await wait(pollMs)
  }
  throw new Error('workbench: human intervention timed out')
}

export function apply(ctx) {
  const baseUrl = process.env.WORKBENCH_BRIDGE_URL
  const token = process.env.WORKBENCH_BRIDGE_TOKEN
  if (!baseUrl || !token) {
    throw new Error('workbench-platform: WORKBENCH_BRIDGE_URL / WORKBENCH_BRIDGE_TOKEN are missing')
  }

  process.stderr.write(`[workbench-platform] mounted bridge=${baseUrl}\n`)
  ctx.systemPrompt.section({
    name: 'workbench:browser-simple',
    order: 450,
    text: 'When the user only asks to open, visit, or navigate to a page, call browser_open once with the final URL and then reply. Do not snapshot, screenshot, extract, or verify the page unless the user asks for it.',
  })
  const viewHost = new ShellViewHost({ baseUrl, token })
  const shell = {
    viewHost,
    webUrl: undefined,
    pushWebUrl(url) {
      if (typeof url !== 'string' || url === '') return
      shell.webUrl = url
      void viewHost.request('/web-url', { url }).catch(() => {})
    },
  }

  async function requestHuman(request) {
    if (!HUMAN_DIR) throw new Error('workbench: WORKBENCH_HUMAN_DIR is not set')
    try {
      await viewHost.request('/human', request)
    } catch (error) {
      throw new Error(`workbench: could not notify the shell about human intervention: ${String(error)}`)
    }
    process.stderr.write(`[workbench-platform] waiting for human: ${request.id} (${request.adapterId})\n`)
    try {
      await waitForHumanDecision({ dir: HUMAN_DIR, id: request.id, timeoutMs: request.timeoutMs })
      process.stderr.write(`[workbench-platform] human completed: ${request.id}\n`)
    } catch (error) {
      if (/cancelled/.test(String(error?.message ?? ''))) {
        process.stderr.write(`[workbench-platform] human intervention cancelled: ${request.id}\n`)
      }
      throw error
    }
  }

  const siteAdapters = new SiteAdapterRegistry(ctx, {
    loginProfilesPath: process.env.WORKBENCH_LOGIN_PROFILES,
    publishResult: async (result) => {
      try {
        await viewHost.request('/result', result)
      } catch (error) {
        ctx.logger?.warn?.(`workbench-platform: result publish failed: ${String(error)}`)
      }
    },
    requestHuman,
  })

  ctx.provide('workbenchShell', shell)
  ctx.provide('siteAdapters', siteAdapters)
  process.stderr.write('[workbench-platform] siteAdapters ready\n')

  // The authentication plugin contributes the tokenized Web UI URL through this
  // event. Read the entries after every synchronous listener has appended its
  // contribution, then hand the URL to the Electron shell.
  ctx.on('webserver/entry-url', (_baseUrl, entries) => {
    process.stderr.write(`[workbench-platform] entry-url entries=${Array.isArray(entries) ? entries.length : 'n/a'}\n`)
    queueMicrotask(() => {
      const entry = Array.isArray(entries)
        ? entries.find(item => item && item.open === true) ?? entries.find(item => item && item.url)
        : undefined
      if (entry?.url) shell.pushWebUrl(entry.url)
    })
  })

  ctx.effect(() => () => {
    shell.webUrl = undefined
  }, 'workbench-platform: shell lifetime')
}