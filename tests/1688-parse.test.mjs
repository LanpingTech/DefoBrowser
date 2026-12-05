import { test } from 'node:test'
import assert from 'node:assert/strict'
import { matchesSiteUrl, parseRows } from '../adapters/1688/index.js'

const raw = [
  {
    offerId: '1001',
    title: '硅胶手机壳 全包防摔',
    priceText: '¥3.20',
    cardText: '硅胶手机壳 全包防摔 ¥3.20 2件起批 广东 深圳 深圳华强科技有限公司',
    locationText: '广东 深圳',
    href: 'https://detail.1688.com/offer/1001.html',
  },
  {
    offerId: '1002',
    title: '透明手机壳 批发',
    priceText: '¥2.80',
    cardText: '透明手机壳 批发 ¥2.80 10件起批 浙江 金华 义乌小商品商行',
    locationText: '浙江 金华',
    href: 'https://detail.1688.com/offer/1002.html',
  },
  {
    offerId: '1003',
    title: '无价格手机壳',
    priceText: '面议',
    cardText: '无价格手机壳 面议 广东 东莞 东莞精密制造厂',
    locationText: '广东 东莞',
    href: 'https://detail.1688.com/offer/1003.html',
  },
]

test('all keyword terms must match the title', () => {
  const rows = parseRows(raw, { keyword: '手机壳 防摔', topN: 10 })
  assert.deepEqual(rows.map(row => row._offerId), ['1001'])
  const anyRows = parseRows(raw, { keyword: '手机壳 防摔', keywordMode: 'any', topN: 10 })
  assert.deepEqual(anyRows.map(row => row._offerId), ['1001', '1002', '1003'])
})

test('items without a price cannot bypass a price filter', () => {
  const minimum = parseRows(raw, { minPrice: 1, topN: 10 })
  assert.deepEqual(minimum.map(row => row._offerId), ['1001', '1002'])
  const maximum = parseRows(raw, { maxPrice: 5, topN: 10 })
  assert.deepEqual(maximum.map(row => row._offerId), ['1001', '1002'])
})

test('range prices do not bypass maxPrice', () => {
  const range = {
    offerId: '2002',
    title: '区间价格商品',
    priceText: '¥10-20',
    cardText: '区间价格商品 1件起批',
    href: 'https://detail.1688.com/offer/2002.html',
  }
  assert.deepEqual(parseRows([range], { maxPrice: 15, topN: 10 }), [])
  assert.deepEqual(parseRows([range], { maxPrice: 25, topN: 10 }).map(row => row._offerId), ['2002'])
})

test('site matching uses exact domains and explicit subdomains', () => {
  assert.equal(matchesSiteUrl('https://1688.com/'), true)
  assert.equal(matchesSiteUrl('https://s.1688.com/selloffer'), true)
  assert.equal(matchesSiteUrl('https://login.taobao.com/'), true)
  assert.equal(matchesSiteUrl('https://detail.tmall.com/item'), true)
  assert.equal(matchesSiteUrl('https://not1688.com/'), false)
  assert.equal(matchesSiteUrl('https://1688.com.evil.test/'), false)
  assert.equal(matchesSiteUrl('https://evil-taobao.com/'), false)
})