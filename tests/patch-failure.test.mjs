import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

const SCRIPT = join(import.meta.dirname, '..', 'scripts', 'patch-dsh-browser-plus.mjs')

function patchableSource() {
  return [
    '        const snapshotId = `snapshot:${randomUUID()}`;',
    '                ...element.frame !== undefined ? { frame: element.frame } : {},',
    '            elements: value.elements.map(({ path: _path, fingerprint: _fingerprint, ...element }) => element),',
    "        const point = await this.resolveSnapshotTarget(tab, request, 'center', signal);",
    '            const body = built.body;',
    '        // Electron installs no native context menu',
    "        await this.dispatchInput(handle, 'Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button, clickCount: 2, modifiers }, signal);",
    '    close(session) {',
    '        const existing = this.sessions.get(session);',
    '        if (existing !== undefined) {',
    '            this.sessions.delete(session);',
    '        this.sessionsByTask.set(taskKey, id);',
  ].join('\n')
}

test('fails locally when the patch anchor is missing', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-patch-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'provider.js')
  writeFileSync(file, 'export const provider = true\n')
  const result = spawnSync(process.execPath, [SCRIPT], {
    env: { ...process.env, DEFO_PATCH_PROVIDER_FILE: file, DEFO_PATCH_ALLOW_DEGRADE: '' },
    encoding: 'utf8',
  })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /锚点缺失/)
})

test('applies every patch and passes verify', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-patch-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'provider.js')
  writeFileSync(file, patchableSource())
  const apply = spawnSync(process.execPath, [SCRIPT], {
    env: { ...process.env, DEFO_PATCH_PROVIDER_FILE: file },
    encoding: 'utf8',
  })
  assert.equal(apply.status, 0)
  assert.match(apply.stdout, /已应用/)
  const verify = spawnSync(process.execPath, [SCRIPT, '--verify'], {
    env: { ...process.env, DEFO_PATCH_PROVIDER_FILE: file },
    encoding: 'utf8',
  })
  assert.equal(verify.status, 0)
  const again = spawnSync(process.execPath, [SCRIPT], {
    env: { ...process.env, DEFO_PATCH_PROVIDER_FILE: file },
    encoding: 'utf8',
  })
  assert.equal(again.status, 0)
  assert.match(again.stdout, /已经应用/)
})

test('fails in verify mode when only the marker remains', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-patch-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'provider.js')
  writeFileSync(file, '// DEFO_OOPIF_PATCH already applied\n')
  const result = spawnSync(process.execPath, [SCRIPT, '--verify'], {
    env: { ...process.env, DEFO_PATCH_PROVIDER_FILE: file },
    encoding: 'utf8',
  })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /CI 校验失败/)
})

test('fails in verify mode when the patch is not applied', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-patch-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'provider.js')
  writeFileSync(file, patchableSource())
  const result = spawnSync(process.execPath, [SCRIPT, '--verify'], {
    env: { ...process.env, DEFO_PATCH_PROVIDER_FILE: file },
    encoding: 'utf8',
  })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /CI 校验失败/)
})

test('fails when the dependency is missing', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-patch-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const result = spawnSync(process.execPath, [SCRIPT], {
    env: { ...process.env, DEFO_PATCH_PROVIDER_FILE: join(dir, 'missing.js'), DEFO_PATCH_ALLOW_DEGRADE: '' },
    encoding: 'utf8',
  })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /依赖未安装/)
})

test('fails when writing the patched dependency fails', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-patch-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'provider.js')
  writeFileSync(file, patchableSource())
  const result = spawnSync(process.execPath, [SCRIPT], {
    env: {
      ...process.env,
      DEFO_PATCH_PROVIDER_FILE: file,
      DEFO_PATCH_ALLOW_DEGRADE: '',
      DEFO_PATCH_TEST_WRITE_FAIL: '1',
    },
    encoding: 'utf8',
  })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /写入失败/)
})

test('allows local downgrade only with the explicit escape flag', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'defo-patch-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'provider.js')
  writeFileSync(file, 'export const provider = true\n')
  const result = spawnSync(process.execPath, [SCRIPT], {
    env: { ...process.env, DEFO_PATCH_PROVIDER_FILE: file, DEFO_PATCH_ALLOW_DEGRADE: '1' },
    encoding: 'utf8',
  })
  assert.equal(result.status, 0)
  assert.match(result.stderr, /锚点缺失/)
})