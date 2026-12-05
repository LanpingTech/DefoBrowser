import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { installerDefines } from './installer-version.mjs'

const ROOT = join(import.meta.dirname, '..')
const version = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version

function run(command, args) {
  const result = spawnSync(command, args, { cwd: ROOT, stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}

run(process.execPath, [join(ROOT, 'node_modules', 'electron-builder', 'cli.js'), '--win', 'dir', '--publish', 'never'])

const isccCandidates = [
  process.env.INNO_SETUP_ISCC,
  join(process.env.LOCALAPPDATA ?? '', 'Programs', 'Inno Setup 6', 'ISCC.exe'),
  join(process.env['ProgramFiles(x86)'] ?? '', 'Inno Setup 6', 'ISCC.exe'),
  join(process.env.ProgramFiles ?? '', 'Inno Setup 6', 'ISCC.exe'),
].filter(Boolean)
const iscc = isccCandidates.find(candidate => existsSync(candidate))
if (!iscc) {
  console.error('Inno Setup 6 not found. Install it or set INNO_SETUP_ISCC to ISCC.exe.')
  process.exit(1)
}

run(iscc, [...installerDefines(version), join(ROOT, 'installer', 'defo-setup.iss')])
const installer = join(ROOT, 'dist', `Defo-Setup-${version}.exe`)
if (!existsSync(installer)) {
  console.error(`installer was not created: ${installer}`)
  process.exit(1)
}
console.log(`installer: ${installer}`)