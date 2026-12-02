import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, unlinkSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const DSH_HOME = process.env.DSH_HOME || join(homedir(), '.dsh')
const PROFILE = 'workbench'
const PROFILE_DIR = join(DSH_HOME, 'profiles', PROFILE)
const ADAPTERS_DIR = join(ROOT, 'adapters')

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

function linkPackage(linkName, target, force = false) {
  const linkPath = join(modulesDir, linkName)
  if (linkExists(linkPath) && !force) {
    console.log(`保留已存在的链接：${linkPath}`)
    return
  }
  if (linkExists(linkPath) && force) {
    const stat = lstatSync(linkPath, { throwIfNoEntry: false })
    if (stat?.isSymbolicLink()) unlinkSync(linkPath)
    else rmSync(linkPath, { recursive: true, force: true })
    console.log(`更新链接：${linkPath}`)
  }
  symlinkSync(target, linkPath, 'junction')
  console.log(`已链接 ${linkPath} -> ${target}`)
}

linkPackage('dsh-browser-plus', join(ROOT, 'node_modules', 'dsh-browser-plus'), true)
linkPackage('workbench-platform', resolve(ROOT, 'platform'), true)

// Business adapters are self-contained directories under adapters/. The setup
// script only reads each package.json's name; it never hardcodes an adapter.
const adapterDirs = existsSync(ADAPTERS_DIR)
  ? readdirSync(ADAPTERS_DIR).map(name => join(ADAPTERS_DIR, name)).filter(dir => existsSync(join(dir, 'package.json')))
  : []
for (const dir of adapterDirs) {
  const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  if (!manifest.name) {
    console.warn(`跳过没有 name 的 adapter：${dir}`)
    continue
  }
  linkPackage(manifest.name, dir, true)
}
if (adapterDirs.length === 0) console.log('未发现业务 adapter；平台仍可启动。')

console.log('')
console.log('下一步：')
console.log('  1) 确认 dsh 模型凭据已在 ' + DSH_HOME + ' 配置好（复用现有 .credentials.yaml）')
console.log('  2) 在项目目录运行：npm start')
console.log('  3) 在右侧 dsh 对话框里让 Agent 打开公开页并调用业务工具')