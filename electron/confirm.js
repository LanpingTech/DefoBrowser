const backdrop = document.getElementById('backdrop')
const titleEl = document.getElementById('title')
const messageEl = document.getElementById('message')
const detailEl = document.getElementById('detail')
const okBtn = document.getElementById('ok')
const cancelBtn = document.getElementById('cancel')
let currentId = ''

function show(payload = {}) {
  currentId = String(payload.id ?? '')
  titleEl.textContent = payload.title || '请确认'
  messageEl.textContent = payload.message || ''
  detailEl.textContent = payload.detail || ''
  detailEl.hidden = !payload.detail
  okBtn.textContent = payload.okText || '确定'
  okBtn.className = `btn ${payload.danger ? 'danger' : 'primary'}`
  cancelBtn.textContent = payload.cancelText || '取消'
  cancelBtn.hidden = payload.cancelText === ''
  backdrop.hidden = false
  requestAnimationFrame(() => {
    ;(cancelBtn.hidden ? okBtn : cancelBtn).focus()
  })
}

function reply(accepted) {
  if (!currentId) return
  const id = currentId
  currentId = ''
  backdrop.hidden = true
  window.confirmDialog.reply(id, accepted)
}

okBtn.addEventListener('click', () => reply(true))
cancelBtn.addEventListener('click', () => reply(false))
backdrop.addEventListener('mousedown', (event) => {
  if (event.target === backdrop) reply(false)
})
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    event.preventDefault()
    reply(false)
  }
})
window.confirmDialog.onShow(show)