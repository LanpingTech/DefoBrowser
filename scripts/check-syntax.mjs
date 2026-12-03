import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(import.meta.dirname, '..')
const files = [
  'benchmarks/bridge-bench.mjs',
  'benchmarks/real-tasks.mjs',
  'electron/agent-server.js',
  'electron/agent-policy.js',
  'electron/selector-cache.js',
  'electron/page-query.js',
  'electron/bridge-server.js',
  'electron/export.js',
  'electron/login-profiles.js',
  'electron/main.js',
  'electron/rail.js',
  'electron/rail-preload.cjs',
  'electron/confirm.js',
  'electron/confirm-preload.cjs',
  'electron/topbar.js',
  'electron/topbar-preload.cjs',
  'electron/view-host.js',
  'platform/adapters.js',
  'platform/bridge-host.js',
  'platform/index.js',
  'platform/provider.js',
  'scripts/e2e-update.mjs',
  'scripts/build-win-installer.mjs',
  'scripts/import-chrome-cookies.mjs',
  'scripts/patch-dsh-browser-plus.mjs',
  'scripts/setup.mjs',
  'skills/defo-browser/scripts/defo-agent.mjs',
  'skills/defo-browser/scripts/defo-mcp.mjs',
]

const adapterRoot = join(ROOT, 'adapters')
if (existsSync(adapterRoot)) {
  for (const name of readdirSync(adapterRoot).sort()) {
    const entry = join(adapterRoot, name, 'index.js')
    if (existsSync(entry)) files.push(`adapters/${name}/index.js`)
  }
}

let failed = 0
for (const relative of files) {
  const result = spawnSync(process.execPath, ['--check', join(ROOT, relative)], {
    encoding: 'utf8',
    windowsHide: true,
  })
  if (result.status === 0) {
    console.log(`ok ${relative}`)
  } else {
    failed += 1
    console.error(`FAIL ${relative}`)
    if (result.stdout) console.error(result.stdout.trim())
    if (result.stderr) console.error(result.stderr.trim())
  }
}

if (failed > 0) {
  console.error(`\n${failed} file(s) failed syntax check`)
  process.exit(1)
}
console.log(`\n${files.length} files passed syntax check`)