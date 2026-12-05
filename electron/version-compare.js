function parseVersion(value) {
  const text = String(value ?? '').trim().replace(/^v/i, '')
  const withoutBuild = text.split('+')[0]
  const dash = withoutBuild.indexOf('-')
  const core = dash >= 0 ? withoutBuild.slice(0, dash) : withoutBuild
  const pre = dash >= 0 ? withoutBuild.slice(dash + 1) : ''
  const numbers = core.split('.').map(part => {
    const value = Number.parseInt(part, 10)
    return Number.isFinite(value) ? value : 0
  })
  return { numbers, pre: pre ? pre.split('.') : [] }
}

function compareIdentifier(left, right) {
  const leftNumeric = /^\d+$/.test(left)
  const rightNumeric = /^\d+$/.test(right)
  if (leftNumeric && rightNumeric) return Number(left) - Number(right)
  if (leftNumeric) return -1
  if (rightNumeric) return 1
  if (left === right) return 0
  return left < right ? -1 : 1
}

export function compareVersions(left, right) {
  const a = parseVersion(left)
  const b = parseVersion(right)
  const count = Math.max(a.numbers.length, b.numbers.length)
  for (let index = 0; index < count; index += 1) {
    const diff = (a.numbers[index] ?? 0) - (b.numbers[index] ?? 0)
    if (diff !== 0) return diff
  }
  if (a.pre.length === 0 && b.pre.length === 0) return 0
  if (a.pre.length === 0) return 1
  if (b.pre.length === 0) return -1
  const preCount = Math.max(a.pre.length, b.pre.length)
  for (let index = 0; index < preCount; index += 1) {
    if (a.pre[index] === undefined) return -1
    if (b.pre[index] === undefined) return 1
    const diff = compareIdentifier(a.pre[index], b.pre[index])
    if (diff !== 0) return diff
  }
  return 0
}