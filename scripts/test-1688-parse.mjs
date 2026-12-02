import assert from 'node:assert/strict'
import { parseRows, buildSearchUrl, profileKeyForAccount } from '../adapters/1688/index.js'

const raw = [
  {
    offerId: '1001',
    title: '硅胶手机壳 全包防摔',
    priceText: '¥3.20',
    salesText: '成交 1.2万',
    shopText: '深圳华强科技有限公司',
    locationText: '广东 深圳',
    cardText: '硅胶手机壳 全包防摔 2-99件 ¥3.20 100件以上 ¥3.00 成交 1.2万 实力工厂 深度验厂 广东 深圳 深圳华强科技有限公司',
    href: 'https://detail.1688.com/offer/1001.html',
  },
  {
    offerId: '1002',
    title: '透明手机壳 批发',
    priceText: '¥2.80-4.50',
    salesText: '已售 3000+',
    shopText: '义乌小商品商行',
    locationText: '浙江 金华',
    cardText: '透明手机壳 批发 ¥2.80-4.50 10件起批 已售 3000+ 浙江 金华 义乌小商品商行',
    href: '//detail.1688.com/offer/1002.html?offerId=1002',
  },
  {
    offerId: '1003',
    title: '磁吸手机壳',
    priceText: '¥8.80',
    salesText: '成交 800',
    shopText: '东莞精密制造厂',
    locationText: '广东 东莞',
    cardText: '磁吸手机壳 ¥8.80 5件起批 成交 800 源头工厂 广东 东莞 东莞精密制造厂',
    href: 'https://detail.1688.com/offer/1003.html',
  },
]

const all = parseRows(raw, { topN: 10 })
assert.equal(all.length, 3)
assert.equal(all[0].rank, 1)
assert.equal(all[0].price, '¥3.00-3.20')
assert.ok(all[0].tiers.includes('2-99 ¥3.20'))
assert.ok(all[0].tiers.includes('100件以上 ¥3.00'))
assert.equal(all[0].moq, '2件起')
assert.equal(all[0].sales, '成交 1.2万')
assert.equal(all[0].location, '广东 深圳')
assert.equal(all[0].qualification.includes('实力工厂'), true)
assert.equal(all[1].price, '¥2.80-4.50')
assert.equal(all[1].url.startsWith('https://detail.1688.com/offer/1002.html'), true)

const keywordRows = parseRows([
  ...raw,
  {
    offerId: '2001',
    title: '氮化镓充电器 65W',
    priceText: '¥19',
    salesText: '已售 800',
    shopText: '深圳市某电子有限公司',
    locationText: '',
    cardText: '氮化镓充电器 65W ¥ 19 1件起批 已售 800 深圳市某电子有限公司',
    factoryFlag: true,
    href: 'https://detail.1688.com/offer/2001.html',
  },
], { keyword: '手机壳', topN: 10 })
assert.deepEqual(keywordRows.map(row => row._offerId), ['1001', '1002', '1003'])

const factoryOnly = parseRows(raw, { factoryOnly: true, topN: 10 })
assert.deepEqual(factoryOnly.map(row => row._offerId), ['1001', '1003'])

const region = parseRows(raw, { region: '浙江', topN: 10 })
assert.deepEqual(region.map(row => row._offerId), ['1002'])

const top1 = parseRows(raw, { topN: 1 })
assert.equal(top1.length, 1)
assert.equal(top1[0]._offerId, '1001')

const byPrice = parseRows(raw, { sortBy: 'price', topN: 10 })
assert.deepEqual(byPrice.map(row => row._offerId), ['1002', '1001', '1003'])

assert.equal(buildSearchUrl({ keyword: '手机壳' }), 'https://s.1688.com/selloffer/offer_search.htm?keywords=%CA%D6%BB%FA%BF%C7')
assert.throws(() => buildSearchUrl({}), /keyword/)
assert.equal(profileKeyForAccount({}), '1688-default')
assert.equal(profileKeyForAccount({ account: 'work' }), '1688-work')
assert.equal(profileKeyForAccount({ account: 'bad name!' }), '1688-bad-name-')

const realLike = {
  offerId: '1079232860938',
  title: '小团圆充电器30W氮化镓快充套装 PD手机双口折叠新国标充电头代发',
  priceText: '¥9',
  salesText: '已售5400+件',
  shopText: '深圳市欧之盟实业有限公司',
  locationText: '',
  cardText: '小团圆充电器30W氮化镓快充套装 下单返拿样费 ¥ 9 .5 红包价 1件起批 已售5400+件 深圳市欧之盟实业有限公司',
  factoryFlag: true,
  href: 'https://detail.1688.com/offer/1079232860938.html',
}
const [realRow] = parseRows([realLike], { topN: 1, factoryOnly: true })
assert.equal(realRow.price, '¥9.50')
assert.equal(realRow.moq, '1件')
assert.equal(realRow.location, '深圳市')
assert.equal(realRow.qualification.includes('工厂'), true)
assert.ok(realRow.url.endsWith('/1079232860938.html'))

console.log('1688 parse/filter/topN fixture: PASS')
console.log(JSON.stringify(all.map(row => ({
  rank: row.rank,
  title: row.title,
  price: row.price,
  tiers: row.tiers,
  moq: row.moq,
  sales: row.sales,
  location: row.location,
  qualification: row.qualification,
  url: row.url,
})), null, 2))