import iconv from 'iconv-lite'

const CARD_SELECTORS = [
  '.search-offer-wrapper:not(.cardui-adOffer)',
  '[class*="search-offer-wrapper"]:not([class*="adOffer"])',
  '[data-renderkey]',
  '.offer-list-row',
  '.sm-offer-item',
  '[class*="offer-item"]',
  '[class*="OfferItem"]',
  '[class*="gallery-offer"]',
]
const CARD_SELECTOR = CARD_SELECTORS.join(', ')
const AD_SELECTOR = '.cardui-adOffer,[class*="adOffer"],[class*="ad-offer"]'
const TITLE_SELECTORS = [
  '.title-text', '.offer-title', '[class*="title-text"]', '[class*="TitleText"]',
  '[class*="offer-title"]', 'a[title]',
]
const PRICE_SELECTORS = ['.price-item', '[class*="price-item"]', '[class*="price"]', '[class*="Price"]']
const SALES_SELECTORS = [
  '.col-desc_after', '[class*="col-desc_after"]', '[class*="desc_after"]',
  '[class*="sale-num"]', '[class*="sold-count"]', '[class*="offer-sale"]',
  '[class*="row-sale"]', '[class*="sale"]', '[class*="sold"]',
]
const SHOP_SELECTORS = [
  '.offer-shop-row .offer-desc-item .desc-text', '.desc-text',
  '[class*="desc-text"]', '[class*="shop-name"]', '[class*="company-name"]',
]
const LOCATION_SELECTORS = [
  '[class*="location"]', '[class*="address"]', '[class*="area"]',
  '[class*="city"]', '[class*="province"]',
]
const FACTORY_TAGS = ['实力工厂', '深度验厂', '源头工厂', '超级工厂', '生产厂家', '加工定制', '工厂', '诚信通']
const PROVINCES = [
  '北京', '上海', '天津', '重庆', '河北', '山西', '辽宁', '吉林', '黑龙江',
  '江苏', '浙江', '安徽', '福建', '江西', '山东', '河南', '湖北', '湖南',
  '广东', '海南', '四川', '贵州', '云南', '陕西', '甘肃', '青海', '内蒙古',
  '广西', '西藏', '宁夏', '新疆',
]
const SITE_DOMAINS = ['1688.com', 'taobao.com', 'tmall.com']

export function matchesSiteUrl(value) {
  try {
    const host = new URL(String(value ?? '')).hostname.toLowerCase()
    return SITE_DOMAINS.some(domain => host === domain || host.endsWith(`.${domain}`))
  } catch {
    return false
  }
}

const RAW_SCRIPT = String.raw`(() => {
  const CARD = ${JSON.stringify(CARD_SELECTOR)};
  const AD = ${JSON.stringify(AD_SELECTOR)};
  const pick = (root, list) => {
    for (const selector of list) {
      const el = root.querySelector(selector);
      const text = el && (el.innerText || el.textContent);
      if (text && text.trim()) return text.trim();
    }
    return '';
  };
  const cards = Array.from(document.querySelectorAll(CARD)).filter((el) => {
    if (!AD) return true;
    try { return !el.matches(AD) && !el.closest(AD); } catch { return true; }
  });
  if (cards.length === 0) {
    const anchors = Array.from(document.querySelectorAll('a[href*="detail.1688.com/offer"], a[href*="offerId="]'));
    const seenCards = new Set();
    for (const anchor of anchors) {
      const container = anchor.closest('[class*="offer"], [class*="Offer"], [data-renderkey], li, .item, .card') || anchor.parentElement;
      if (container && !seenCards.has(container)) {
        seenCards.add(container);
        cards.push(container);
      }
    }
  }
  const seen = new Set();
  const rows = [];
  for (const card of cards) {
    const linkEl = card.querySelector('a[href*="detail.1688.com/offer"], a[href*="offerId="]');
    const report = card.getAttribute('data-aplus-report') || '';
    const reportId = (report.match(/object_id@(\d+)/) || [])[1] || '';
    const renderId = ((card.getAttribute('data-renderkey') || '').match(/_(\d{6,})$/) || [])[1] || '';
    const imId = linkEl ? ((linkEl.href || '').match(/offerId=(\d+)/i) || [])[1] || '' : '';
    const offerId = reportId || renderId || imId;
    if (offerId && seen.has(offerId)) continue;
    if (offerId) seen.add(offerId);
    const directHref = card.tagName === 'A' && /detail\.1688\.com\/offer|offerId=/i.test(card.href) ? card.href : '';
    const href = directHref || (offerId
      ? 'https://detail.1688.com/offer/' + offerId + '.html'
      : (card.tagName === 'A' ? card.href : (linkEl ? linkEl.href : '')));
    const lines = (card.innerText || '').split('\n').map(line => line.trim()).filter(Boolean);
    const imageEl = card.querySelector('img');
    rows.push({
      offerId,
      title: lines[0] || pick(card, ${JSON.stringify(TITLE_SELECTORS)}),
      priceText: pick(card, ${JSON.stringify(PRICE_SELECTORS)}),
      salesText: pick(card, ${JSON.stringify(SALES_SELECTORS)}),
      shopText: pick(card, ${JSON.stringify(SHOP_SELECTORS)}),
      locationText: pick(card, ${JSON.stringify(LOCATION_SELECTORS)}),
      cardText: (card.innerText || '').replace(/\s+/g, ' ').trim(),
      factoryFlag: card.getAttribute('data-is_fmad') === 'true',
      href,
      image: imageEl ? (imageEl.currentSrc || imageEl.src || '') : '',
    });
    if (rows.length >= 120) break;
  }
  return rows;
})()`

function normalizeUrl(href) {
  const text = String(href ?? '').trim()
  if (text.startsWith('//')) return 'https:' + text
  return text
}

function formatMoney(value) {
  return Number(value).toFixed(2)
}

function parsePrice(raw) {
  // The 1688 cards split "¥ 9 .5" into separate text nodes; compacting all
  // whitespace reconstructs the real decimal before matching.
  const candidates = [raw.cardText, raw.priceText]
  for (const candidate of candidates) {
    const text = String(candidate ?? '').replace(/\s+/g, '')
    const markedRange = text.match(/[¥￥](\d+(?:\.\d+)?)[-~至](\d+(?:\.\d+)?)/)
    if (markedRange) {
      const min = Number(markedRange[1])
      const max = Number(markedRange[2])
      return { min, max, display: min === max ? `¥${formatMoney(min)}` : `¥${formatMoney(min)}-${formatMoney(max)}` }
    }
    const marked = [...text.matchAll(/[¥￥](\d+(?:\.\d+)?)/g)].map(match => Number(match[1]))
    if (marked.length > 0) {
      const min = Math.min(...marked)
      const max = Math.max(...marked)
      return { min, max, display: min === max ? `¥${formatMoney(min)}` : `¥${formatMoney(min)}-${formatMoney(max)}` }
    }
    const range = text.match(/(\d+(?:\.\d+)?)[-~至](\d+(?:\.\d+)?)(?:元|块)/)
    if (range) {
      const min = Number(range[1])
      const max = Number(range[2])
      return { min, max, display: min === max ? `¥${formatMoney(min)}` : `¥${formatMoney(min)}-${formatMoney(max)}` }
    }
  }
  return { min: undefined, max: undefined, display: String(raw.priceText ?? '').trim() }
}

function parseSales(raw) {
  const text = `${raw.salesText ?? ''} ${raw.cardText ?? ''}`
  const match = text.match(/(?:成交|已售|销量|月销|总销|人付款)\s*([\d.,]+)\s*(万|w|W|千|k|K)?/)
  if (!match) return { value: undefined, display: '' }
  let value = Number(match[1].replace(/,/g, ''))
  if (Number.isNaN(value)) return { value: undefined, display: match[0].trim() }
  if (['万', 'w', 'W'].includes(match[2])) value *= 10_000
  if (['千', 'k', 'K'].includes(match[2])) value *= 1_000
  return { value, display: match[0].trim() }
}

function parseTiers(raw) {
  const text = String(raw.cardText ?? '')
  const matches = [...text.matchAll(/((?:\d+\s*[-~至]\s*\d+)|(?:≥\s*\d+)|(?:\d+\s*(?:件|个)\s*(?:起|以上)?))\s*(?:件|个)?\s*[¥￥]\s*(\d+(?:\.\d+)?)/g)]
  return matches.slice(0, 4)
    .map(match => `${match[1].replace(/\s+/g, '')} ¥${formatMoney(Number(match[2]))}`)
    .join(' / ')
}

function parseMoq(raw) {
  const text = String(raw.cardText ?? '')
  const range = text.match(/(\d+)\s*[-~至]\s*\d+\s*(件|个|套|台|箱|只|支|条)/)
  if (range) return `${range[1]}${range[2]}起`
  const simple = text.match(/(?:≥|起批|起订)?\s*(\d+)\s*(件|个|套|台|箱|只|支|条)\s*(?:起|起批|起订)/)
  return simple ? `${simple[1]}${simple[2]}` : ''
}

function parseLocation(raw) {
  const direct = String(raw.locationText ?? '').trim()
  if (direct) return direct
  const text = String(raw.cardText ?? '')
  const match = text.match(new RegExp('(' + PROVINCES.join('|') + ')(?:省|市|自治区)?\\s*([\\u4e00-\\u9fa5]{2,8})?'))
  if (match) return match[2] ? `${match[1]} ${match[2]}` : match[1]
  const shop = parseShop(raw)
  const city = shop.match(/([\u4e00-\u9fa5]{2,8}(?:市|省|自治区))/)
  return city ? city[1] : ''
}

function parseShop(raw) {
  const direct = String(raw.shopText ?? '').trim()
  if (direct) return direct
  const match = String(raw.cardText ?? '').match(/([\u4e00-\u9fa5A-Za-z0-9（）()]{2,30}(?:有限公司|厂|店|商行|经营部|工作室))/)
  return match ? match[1] : ''
}

function parseFactory(raw) {
  const text = String(raw.cardText ?? '')
  const tags = FACTORY_TAGS.filter(tag => text.includes(tag))
  if (raw.factoryFlag === true) tags.unshift('工厂')
  const unique = [...new Set(tags)]
  return {
    factory: raw.factoryFlag === true || unique.some(tag => /工厂|验厂|厂家|定制/.test(tag)),
    qualification: unique.join(' / '),
  }
}

function toRow(raw, index) {
  const price = parsePrice(raw)
  const sales = parseSales(raw)
  const factory = parseFactory(raw)
  return {
    rank: index + 1,
    title: String(raw.title ?? '').replace(/\s+/g, ' ').trim(),
    price: price.display,
    tiers: parseTiers(raw),
    moq: parseMoq(raw),
    sales: sales.display,
    shop: parseShop(raw),
    location: parseLocation(raw),
    qualification: factory.qualification,
    url: normalizeUrl(raw.href),
    _offerId: String(raw.offerId ?? ''),
    ...(price.min !== undefined ? { _priceMin: price.min } : {}),
    ...(price.max !== undefined ? { _priceMax: price.max } : {}),
    ...(sales.value !== undefined ? { _salesValue: sales.value } : {}),
    _factory: factory.factory,
    _cardText: String(raw.cardText ?? ''),
  }
}

export function parseRows(rawCards, args = {}) {
  if (!Array.isArray(rawCards)) return []
  const topN = Math.max(1, Math.min(50, Number(args.topN) || 10))
  const region = String(args.region ?? '').trim()
  const minPrice = Number.isFinite(Number(args.minPrice)) ? Number(args.minPrice) : undefined
  const maxPrice = Number.isFinite(Number(args.maxPrice)) ? Number(args.maxPrice) : undefined
  const seen = new Set()
  let rows = rawCards
    .map((raw, index) => toRow(raw, index))
    .filter(row => row.title !== '' || row.url !== '')
    .filter(row => {
      const key = row._offerId || row.title
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })

  const keyword = String(args.keyword ?? '').trim()
  if (keyword !== '') {
    const terms = keyword.split(/\s+/).filter(Boolean).map(term => term.toLocaleLowerCase())
    const keywordMode = args.keywordMode === 'any' ? 'any' : 'all'
    rows = rows.filter(row => {
      const title = row.title.toLocaleLowerCase()
      return keywordMode === 'any'
        ? terms.some(term => title.includes(term))
        : terms.every(term => title.includes(term))
    })
  }

  rows = rows
    .filter(row => !region || row.location.includes(region) || row._cardText.includes(region))
    .filter(row => args.factoryOnly !== true || row._factory)
    .filter(row => minPrice === undefined || (row._priceMin !== undefined && row._priceMin >= minPrice))
    .filter(row => maxPrice === undefined || (row._priceMin !== undefined && (row._priceMax ?? row._priceMin) <= maxPrice))

  if (args.sortBy === 'sales') {
    rows.sort((a, b) => (b._salesValue ?? -1) - (a._salesValue ?? -1))
  } else if (args.sortBy === 'price') {
    rows.sort((a, b) => (a._priceMin ?? Number.POSITIVE_INFINITY) - (b._priceMin ?? Number.POSITIVE_INFINITY))
  }

  return rows.slice(0, topN).map((row, index) => ({ ...row, rank: index + 1 }))
}

export function profileKeyForAccount(args = {}) {
  const account = String(args.account ?? 'default').trim() || 'default'
  return '1688-' + account.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 32)
}

function encodeGbk(text) {
  return [...iconv.encode(String(text), 'gbk')]
    .map(byte => '%' + byte.toString(16).toUpperCase().padStart(2, '0'))
    .join('')
}

export function buildSearchUrl(args = {}) {
  const keyword = String(args.keyword ?? '').trim()
  if (keyword === '') throw new Error('1688_search: keyword is required')
  // 1688's desktop search decodes `keywords` as GBK; UTF-8 turns 手机壳 into
  // the 鎵嬫満澹 mojibake in the page title and search box.
  return `https://s.1688.com/selloffer/offer_search.htm?keywords=${encodeGbk(keyword)}`
}

const ACCOUNT_PARAMETER = {
  account: { type: 'string', description: '账号 profile 名，例如 work / personal；默认 default。不同账号使用独立持久登录分区。' },
}

const FILTER_PARAMETERS = {
  ...ACCOUNT_PARAMETER,
  keywordMode: { type: 'string', enum: ['all', 'any'], description: '多关键词匹配方式：all 全部命中（默认），any 任一命中' },
  topN: { type: 'number', description: '截断数量，默认 10，最大 50' },
  region: { type: 'string', description: '地域过滤，例如 浙江、金华' },
  factoryOnly: { type: 'boolean', description: '只保留带工厂/验厂标识的结果' },
  minPrice: { type: 'number', description: '最低单价（元）' },
  maxPrice: { type: 'number', description: '最高单价（元）' },
  sortBy: { type: 'string', enum: ['relevance', 'sales', 'price'], description: '排序方式' },
}

export const name = '1688-adapter'
export const inject = ['siteAdapters']

export function apply(ctx) {
  const adapter = {
    id: '1688',
    displayName: '1688 选品',
    profileKeyFor: profileKeyForAccount,

    matchUrl(url) {
      return matchesSiteUrl(url)
    },

    async checkSession(page) {
      const url = String(page.url ?? '').toLowerCase()
      if (/(login\.taobao\.com|login\.1688\.com|pass\.1688\.com|login\.tmall\.com|_____tmd_____|punish)/.test(url)) {
        return { status: 'needs-human', reason: '1688/淘宝登录或安全验证页' }
      }
      const info = await page.evaluate(String.raw`(() => {
        const all = Array.from(document.querySelectorAll(${JSON.stringify(CARD_SELECTOR)}));
        const titles = all.slice(0, 30).map(card => (card.innerText || '').split('\n').map(line => line.trim()).filter(Boolean)[0] || '');
        const text = (document.body && document.body.innerText || '').slice(0, 1500);
        return { cards: all.length, titles, text, title: document.title, url: location.href };
      })()`)
      const keyword = String(page.keyword ?? '').trim()
      if (keyword && (info?.text ?? '').includes('为你推荐') && !info.titles.some(title => title.includes(keyword))) {
        return { status: 'needs-human', reason: '1688 返回的是推荐流；请登录后重试关键词搜索' }
      }
      if (info?.cards > 0) return { status: 'valid' }
      if (/(密码登录|扫码登录|请登录|登录后|安全验证|滑动验证|滑块|验证码)/.test(info?.text ?? '')) {
        return { status: 'needs-human', reason: '1688 页面要求登录或安全验证' }
      }
      return { status: 'valid' }
    },

    getResultSchema() {
      return {
        title: '1688 选品结果',
        columns: [
          { key: 'rank', label: '#' },
          { key: 'title', label: '商品标题' },
          { key: 'price', label: '价格' },
          { key: 'tiers', label: '阶梯价' },
          { key: 'moq', label: '起批' },
          { key: 'sales', label: '销量' },
          { key: 'shop', label: '店铺' },
          { key: 'location', label: '地域' },
          { key: 'qualification', label: '工厂资质' },
          { key: 'url', label: '链接' },
        ],
      }
    },

    getQuickActions() {
      return [{
        id: '1688-search',
        label: '1688 选品搜索',
        prompt: '用 1688_search 搜索“手机壳”，只保留工厂，取前 10 条。',
      }]
    },

    async extract(page, args = {}) {
      let cards = 0
      const countScript = String.raw`Math.max(
        document.querySelectorAll(${JSON.stringify(CARD_SELECTOR)}).length,
        document.querySelectorAll('a[href*="detail.1688.com/offer"], a[href*="offerId="]').length
      )`
      for (let attempt = 0; attempt < 8; attempt += 1) {
        cards = await page.evaluate(countScript)
        if (cards > 0) break
        await page.evaluate(String.raw`window.scrollBy(0, Math.max(600, window.innerHeight * 0.8)); 0`)
        await new Promise(resolve => setTimeout(resolve, 800))
      }
      if (cards === 0) {
        const info = await page.evaluate(String.raw`JSON.stringify({
          url: location.href,
          title: document.title,
          text: (document.body && document.body.innerText || '').slice(0, 600),
          cards: document.querySelectorAll(${JSON.stringify(CARD_SELECTOR)}).length,
        })`)
        throw new Error(`1688: no product cards found on the current page. ${info}`)
      }
      for (let extra = 0; extra < 2; extra += 1) {
        await page.evaluate(String.raw`window.scrollBy(0, window.innerHeight * 0.9); 0`)
        await new Promise(resolve => setTimeout(resolve, 600))
      }
      const rawCards = await page.evaluate(RAW_SCRIPT)
      const rows = parseRows(rawCards, args)
      if (args.keyword && rows.length === 0) {
        throw new Error(`1688: no products matched "${args.keyword}" on the current page. The page may be a recommendation feed; log in or retry the keyword search.`)
      }
      return { rows }
    },

    registerTools(scoped) {
      scoped.registerSearchExtractTool({
        name: 'search',
        description: 'Search 1688 by keyword, then extract product cards (title, price range/MOQ, sales, shop, region, factory tags, link). First use may pause for human login/verification in the shared browser; the tool resumes after the human completes it.',
        parameters: {
          keyword: { type: 'string', required: true, description: '搜索关键词，例如 手机壳' },
          ...FILTER_PARAMETERS,
        },
        buildUrl: args => buildSearchUrl(args),
        timeoutMs: 20 * 60 * 1000,
      })
      scoped.registerExtractTool({
        name: 'extract',
        description: 'Extract the current 1688 search result page with optional region/factory/price filters and Top N truncation.',
        parameters: FILTER_PARAMETERS,
        timeoutMs: 20 * 60 * 1000,
      })
    },
  }

  const dispose = ctx.siteAdapters.register(adapter)
  ctx.effect(() => dispose, '1688-adapter: registration')
  process.stderr.write('[1688-adapter] registered\n')
}