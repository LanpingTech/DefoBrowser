const side = location.hash.slice(1) === 'right' ? 'right' : 'left'
const el = document.getElementById('splitter')
let dragging = false

el.addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return
  dragging = true
  try { el.setPointerCapture(event.pointerId) } catch {}
  document.body.classList.add('dragging')
  window.splitter.start(side)
  event.preventDefault()
})

window.addEventListener('pointermove', () => {
  if (dragging) window.splitter.move(side)
})

function finish() {
  if (!dragging) return
  dragging = false
  document.body.classList.remove('dragging')
  window.splitter.end(side)
}

window.addEventListener('pointerup', finish)
window.addEventListener('pointercancel', finish)
window.addEventListener('blur', finish)