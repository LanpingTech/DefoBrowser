import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { writeCsv, writeXlsx } from '../electron/export.js'

const result = {
  adapterId: 'fixture',
  title: '导出夹具',
  columns: [
    { key: 'rank', label: '#' },
    { key: 'title', label: '标题' },
    { key: 'price', label: '价格' },
  ],
  rows: [
    { rank: 1, title: '带,逗号 "引号" 和\n换行', price: '¥3.50' },
    { rank: 2, title: '普通行', price: '¥8.80' },
  ],
}

const csvPath = join('logs', 'export-test.csv')
const xlsxPath = join('logs', 'export-test.xlsx')
writeCsv(csvPath, result)
writeXlsx(xlsxPath, result)
assert.ok(statSync(csvPath).size > 0)
assert.ok(statSync(xlsxPath).size > 0)
const csv = readFileSync(csvPath, 'utf8')
assert.ok(csv.startsWith('\ufeff'))
assert.ok(csv.includes('"带,逗号 ""引号"" 和\n换行"'))
assert.ok(csv.includes('¥3.50'))
console.log(`export fixture: PASS (csv=${statSync(csvPath).size}B, xlsx=${statSync(xlsxPath).size}B)`)