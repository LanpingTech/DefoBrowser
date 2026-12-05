import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const file = process.env.DEFO_PATCH_PROVIDER_FILE || join(import.meta.dirname, '..', 'node_modules', 'dsh-browser-plus', 'lib', 'browser-electron', 'provider.js')
const verifyOnly = process.argv.includes('--verify')
const allowDegrade = process.env.DEFO_PATCH_ALLOW_DEGRADE === '1'
const shouldFail = verifyOnly || !allowDegrade
const marker = '// DEFO_OOPIF_PATCH'

function warn(message) {
  console.warn(`dsh-browser-plus patch: ${message}`)
}

function finish(message, code = 0) {
  if (message) console.log(`dsh-browser-plus patch: ${message}`)
  process.exit(code)
}

if (!existsSync(file)) {
  warn('依赖未安装或路径不存在，补丁未应用（可用 DEFO_PATCH_ALLOW_DEGRADE=1 允许降级）')
  finish('', shouldFail ? 1 : 0)
}

let source
try {
  source = readFileSync(file, 'utf8')
} catch (error) {
  warn(`读取失败，补丁未应用：${String(error?.message || error)}`)
  finish('', shouldFail ? 1 : 0)
}

const snapshotAnchor = '        const snapshotId = `snapshot:${randomUUID()}`;'
const snapshotInsert = `        ${marker}: merge cross-origin frame elements collected by Electron.
        if (typeof tab.handle.snapshotFrames === 'function') {
            try {
                const oopif = await tab.handle.snapshotFrames();
                for (const frame of oopif?.frames ?? []) {
                    for (const element of frame.elements ?? []) {
                        value.elements.push({
                            ref: value.elements.length + 1,
                            kind: element.kind,
                            label: element.label,
                            selector: element.selector,
                            loc: element.loc,
                            path: element.selector,
                            fingerprint: '',
                            frameToken: frame.token,
                            frameUrl: frame.url,
                        });
                    }
                }
            } catch {}
        }
        const snapshotId = \`snapshot:\${randomUUID()}\`;`

const targetAnchor = '                ...element.frame !== undefined ? { frame: element.frame } : {},'
const targetInsert = `${targetAnchor}
                ...element.frameToken !== undefined ? { frameToken: element.frameToken } : {},`

const outputAnchor = '            elements: value.elements.map(({ path: _path, fingerprint: _fingerprint, ...element }) => element),'
const outputInsert = '            elements: value.elements.map(({ path: _path, fingerprint: _fingerprint, frameToken: _frameToken, frameUrl: _frameUrl, ...element }) => element),'

const clickAnchor = "        const point = await this.resolveSnapshotTarget(tab, request, 'center', signal);"
const clickInsert = `        const record = tab.snapshots.get(request.snapshotId);
        if (record !== undefined && record.tabId === tab.id && record.epoch === tab.navigationEpoch) {
            const target = record.targets.get(request.ref);
            const targetLabel = String(target?.label ?? '');
            if (targetLabel && typeof tab.handle.requestApproval === 'function'
                && /(?:支付|付款|结账|下单|购买|提交订单|确认提交|删除|注销|解绑|发送邮件|转账|汇款|充值|提现|安装|卸载|授权登录|pay|checkout|submit|delete|remove|send|transfer|install|uninstall|login|signin)/i.test(targetLabel)) {
                const approved = await tab.handle.requestApproval({
                    category: 'interact',
                    summary: \`敏感点击：\${targetLabel}\`,
                    reason: '敏感页面操作必须人工确认',
                });
                if (approved !== true) throw new Error('用户拒绝了该操作');
            }
            if (target?.frameToken !== undefined && typeof tab.handle.clickFrame === 'function') {
                await tab.handle.clickFrame(target.frameToken, target.path);
                this.record(s, 'clickRef', { snapshotId: request.snapshotId, ref: request.ref }, true);
                return;
            }
        }
        const point = await this.resolveSnapshotTarget(tab, request, 'center', signal);`

const legacyClickInsert = `        const record = tab.snapshots.get(request.snapshotId);
        if (record !== undefined && record.tabId === tab.id && record.epoch === tab.navigationEpoch) {
            const target = record.targets.get(request.ref);
            if (target?.frameToken !== undefined && typeof tab.handle.clickFrame === 'function') {
                await tab.handle.clickFrame(target.frameToken, target.path);
                this.record(s, 'clickRef', { snapshotId: request.snapshotId, ref: request.ref }, true);
                return;
            }
        }
        const point = await this.resolveSnapshotTarget(tab, request, 'center', signal);`

const executeAnchor = '            const body = built.body;'
const executeInsert = `            const body = built.body;
            if (typeof handle.requestApproval === 'function') {
                const approved = await handle.requestApproval({
                    category: 'execute',
                    summary: '执行页面脚本',
                    reason: '执行脚本必须人工确认',
                });
                if (approved !== true) throw new Error('用户拒绝了该操作');
            }`

const clickTargetAnchor = '        // Electron installs no native context menu'
const clickTargetInsert = `        const targetLabel = String(point.target ?? '');
        if (targetLabel && typeof handle.requestApproval === 'function'
            && /(?:支付|付款|结账|下单|购买|提交订单|确认提交|删除|注销|解绑|发送邮件|转账|汇款|充值|提现|安装|卸载|授权登录|pay|checkout|submit|delete|remove|send|transfer|install|uninstall|login|signin)/i.test(targetLabel)) {
            const approved = await handle.requestApproval({
                category: 'interact',
                summary: \`敏感点击：\${targetLabel}\`,
                reason: '敏感页面操作必须人工确认',
            });
            if (approved !== true) throw new Error('用户拒绝了该操作');
        }
        // Electron installs no native context menu`

const doubleClickTargetAnchor = "        await this.dispatchInput(handle, 'Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button, clickCount: 2, modifiers }, signal);"
const doubleClickTargetInsert = `        const targetLabel = String(point.target ?? '');
        if (targetLabel && typeof handle.requestApproval === 'function'
            && /(?:支付|付款|结账|下单|购买|提交订单|确认提交|删除|注销|解绑|发送邮件|转账|汇款|充值|提现|安装|卸载|授权登录|pay|checkout|submit|delete|remove|send|transfer|install|uninstall|login|signin)/i.test(targetLabel)) {
            const approved = await handle.requestApproval({
                category: 'interact',
                summary: \`敏感点击：\${targetLabel}\`,
                reason: '敏感页面操作必须人工确认',
            });
            if (approved !== true) throw new Error('用户拒绝了该操作');
        }
${doubleClickTargetAnchor}`

const closeSessionAnchor = `    close(session) {
        const existing = this.sessions.get(session);
        if (existing !== undefined) {
            this.sessions.delete(session);`
const closeSessionInsert = `    async close(session) {
        const existing = this.sessions.get(session);
        if (existing !== undefined) {
            const tab = existing.tabs[existing.activeIndex] ?? existing.tabs[0];
            if (tab !== undefined) {
                try {
                    const url = await this.currentUrl(tab.handle);
                    if (/^https?:/i.test(url)) {
                        this.resumeUrls ??= new Map();
                        this.resumeUrls.set(existing.taskKey, url);
                    }
                } catch {}
            }
            this.sessions.delete(session);`

const openResumeAnchor = '        this.sessionsByTask.set(taskKey, id);'
const openResumeInsert = `        this.sessionsByTask.set(taskKey, id);
        const resumeUrl = this.resumeUrls?.get(taskKey);
        if (resumeUrl) {
            this.resumeUrls.delete(taskKey);
            try { await this.navigate(id, { url: resumeUrl }); } catch {}
        }`

const replacements = [
  ['snapshot', snapshotAnchor, snapshotInsert],
  ['target', targetAnchor, targetInsert],
  ['output', outputAnchor, outputInsert],
  ['click', clickAnchor, clickInsert],
  ['execute', executeAnchor, executeInsert],
  ['click-target', clickTargetAnchor, clickTargetInsert],
  ['double-click-target', doubleClickTargetAnchor, doubleClickTargetInsert],
]

const checks = [
  ['snapshot', value => value.includes(snapshotInsert)],
  ['target', value => value.includes(targetInsert)],
  ['output', value => value.includes(outputInsert)],
  ['click', value => value.includes(clickInsert)],
  ['execute', value => value.includes(executeInsert)],
  ['click-target', value => value.includes(clickTargetInsert)],
  ['double-click-target', value => value.includes(doubleClickTargetInsert)],
]

function appliedLabels(value) {
  return checks.filter(([, test]) => test(value)).map(([label]) => label)
}

function isApplied(value) {
  return appliedLabels(value).length === checks.length
}

if (!verifyOnly && !source.includes('const targetLabel = String(target?.label') && source.includes(legacyClickInsert)) {
  source = source.replace(legacyClickInsert, clickInsert)
}

const resumeWasApplied = source.includes(closeSessionInsert) || source.includes(openResumeInsert)
if (verifyOnly && resumeWasApplied) {
  warn('重置后恢复旧 URL 的补丁仍在；CI 校验失败')
  finish('', 1)
}
if (!verifyOnly && resumeWasApplied) {
  source = source.replace(closeSessionInsert, closeSessionAnchor).replace(openResumeInsert, openResumeAnchor)
}
const sourceApplied = appliedLabels(source)
if (sourceApplied.length === checks.length && !resumeWasApplied) finish('已经应用')
if (verifyOnly) {
  warn(sourceApplied.length > 0
    ? `补丁仅部分应用（${sourceApplied.join(', ')}）；CI 校验失败`
    : '补丁未应用；CI 校验失败')
  finish('', 1)
}

const applied = new Set(sourceApplied)
let patched = source
const missing = []
for (const [label, anchor, replacement] of replacements) {
  if (applied.has(label)) continue
  if (!patched.includes(anchor)) {
    missing.push(label)
    continue
  }
  patched = patched.replace(anchor, replacement)
}
if (missing.length > 0) {
  warn(`锚点缺失（${missing.join(', ')}），补丁未应用；请检查 dsh-browser-plus 版本或设置 DEFO_PATCH_ALLOW_DEGRADE=1`)
  finish('', shouldFail ? 1 : 0)
}
if (!isApplied(patched)) {
  warn('补丁内容校验失败，补丁未应用；请检查 dsh-browser-plus 版本或设置 DEFO_PATCH_ALLOW_DEGRADE=1')
  finish('', shouldFail ? 1 : 0)
}

try {
  if (process.env.DEFO_PATCH_TEST_WRITE_FAIL === '1') throw new Error('simulated write failure')
  writeFileSync(file, patched)
} catch (error) {
  warn(`写入失败，补丁未应用：${String(error?.message || error)}`)
  finish('', shouldFail ? 1 : 0)
}
finish('已应用')