// The few pieces every screen is made of.
// One of two games on one page: it has no screen of its own to go back to.
export const seated = window.parent !== window
export const $ = (q) => document.querySelector(q)
export const esc = (t) =>
  String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch])
export function el(tag, text = '', name = '') {
  const node = document.createElement(tag)
  if (text) node.textContent = text
  if (name) node.className = name
  return node
}
export function button(text, action, { kind = '', on, off = false } = {}) {
  const b = el('button', text, kind)
  b.type = 'button'
  if (on !== undefined) b.setAttribute('aria-pressed', String(on))
  b.disabled = off
  b.onclick = action
  return b
}
// A second tap confirms, so nothing is lost to a stray thumb.
export function sure(text, again, action) {
  const b = button(text, () => {
    if (b.dataset.armed) return action()
    b.dataset.armed = '1'
    b.textContent = again
    setTimeout(() => {
      delete b.dataset.armed
      b.textContent = text
    }, 3500)
  })
  b.className = 'plain'
  return b
}
export function dialog(...nodes) {
  const modal = $('#modal')
  modal.className = ''
  modal.replaceChildren(...nodes)
  if (!modal.open) modal.showModal()
  return modal
}
const store = 'ashline.settings.v1'
export const settings = { look: 1, mark: false, glance: true, rumble: true, ...read() }
function read() {
  try {
    return JSON.parse(localStorage.getItem(store) ?? '{}') ?? {}
  } catch {
    return {}
  }
}
export function remember(change) {
  Object.assign(settings, change)
  try {
    localStorage.setItem(store, JSON.stringify(settings))
  } catch {
    // Private windows have no storage. The choice lasts until the page closes.
  }
}
