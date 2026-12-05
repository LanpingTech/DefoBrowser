import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { extname, join, relative } from 'node:path'

const ROOT = join(import.meta.dirname, '..')
const ROOTS = ['electron', 'platform', 'adapters', 'scripts', 'skills', 'benchmarks', 'research', 'tests']
const EXTENSIONS = new Set(['.js', '.mjs', '.cjs'])
const SKIP_DIRS = new Set(['node_modules', 'dist', 'logs', '.git', 'docs'])

function collect(dir) {
  const files = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue
      files.push(...collect(join(dir, entry.name)))
      continue
    }
    if (entry.isFile() && EXTENSIONS.has(extname(entry.name))) files.push(join(dir, entry.name))
  }
  return files
}

const files = ROOTS.flatMap(root => collect(join(ROOT, root)))
  .map(file => relative(ROOT, file).replaceAll('\\', '/'))
  .sort()

let failed = 0
for (const relativeFile of files) {
  const result = spawnSync(process.execPath, ['--check', join(ROOT, relativeFile)], {
    encoding: 'utf8',
    windowsHide: true,
  })
  if (result.status === 0) {
    console.log(`ok ${relativeFile}`)
  } else {
    failed += 1
    console.error(`FAIL ${relativeFile}`)
    if (result.stdout) console.error(result.stdout.trim())
    if (result.stderr) console.error(result.stderr.trim())
  }
}

if (failed > 0) {
  console.error(`\n${failed} file(s) failed syntax check`)
  process.exit(1)
}
console.log(`\n${files.length} files passed syntax check`)