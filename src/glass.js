import { button } from './ui.js'
import { t } from './words.js'

// What a browser does to a page by itself, and a game has no use for: zooming
// under two thumbs, coming out of a turn with the wrong size, bars all round.
const root = document.documentElement
const free = { passive: false, capture: true }
const stop = (e) => e.cancelable && !zoomed() && e.preventDefault()
const zoomed = () => (window.visualViewport?.scale ?? 1) > 1.02

// Safari asks nobody before it zooms, whatever the page says about it. A
// touchpad and the wheel with Ctrl do it everywhere else.
for (const kind of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(kind, stop, free)
document.addEventListener('touchmove', (e) => e.touches.length > 1 && stop(e), free)
document.addEventListener('wheel', (e) => e.ctrlKey && stop(e), free)
document.addEventListener('dblclick', stop, free)
let last = 0
document.addEventListener('touchend', (e) => {
  // The second of two quick taps. A button still wants to be pressed twice.
  if (e.timeStamp - last < 350 && !e.target.closest?.('button, input, select, a, label')) stop(e)
  last = e.timeStamp
}, free)

// If it happened all the same, it must not stay: the page asks for its own
// size again, and as long as that does not help two fingers may undo it.
const meta = document.querySelector('meta[name=viewport]')
const plain = meta.content
let calm = 0
function settle() {
  clearTimeout(calm)
  calm = setTimeout(() => {
    root.classList.toggle('zoomed', zoomed())
    if (zoomed()) {
      meta.content = plain + ', maximum-scale=1.001'
      setTimeout(() => (meta.content = plain), 60)
    }
    measure()
  }, 260)
}
// After a turn Safari says "resized" first and knows the new size later.
let size = ''
function measure() {
  const now = innerWidth + ' ' + innerHeight
  if (now === size) return
  size = now
  window.dispatchEvent(new Event('resize'))
}
window.visualViewport?.addEventListener('resize', settle)
window.addEventListener('orientationchange', settle)
window.addEventListener('resize', (e) => {
  if (!e.isTrusted) return
  size = innerWidth + ' ' + innerHeight
  settle()
})
// A page that was scrolled aside by a bar or a keyboard comes back.
window.addEventListener('scroll', () => window.scrollTo(0, 0))

// --- the whole screen -----------------------------------------------------------
// An iPhone gives it only to what stands on its home screen.
export const iphone = /iPhone|iPod/.test(navigator.userAgent)
export const alone = () => !!navigator.standalone || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches
const app = location.origin === 'https://appassets.androidplatform.net'
const can = () => !app && !!document.fullscreenEnabled && !!root.requestFullscreen
const full = () => !!document.fullscreenElement
// Whether he wanted it. Escape and a call throw him out; the next red button
// takes him back in.
let wanted = false
export async function fill(on = true) {
  wanted = on
  if (!can() || on === full()) return
  try {
    await (on ? root.requestFullscreen({ navigationUI: 'hide' }) : document.exitFullscreen())
  } catch {
    // A controller is no touch to a browser. The next touch does it.
  }
}
document.addEventListener('click', (e) => e.isTrusted && wanted && !full() && e.target.closest?.('button.primary') && fill(), true)
// For a menu: a button where it helps, nothing where it does not.
export function whole() {
  if (!can()) return []
  const b = button('', () => fill(!full()).then(name))
  const name = () => (b.textContent = full() ? t('Leave the full screen') : t('Full screen'))
  name()
  return [b]
}

// An iPhone with its little switch on "silent" would mute the game as well.
try {
  if (navigator.audioSession) navigator.audioSession.type = 'playback'
} catch {
  // Then the switch decides.
}
