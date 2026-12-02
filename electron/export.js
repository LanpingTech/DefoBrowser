import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const XLSX = require('xlsx')

function columnsOf(result) {
  const columns = Array.isArray(result?.columns) ? result.columns : []
  if (columns.length > 0) return columns
  const first = Array.isArray(result?.rows) ? result.rows[0] : undefined
  return Object.keys(first ?? {}).map(key => ({ key, label: key }))
}

function rowsOf(result) {
  const rows = Array.isArray(result?.rows) ? result.rows : []
  const columns = columnsOf(result)
  return rows.map(row => columns.map(column => {
    const value = row?.[column.key]
    if (value === null || value === undefined) return ''
    if (typeof value === 'object') return JSON.stringify(value)
    return value
  }))
}

function csvCell(value) {
  const text = String(value ?? '')
  if (/[",\r\n]/.test(text)) return '"' + text.replaceAll('"', '""') + '"'
  return text
}

export function writeCsv(filePath, result) {
  const columns = columnsOf(result)
  const lines = [
    columns.map(column => csvCell(column.label ?? column.key)).join(','),
    ...rowsOf(result).map(row => row.map(csvCell).join(',')),
  ]
  // BOM keeps Chinese headers readable when Excel opens the CSV directly.
  writeFileSync(filePath, '\ufeff' + lines.join('\r\n'), 'utf8')
}

export function writeXlsx(filePath, result) {
  const columns = columnsOf(result)
  const sheet = XLSX.utils.aoa_to_sheet([
    columns.map(column => column.label ?? column.key),
    ...rowsOf(result),
  ])
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, sheet, '结果')
  XLSX.writeFile(workbook, filePath)
}