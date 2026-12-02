const fs = require('fs')
const path = require('path')

module.exports = async function afterPack(context) {
  const { load } = require('resedit/cjs')
  const ResEdit = await load()
  const exePath = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.exe`)
  if (!fs.existsSync(exePath)) return
  const exe = ResEdit.NtExecutable.from(fs.readFileSync(exePath), { ignoreCert: true })
  const res = ResEdit.NtExecutableResource.from(exe)
  const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(path.join(__dirname, '..', 'assets', 'defo.ico')))
  const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries)
  const iconId = groups.some(group => Number(group.id) === 101) ? 101 : groups[0]?.id
  if (iconId !== undefined) {
    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
      res.entries,
      iconId,
      1033,
      iconFile.icons.map(icon => icon.data),
    )
  }
  const versionInfo = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0]
  if (versionInfo !== undefined) {
    versionInfo.setFileVersion(0, 1, 0, 0, 1033)
    versionInfo.setProductVersion(0, 1, 0, 0, 1033)
    versionInfo.setStringValues(
      { lang: 1033, codepage: 1200 },
      {
        FileDescription: 'Defo智能浏览器',
        CompanyName: '览平科技工作室',
        ProductName: 'Defo智能浏览器',
        LegalCopyright: 'Copyright © 2026 览平科技工作室',
        InternalName: 'Defo智能浏览器',
        OriginalFilename: path.basename(exePath),
      },
    )
    versionInfo.outputToResourceEntries(res.entries)
  }
  res.outputResource(exe)
  const output = Buffer.from(exe.generate())
  let lastError
  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      fs.writeFileSync(exePath, output)
      return
    } catch (error) {
      lastError = error
      await new Promise((resolve) => setTimeout(resolve, 500))
    }
  }
  throw lastError
}