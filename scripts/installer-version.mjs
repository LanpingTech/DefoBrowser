export function numericInstallerVersion(version) {
  const parts = String(version ?? '')
    .split(/[.+-]/)
    .slice(0, 3)
    .map(part => Number.parseInt(part, 10) || 0)
  while (parts.length < 3) parts.push(0)
  return `${parts[0]}.${parts[1]}.${parts[2]}.0`
}

export function installerDefines(version) {
  return [
    `/DMyAppVersion=${version}`,
    `/DMyAppVersionNumeric=${numericInstallerVersion(version)}`,
  ]
}