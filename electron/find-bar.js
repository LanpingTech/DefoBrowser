const input = document.getElementById('find-input')
const count = document.getElementById('find-count')
const prev = document.getElementById('find-prev')
const next = document.getElementById('find-next')
const close = document.getElementById('find-close')

let queryTimer
let lastQuery = ''

function sendQuery() {
  lastQuery = input.value
  window.findBar.query(input.value)
}

function searchNext(forward) {
  if (input.value !== lastQuery) sendQuery()
  window.findBar.next(forward)
}

input.addEventListener('input', () => {
  clearTimeout(queryTimer)
  queryTimer = setTimeout(sendQuery, 100)
})
input.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault()
    clearTimeout(queryTimer)
    searchNext(!event.shiftKey)
    return
  }
  if (event.key === 'Escape') {
    event.preventDefault()
    window.findBar.close()
  }
})
prev.addEventListener('click', () => searchNext(false))
next.addEventListener('click', () => searchNext(true))
close.addEventListener('click', () => window.findBar.close())

window.findBar.onUpdate((state) => {
  if (!state?.open) return
  if (!state.query.trim()) {
    count.textContent = ''
    count.classList.remove('none')
    return
  }
  if (!state.final && state.matches === 0) {
    count.textContent = '…'
    count.classList.remove('none')
    return
  }
  count.textContent = `${state.activeMatch}/${state.matches}`
  count.classList.toggle('none', state.matches === 0)
})

window.findBar.onFocus((state) => {
  input.value = state?.query ?? ''
  lastQuery = input.value
  input.focus()
  input.select()
})