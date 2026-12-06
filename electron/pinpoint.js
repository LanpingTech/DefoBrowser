const titleEl = document.getElementById('title')
const messageEl = document.getElementById('message')
const reasonEl = document.getElementById('reason')
const wrap = document.getElementById('shot-wrap')
const shot = document.getElementById('shot')
const marker = document.getElementById('marker')
const pointLabel = document.getElementById('point-label')
const cancelBtn = document.getElementById('cancel')
const confirmBtn = document.getElementById('confirm')

let currentId = ''
let viewport = { width: 0, height: 0 }
let point = null

function clearPoint() {
  point = null
  marker.style.display = 'none'
  pointLabel.textContent = ''
  confirmBtn.disabled = true
}

function placePoint(event) {
  if (!shot.naturalWidth || !shot.naturalHeight) return
  const rect = shot.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return
  const clientX = Math.min(Math.max(event.clientX, rect.left), rect.right)
  const clientY = Math.min(Math.max(event.clientY, rect.top), rect.bottom)
  const imageX = (clientX - rect.left) * shot.naturalWidth / rect.width
  const imageY = (clientY - rect.top) * shot.naturalHeight / rect.height
  const x = imageX * (Number(viewport.width) || shot.naturalWidth) / shot.naturalWidth
  const y = imageY * (Number(viewport.height) || shot.naturalHeight) / shot.naturalHeight
  point = { x, y }
  marker.style.left = `${(imageX / shot.naturalWidth) * 100}%`
  marker.style.top = `${(imageY / shot.naturalHeight) * 100}%`
  marker.style.display = 'block'
  pointLabel.textContent = `已选位置：${Math.round(x)}, ${Math.round(y)}`
  confirmBtn.disabled = false
}

function show(payload = {}) {
  currentId = String(payload.id ?? '')
  titleEl.textContent = payload.title || '需要你指一下目标'
  messageEl.textContent = payload.message || 'Agent 找不到目标元素。请在截图中点击它，然后确认指认。'
  reasonEl.textContent = payload.reason || ''
  reasonEl.hidden = !payload.reason
  viewport = {
    width: Number(payload.viewportWidth) || 0,
    height: Number(payload.viewportHeight) || 0,
  }
  clearPoint()
  wrap.hidden = !payload.image
  if (payload.image) {
    shot.src = payload.image
    shot.onload = () => {
      if (!viewport.width) viewport.width = shot.naturalWidth
      if (!viewport.height) viewport.height = shot.naturalHeight
    }
  } else {
    shot.removeAttribute('src')
  }
  setTimeout(() => cancelBtn.focus(), 0)
}

wrap.addEventListener('click', placePoint)
shot.draggable = false

cancelBtn.addEventListener('click', () => {
  if (!currentId) return
  const id = currentId
  currentId = ''
  window.pinpoint.reply(id, { accepted: false })
})
confirmBtn.addEventListener('click', () => {
  if (!currentId || !point) return
  const id = currentId
  const chosen = point
  currentId = ''
  window.pinpoint.reply(id, { accepted: true, point: chosen })
})
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    event.preventDefault()
    cancelBtn.click()
    return
  }
  if (event.key === 'Enter' && point && event.target === document.body) {
    event.preventDefault()
    confirmBtn.click()
  }
})
window.pinpoint.onShow(show)