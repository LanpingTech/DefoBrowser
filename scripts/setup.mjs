import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, realpathSync, renameSync, rmSync, symlinkSync, unlinkSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const DSH_HOME = process.env.DSH_HOME || join(homedir(), '.dsh')
const PROFILE = 'workbench'
const PROFILE_DIR = join(DSH_HOME, 'profiles', PROFILE)
const ADAPTERS_DIR = join(ROOT, 'adapters')
const COPY_MODE = process.env.WORKBENCH_DISTRIBUTION === '1'

if (!existsSync(join(ROOT, 'node_modules', 'dsh-browser-plus'))) {
  console.error('缺少依赖：先在项目目录执行 npm install')
  process.exit(1)
}

const { prepareProfile } = await import('@deepseek-ai/dsh/profile-boot')

if (existsSync(join(PROFILE_DIR, 'package.json'))) {
  console.log(`profile 已存在，保留现有文件：${PROFILE_DIR}`)
} else {
  const profile = prepareProfile(PROFILE, true, 'web')
  console.log(`已从 web 模板创建 profile：${profile.dir}`)
}

const modulesDir = join(PROFILE_DIR, 'node_modules')
mkdirSync(modulesDir, { recursive: true })

function linkExists(linkPath) {
  return existsSync(linkPath) || lstatSync(linkPath, { throwIfNoEntry: false }) !== undefined
}

const linkedPaths = []

function linkPackage(linkName, target, force = false) {
  const linkPath = join(modulesDir, linkName)
  linkedPaths.push(linkPath)
  if (linkExists(linkPath)) {
    let current
    try { current = resolve(dirname(linkPath), readlinkSync(linkPath)) } catch {}
    if (current && resolve(current).toLowerCase() === resolve(target).toLowerCase()) {
      console.log(`保留已存在的链接：${linkPath}`)
      return
    }
    if (!force) {
      console.log(`保留已存在的链接：${linkPath}`)
      return
    }
    const stat = lstatSync(linkPath, { throwIfNoEntry: false })
    if (stat?.isSymbolicLink()) unlinkSync(linkPath)
    else rmSync(linkPath, { recursive: true, force: true })
    console.log(`更新链接：${linkPath}`)
  }
  symlinkSync(target, linkPath, 'junction')
  console.log(`已链接 ${linkPath} -> ${target}`)
}

function removePath(path) {
  const stat = lstatSync(path, { throwIfNoEntry: false })
  if (!stat) return
  if (stat.isSymbolicLink()) unlinkSync(path)
  else rmSync(path, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
}

function resolveDependencyRoot(fromDir, dependency) {
  try {
    const requireFrom = createRequire(join(fromDir, 'package.json'))
    return dirname(requireFrom.resolve(`${dependency}/package.json`))
  } catch {
    return undefined
  }
}

const copiedNames = new Set()

function copyPackage(name, source) {
  if (copiedNames.has(name)) return
  copiedNames.add(name)

  const target = join(modulesDir, name)
  mkdirSync(dirname(target), { recursive: true })
  const staging = `${target}.defo-staging`
  removePath(staging)
  cpSync(source, staging, { recursive: true, dereference: true })
  removePath(target)
  try {
    renameSync(staging, target)
  } catch {
    cpSync(staging, target, { recursive: true, dereference: true })
    removePath(staging)
  }
  console.log(`已安装模块：${target}`)

  let manifest = {}
  try { manifest = JSON.parse(readFileSync(join(source, 'package.json'), 'utf8')) } catch {}
  for (const dependency of Object.keys(manifest.dependencies || {})) {
    const dependencyRoot = resolveDependencyRoot(source, dependency)
    if (!dependencyRoot) {
      console.warn(`跳过缺失依赖：${dependency}`)
      continue
    }
    let dependencyName = dependency
    try { dependencyName = JSON.parse(readFileSync(join(dependencyRoot, 'package.json'), 'utf8')).name || dependencyName } catch {}
    copyPackage(dependencyName, dependencyRoot)
  }
}

const packages = [
  ['dsh-browser-plus', join(ROOT, 'node_modules', 'dsh-browser-plus')],
  ['workbench-platform', join(ROOT, 'platform')],
  ...(existsSync(ADAPTERS_DIR)
    ? readdirSync(ADAPTERS_DIR)
      .sort()
      .map(name => join(ADAPTERS_DIR, name))
      .filter(dir => existsSync(join(dir, 'package.json')))
      .map(dir => {
        const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
        return [manifest.name, dir]
      })
      .filter(([name]) => name)
    : []),
]

if (COPY_MODE) {
  for (const [name, source] of packages) copyPackage(name, source)
} else {
  for (const [name, source] of packages) linkPackage(name, source, true)
}

if (packages.length <= 2) console.log('未发现业务 adapter；平台仍可启动。')

if (!COPY_MODE) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    let ready = true
    for (const linkPath of linkedPaths) {
      try { realpathSync.native(linkPath) } catch { ready = false; break }
    }
    if (ready) break
    await new Promise(resolve => setTimeout(resolve, 100))
  }
}

console.log('')
console.log('下一步：')
console.log('  1) 确认 dsh 模型凭据已在 ' + DSH_HOME + ' 配置好（复用现有 .credentials.yaml）')
console.log('  2) 在项目目录运行：npm start')
console.log('  3) 在右侧 dsh 对话框里让 Agent 打开公开页并调用业务工具')