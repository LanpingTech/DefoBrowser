import { tmpdir } from 'node:os'
import { ElectronBrowserProvider } from 'dsh-browser-plus/browser-electron'

export const name = 'workbench-browser'
export const inject = ['browser', 'workbenchShell']

export function apply(ctx) {
  const host = ctx.workbenchShell?.viewHost
  if (!host) throw new Error('workbench-browser: workbenchShell.viewHost is unavailable')

  const workspace = ctx.get('sandboxPolicy')?.workspaceRoot
  const roots = [...new Set([workspace, process.cwd(), tmpdir()].filter(Boolean))]
  const provider = new ElectronBrowserProvider(host, {
    httpOnly: true,
    snapshotMaxElements: 80,
    writeRoots: roots,
    readRoots: roots,
  })
  const unregister = ctx.browser.registerBrowserProvider(provider)
  process.stderr.write('[workbench-browser] ElectronBrowserProvider registered\n')
  ctx.effect(() => () => {
    unregister()
  }, 'workbench-browser: provider registration')
}