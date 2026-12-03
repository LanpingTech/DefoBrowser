import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const file = join(import.meta.dirname, '..', 'node_modules', 'dsh-browser-plus', 'lib', 'browser-electron', 'provider.js')
let source = readFileSync(file, 'utf8')
const marker = '// DEFO_OOPIF_PATCH'
if (source.includes(marker)) {
  console.log('dsh-browser-plus OOPIF patch already applied')
  process.exit(0)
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

if (!source.includes(snapshotAnchor)) throw new Error('snapshot anchor not found')
source = source.replace(snapshotAnchor, snapshotInsert)

const targetAnchor = `                ...element.frame !== undefined ? { frame: element.frame } : {},`
if (!source.includes(targetAnchor)) throw new Error('target anchor not found')
source = source.replace(targetAnchor, `${targetAnchor}
                ...element.frameToken !== undefined ? { frameToken: element.frameToken } : {},`)

const outputAnchor = `            elements: value.elements.map(({ path: _path, fingerprint: _fingerprint, ...element }) => element),`
if (!source.includes(outputAnchor)) throw new Error('output anchor not found')
source = source.replace(outputAnchor, `            elements: value.elements.map(({ path: _path, fingerprint: _fingerprint, frameToken: _frameToken, frameUrl: _frameUrl, ...element }) => element),`)

const clickAnchor = `        const point = await this.resolveSnapshotTarget(tab, request, 'center', signal);`
if (!source.includes(clickAnchor)) throw new Error('click anchor not found')
source = source.replace(clickAnchor, `        const record = tab.snapshots.get(request.snapshotId);
        if (record !== undefined && record.tabId === tab.id && record.epoch === tab.navigationEpoch) {
            const target = record.targets.get(request.ref);
            if (target?.frameToken !== undefined && typeof tab.handle.clickFrame === 'function') {
                await tab.handle.clickFrame(target.frameToken, target.path);
                this.record(s, 'clickRef', { snapshotId: request.snapshotId, ref: request.ref }, true);
                return;
            }
        }
        const point = await this.resolveSnapshotTarget(tab, request, 'center', signal);`)

writeFileSync(file, source)
console.log('applied dsh-browser-plus OOPIF patch')