import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { auditClaims, buildAutoCitationReport, checkCitations, citationSummary } from '../electron/citation-check.js'

const ROOT = join(import.meta.dirname, '..')

test('detects URL and title citations independently of the answer style', () => {
  const results = checkCitations('结论见 [示例页面](https://example.com/a)，另一条没有出处。', [
    { title: '示例页面', url: 'https://example.com/a' },
    { title: '另一个页面', url: 'https://example.com/b' },
  ])
  assert.equal(results[0].cited, true)
  assert.equal(results[0].matchedBy, 'url')
  assert.equal(results[1].cited, false)
  assert.deepEqual(citationSummary(results), { total: 2, cited: 1, missing: 1 })
})

test('matches a title when the URL is hidden behind a link label', () => {
  const results = checkCitations('参见「示例页面」中的说明。', [
    { title: '示例页面', url: 'https://example.com/a' },
  ])
  assert.equal(results[0].cited, true)
  assert.equal(results[0].matchedBy, 'title')
})

test('does not treat very short titles as citations', () => {
  const results = checkCitations('A 答案', [{ title: 'A', url: 'https://example.com/a' }])
  assert.equal(results[0].cited, false)
})

test('flags long sentences without a source and unknown links', () => {
  const sources = [{ title: '示例页面', url: 'https://example.com/a' }]
  const audit = auditClaims('结论见 [示例页面](https://example.com/a)。这是一句没有任何来源的长结论，应该被标记出来。另一个链接 https://other.example/b 也不在来源里。', sources)
  assert.equal(audit.uncitedCount, 2)
  assert.equal(audit.unknownLinks.includes('https://other.example/b'), true)
})

test('builds an automatic report for cited, uncited and unknown-link answers', () => {
  const sources = [{ title: '示例页面', url: 'https://example.com/a' }]
  const cited = buildAutoCitationReport('结论见 [示例页面](https://example.com/a)。', sources)
  assert.equal(cited.level, 'ok')
  assert.deepEqual(cited.summary, { total: 1, cited: 1, missing: 0 })
  assert.equal(cited.audit.uncitedCount, 0)
  assert.equal(cited.headline, '引用来源 1/1 已标注')

  const uncited = buildAutoCitationReport('这是一段没有任何来源的长结论，因此需要提示用户补充出处。', sources)
  assert.equal(uncited.level, 'notice')
  assert.equal(uncited.summary.cited, 0)
  assert.ok(uncited.audit.uncitedCount >= 1)
  assert.match(uncited.headline, /未标注/)

  const unknown = buildAutoCitationReport('示例页面给出了结论。另一个链接 https://other.example/b 不在本次来源里。', sources)
  assert.equal(unknown.level, 'warning')
  assert.deepEqual(unknown.audit.unknownLinks, ['https://other.example/b'])
  assert.match(unknown.headline, /链接不在来源中/)

  assert.equal(buildAutoCitationReport('', sources), undefined)
  assert.equal(buildAutoCitationReport('有答案', []), undefined)
})

test('auto citation runs after a completed turn and keeps the manual report entry', () => {
  const main = readFileSync(join(ROOT, 'electron', 'main.js'), 'utf8')
  const rail = readFileSync(join(ROOT, 'electron', 'rail.js'), 'utf8')
  assert.match(main, /pendingAutoCitation/)
  assert.match(main, /async function checkAutoCitations/)
  assert.match(main, /buildAutoCitationReport\(answer, pending\.sources\)/)
  assert.match(main, /lastEnd < 0 \|\| lastStart > lastEnd/)
  assert.match(main, /workbench:citation-report/)
  assert.match(main, /\{ label: '校验最近答案出处', click: \(\) => \{ void verifyCitations\(\) \} \}/)
  assert.match(rail, /renderCitationReport\(report\)/)
  assert.match(rail, /查看完整报告/)
})
