const state = {
  mode: 'pages',
  tabs: [],
  history: [],
  checkedPages: new Set(),
  checkedHistory: new Set(),
  searchSeq: 0,
}

const tabPages = document.getElementById('tab-pages')
const tabHistory = document.getElementById('tab-history')
const panePages = document.getElementById('pane-pages')
const paneHistory = document.getElementById('pane-history')
const pagesList = document.getElementById('pages-list')
const historyResults = document.getElementById('history-results')
const historyQuery = document.getElementById('history-query')
const selectAll = document.getElementById('select-all')
const countEl = document.getElementById('selection-count')
const submitBtn = document.getElementById('submit')
const cancelBtn = document.getElementById('cancel')
const errorEl = document.getElementById('error')

function hostOf(value) {
  try { return new URL(String(value ?? '')).hostname } catch { return '' }
}

function formatTime(value) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  return date.toLocaleString('zh-CN', { hour12: false, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

// 把片段里命中的查询词包成 <mark>，terms 由本地检索返回，全部按纯文本处理。
function appendHighlighted(el, text, terms) {
  const source = String(text ?? '')
  const lower = source.toLowerCase()
  const needles = (Array.isArray(terms) ? terms : [])
    .map(term => String(term ?? '').toLowerCase())
    .filter(term => term.length >= 2)
  const ranges = []
  for (const needle of needles) {
    let index = 0
    while ((index = lower.indexOf(needle, index)) !== -1) {
      ranges.push([index, index + needle.length])
      index += needle.length
    }
  }
  if (ranges.length === 0) {
    el.textContent = source
    return
  }
  ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1])
  const merged = []
  for (const range of ranges) {
    const last = merged[merged.length - 1]
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1])
    else merged.push([range[0], range[1]])
  }
  let cursor = 0
  for (const [start, end] of merged) {
    if (start > cursor) el.append(document.createTextNode(source.slice(cursor, start)))
    const mark = document.createElement('mark')
    mark.textContent = source.slice(start, end)
    el.append(mark)
    cursor = end
  }
  if (cursor < source.length) el.append(document.createTextNode(source.slice(cursor)))
}

function currentChecked() {
  return state.mode === 'pages' ? state.checkedPages : state.checkedHistory
}

function currentIds() {
  return [...currentChecked()]
}

function updateFooter() {
  const checked = currentChecked()
  const total = state.mode === 'pages' ? state.tabs.length : state.history.length
  countEl.textContent = `已选 ${checked.size} 项`
  submitBtn.disabled = checked.size === 0
  submitBtn.textContent = state.mode === 'pages' ? '引用选中的标签' : '引用选中历史'
  selectAll.disabled = total === 0
  selectAll.checked = total > 0 && checked.size === total
  selectAll.indeterminate = checked.size > 0 && checked.size < total
}

function setMode(mode) {
  state.mode = mode === 'history' ? 'history' : 'pages'
  const pages = state.mode === 'pages'
  tabPages.classList.toggle('active', pages)
  tabHistory.classList.toggle('active', !pages)
  tabPages.setAttribute('aria-selected', String(pages))
  tabHistory.setAttribute('aria-selected', String(!pages))
  panePages.hidden = !pages
  paneHistory.hidden = pages
  updateFooter()
  if (!pages) historyQuery.focus()
}

function row({ id, title, meta, snippet, highlights, checked, onToggle, action }) {
  const label = document.createElement('label')
  label.className = 'row'
  const input = document.createElement('input')
  input.type = 'checkbox'
  input.checked = checked
  input.addEventListener('change', () => onToggle(input.checked))
  const main = document.createElement('div')
  main.className = 'row-main'
  const titleEl = document.createElement('div')
  titleEl.className = 'row-title'
  titleEl.textContent = title || '未命名'
  const metaEl = document.createElement('div')
  metaEl.className = 'row-meta'
  metaEl.textContent = meta || ''
  main.append(titleEl, metaEl)
  if (snippet) {
    const snippetEl = document.createElement('div')
    snippetEl.className = 'row-snippet'
    appendHighlighted(snippetEl, snippet, highlights)
    main.append(snippetEl)
  }
  label.append(input, main)
  if (action) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'row-action'
    button.textContent = action.label
    button.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      action.run()
    })
    label.append(button)
  }
  return label
}

function renderPages() {
  pagesList.replaceChildren()
  if (state.tabs.length === 0) {
    const empty = document.createElement('div')
    empty.className = 'empty'
    empty.textContent = '当前没有打开的浏览标签。'
    pagesList.append(empty)
    updateFooter()
    return
  }
  for (const tab of state.tabs) {
    pagesList.append(row({
      id: tab.id,
      title: tab.title,
      meta: `${hostOf(tab.url)}${tab.active ? ' · 当前标签' : ''}`,
      checked: state.checkedPages.has(tab.id),
      onToggle: (checked) => {
        if (checked) state.checkedPages.add(tab.id)
        else state.checkedPages.delete(tab.id)
        updateFooter()
      },
    }))
  }
  updateFooter()
}

function renderHistory() {
  historyResults.replaceChildren()
  if (state.history.length === 0) {
    const empty = document.createElement('div')
    empty.className = 'empty'
    empty.textContent = historyQuery.value.trim()
      ? '没找到匹配的历史记录。'
      : '输入自然语言或时间范围，例如“上周看过的调剂信息”。'
    historyResults.append(empty)
    updateFooter()
    return
  }
  for (const item of state.history) {
    historyResults.append(row({
      id: item.id,
      title: item.title,
      meta: `${item.url} · ${formatTime(item.visitedAt)}`,
      snippet: item.snippet,
      highlights: item.highlights,
      checked: state.checkedHistory.has(item.id),
      onToggle: (checked) => {
        if (checked) state.checkedHistory.add(item.id)
        else state.checkedHistory.delete(item.id)
        updateFooter()
      },
      action: {
        label: '打开',
        run: () => { void window.contextPanel.openHistory(item.id) },
      },
    }))
  }
  updateFooter()
}

function searchHistory() {
  const query = historyQuery.value.trim()
  state.history = []
  state.checkedHistory.clear()
  renderHistory()
  if (!query) return
  const seq = ++state.searchSeq
  window.contextPanel.searchHistory(query).then((results) => {
    if (seq !== state.searchSeq) return
    state.history = Array.isArray(results) ? results : []
    for (const id of [...state.checkedHistory]) {
      if (!state.history.some(item => item.id === id)) state.checkedHistory.delete(id)
    }
    renderHistory()
  }).catch(() => {
    if (seq !== state.searchSeq) return
    errorEl.textContent = '历史检索失败，请稍后重试。'
    renderHistory()
  })
}

let searchTimer
historyQuery.addEventListener('input', () => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(searchHistory, 220)
})
historyQuery.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault()
    clearTimeout(searchTimer)
    searchHistory()
  }
})

tabPages.addEventListener('click', () => setMode('pages'))
tabHistory.addEventListener('click', () => {
  setMode('history')
  historyQuery.focus()
})

selectAll.addEventListener('change', () => {
  const checked = selectAll.checked
  if (state.mode === 'pages') {
    state.checkedPages.clear()
    if (checked) for (const tab of state.tabs) state.checkedPages.add(tab.id)
    for (const input of pagesList.querySelectorAll('input[type="checkbox"]')) input.checked = checked
  } else {
    state.checkedHistory.clear()
    if (checked) for (const item of state.history) state.checkedHistory.add(item.id)
    for (const input of historyResults.querySelectorAll('input[type="checkbox"]')) input.checked = checked
  }
  updateFooter()
})

async function submit() {
  const ids = currentIds()
  if (ids.length === 0) return
  submitBtn.disabled = true
  errorEl.textContent = ''
  try {
    const result = state.mode === 'pages'
      ? await window.contextPanel.submitPages(ids)
      : await window.contextPanel.submitHistory(ids, historyQuery.value.trim())
    if (!result?.ok) {
      errorEl.textContent = result?.error || '添加失败'
      submitBtn.disabled = false
    }
  } catch {
    errorEl.textContent = '添加失败，请重试。'
    submitBtn.disabled = false
  }
}

submitBtn.addEventListener('click', () => { void submit() })
cancelBtn.addEventListener('click', () => window.contextPanel.close())
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    event.preventDefault()
    window.contextPanel.close()
  }
})

window.contextPanel.onInit((payload) => {
  state.tabs = Array.isArray(payload?.tabs) ? payload.tabs : []
  state.checkedPages.clear()
  renderPages()
  setMode(payload?.mode === 'history' ? 'history' : 'pages')
  if (payload?.mode === 'history') historyQuery.focus()
})