// 开发版图标补丁。
//
// 背景：开发版跑的是 node_modules 里的 electron.exe，Windows 任务栏显示的是
// 这个可执行文件的图标，所以开发阶段看到的一直是 Electron 的原子图标；
// 装好的正式版（Defo Browser.exe）由 scripts/patch-exe-resources.cjs 换过图标，
// 不会有这个问题。
//
// 这里做的是同一件事，只是作用在开发机上那一份 electron.exe 上：
//   1. 把图标资源换成 assets/defo.ico；
//   2. 把版本信息里的产品名换成 Defo智能浏览器。
//
// 安全约束：
//   - 幂等：图标没变且已经打过就跳过，重复执行不会反复改写 150MB 的文件；
//   - 写之前留备份，写完重新读回来校验，校验不过立刻从备份还原；
//   - 失败只告警不阻断（图标是外观问题，不该让 npm install 挂掉）。

const fs = require('fs')
const path = require('path')
const { createHash } = require('crypto')

const ROOT = path.join(__dirname, '..')
const EXE = path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe')
const BACKUP = `${EXE}.defo-orig`
const MARKER = `${EXE}.defo-icon.json`
const ICON = path.join(ROOT, 'assets', 'defo.ico')
const STRICT = process.argv.includes('--strict')

function iconHash() {
  return createHash('sha256').update(fs.readFileSync(ICON)).digest('hex')
}

function readMarker() {
  try {
    return JSON.parse(fs.readFileSync(MARKER, 'utf8'))
  } catch {
    return null
  }
}

function exeSignature() {
  const stat = fs.statSync(EXE)
  return { size: stat.size, mtimeMs: stat.mtimeMs }
}

function isUpToDate() {
  const marker = readMarker()
  if (!marker) return false
  if (marker.icon !== iconHash()) return false
  let signature
  try {
    signature = exeSignature()
  } catch {
    return false
  }
  return marker.exeSize === signature.size && marker.exeMtime === signature.mtimeMs
}

function warn(message) {
  console.warn(`[dev-icon] ${message}`)
}

function writeWithRetry(file, buffer) {
  let lastError
  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      fs.writeFileSync(file, buffer)
      return true
    } catch (error) {
      lastError = error
    }
  }
  throw lastError
}

async function patch() {
  if (!fs.existsSync(EXE)) {
    warn('找不到本地 electron.exe，跳过（安装版不受影响）')
    return false
  }
  if (!fs.existsSync(ICON)) {
    warn('缺少 assets/defo.ico，跳过')
    return false
  }
  if (isUpToDate()) {
    console.log('[dev-icon] 本地 electron.exe 已是 Defo 图标，跳过')
    return false
  }

  const { load } = require('resedit/cjs')
  const ResEdit = await load()
  const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(ICON))
  const exe = ResEdit.NtExecutable.from(fs.readFileSync(EXE), { ignoreCert: true })
  const res = ResEdit.NtExecutableResource.from(exe)
  const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries)
  const iconId = groups.some(group => Number(group.id) === 101) ? 101 : groups[0]?.id
  if (iconId === undefined) {
    warn('electron.exe 里没有可替换的图标组，跳过')
    return false
  }
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
    res.entries,
    iconId,
    1033,
    iconFile.icons.map(icon => icon.data),
  )
  const versionInfo = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0]
  if (versionInfo !== undefined) {
    let pkg = {}
    try {
      pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
    } catch {}
    const version = String(pkg.version || '0.0.0').split('.').map(Number).slice(0, 4)
    while (version.length < 4) version.push(0)
    versionInfo.setFileVersion(version[0], version[1], version[2], version[3], 1033)
    versionInfo.setProductVersion(version[0], version[1], version[2], version[3], 1033)
    versionInfo.setStringValues(
      { lang: 1033, codepage: 1200 },
      {
        FileDescription: 'Defo智能浏览器',
        CompanyName: '览平科技工作室',
        ProductName: 'Defo智能浏览器',
        LegalCopyright: 'Copyright © 2026 览平科技工作室',
        InternalName: 'Defo智能浏览器',
        OriginalFilename: 'electron.exe',
      },
    )
    versionInfo.outputToResourceEntries(res.entries)
  }
  res.outputResource(exe)
  const output = Buffer.from(exe.generate())

  // 先留备份：万一写坏了还能还原回能跑的 electron.exe。
  try {
    if (!fs.existsSync(BACKUP)) fs.copyFileSync(EXE, BACKUP)
  } catch (error) {
    warn(`备份失败：${String(error?.message || error)}`)
    return false
  }

  try {
    writeWithRetry(EXE, output)
  } catch (error) {
    warn(`写入失败：${String(error?.message || error)}`)
    try { fs.copyFileSync(BACKUP, EXE) } catch {}
    return false
  }

  // 回读校验：图标数量与版本信息都要对上，对不上就还原。
  try {
    const check = ResEdit.NtExecutable.from(fs.readFileSync(EXE), { ignoreCert: true })
    const checkRes = ResEdit.NtExecutableResource.from(check)
    const checkGroups = ResEdit.Resource.IconGroupEntry.fromEntries(checkRes.entries)
    const checkGroup = checkGroups.find(group => Number(group.id) === Number(iconId))
    const iconOk = Boolean(checkGroup) && checkGroup.icons.length === iconFile.icons.length
    const checkVersion = ResEdit.Resource.VersionInfo.fromEntries(checkRes.entries)[0]
    const nameOk = checkVersion === undefined
      || String(checkVersion.getStringValues({ lang: 1033, codepage: 1200 })?.ProductName || '').includes('Defo')
    if (!iconOk || !nameOk) throw new Error('校验不通过')
  } catch (error) {
    warn(`校验失败，已还原原始 electron.exe：${String(error?.message || error)}`)
    try { fs.copyFileSync(BACKUP, EXE) } catch {}
    return false
  }

  const signature = exeSignature()
  try {
    fs.writeFileSync(MARKER, `${JSON.stringify({
      icon: iconHash(),
      exeSize: signature.size,
      exeMtime: signature.mtimeMs,
      iconId: Number(iconId),
      patchedAt: new Date().toISOString(),
    }, null, 2)}\n`, 'utf8')
    fs.rmSync(BACKUP, { force: true })
  } catch {}

  console.log('[dev-icon] 已把本地 electron.exe 的图标换成 Defo，任务栏不再显示 Electron 图标')
  return true
}

patch()
  .then((changed) => {
    if (!changed && STRICT && !isUpToDate()) process.exitCode = 1
  })
  .catch((error) => {
    warn(String(error?.message || error))
    if (STRICT) process.exitCode = 1
  })
