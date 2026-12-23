import { by, pad, plays } from './pad.js'
import { icon } from './icons.js'
import { el, settings } from './ui.js'
import { later, t } from './words.js'

// This device is only the controller: the picture is on the other one. Nobody
// looks down at it, so everything is large, the stick begins wherever the left
// thumb comes down, and every button can be felt. A real controller in the
// hands of this device works as well and hides all of it.
//
// It says { k: 'pad', a: sticks, b: buttons, t: turned by, r: running, kind }
// in the words of pad.js, and hears { k: 'tell', mode, act, shake … }.
const layout = {
  menu: { up: 'up', down: 'down', left: 'left', right: 'right', a: 'yes', b: 'no' },
  cellar: { rt: 'bullet', lt: 'scope', a: '', x: 'reload', y: 'other', lb: 'dressing', rb: 'lamp', start: 'pause' },
  battle: { rt: 'bullet', lt: 'scope', b: 'duck', x: 'reload', y: 'swap', lb: 'smoke', rb: 'frag', up: 'whistle', start: 'pause' },
}
const names = {
  menu: { up: later('Up'), down: later('Down'), left: later('Left'), right: later('Right'), a: later('Choose'), b: 'Back' },
  cellar: { rt: 'Fire', lt: 'Aim', a: later('Do it'), x: 'Reload', y: 'Change weapon', lb: 'Use a dressing', rb: 'Lamp', start: 'Pause' },
  battle: { rt: 'Fire', lt: 'Aim', b: 'Crouch', x: 'Reload', y: 'Change soldier', lb: 'Throw smoke', rb: 'Throw a grenade', up: 'Blow the whistle', start: 'Pause' },
}
const arrows = { up: 0, right: 90, down: 180, left: 270 }
const drawn = {
  yes: '<svg viewBox="0 0 32 32"><path fill="none" stroke="currentColor" stroke-width="3" d="M6 17l7 7L26 9"/></svg>',
  no: '<svg viewBox="0 0 32 32"><path fill="none" stroke="currentColor" stroke-width="3" d="M20 6L9 16l11 10"/></svg>',
}

export function remote({ send, leave }) {
  const root = el('section'),
    ring = el('div', '', 'stick'),
    note = el('p', t('Look at the other screen. The lower half is yours.'))
  root.id = 'remote'
  ring.append(el('i'))
  const out = Object.assign(el('button', t('Leave'), 'plain'), { type: 'button' })
  out.onclick = leave
  const keys = el('div', '', 'keys')
  root.append(ring, keys, note, out)
  document.body.insertBefore(root, document.querySelector('#modal'))

  let mode = '',
    facts = {},
    left = null,
    from = null,
    lx = 0,
    ly = 0,
    run = false,
    last = '',
    raf = 0
  // `fresh` is what was pressed since the last word, even if it is up again.
  const down = new Set(),
    fresh = new Set(),
    turned = [0, 0],
    fingers = new Map()
  const feel = (ms) => navigator.vibrate?.(ms)

  function set(next) {
    if (next === mode) return
    mode = next
    down.clear()
    fingers.clear()
    root.dataset.mode = mode
    keys.replaceChildren(
      ...Object.entries(layout[mode]).map(([n, shape]) => {
        const b = el('button', '', n)
        b.type = 'button'
        b.setAttribute('aria-label', t(names[mode][n]))
        b.innerHTML = n in arrows && mode === 'menu' ? '<svg viewBox="0 0 32 32" style="transform:rotate(' + arrows[n] + 'deg)"><path fill="none" stroke="currentColor" stroke-width="3" d="M7 20l9-9 9 9"/></svg>' : (drawn[shape] ?? (shape && icon(shape)))
        b.append(el('span', { cellar: { x: t('Reload'), a: '' }, battle: { x: t('Reload'), y: t('Change soldier') } }[mode]?.[n] ?? ''))
        b.onpointerdown = (e) => {
          e.preventDefault()
          b.setPointerCapture(e.pointerId)
          feel(9)
          // Aiming stays on until it is tapped again: the thumb is needed elsewhere.
          if (n === 'lt') down.has(n) ? down.delete(n) : down.add(n)
          else down.add(n)
          fresh.add(n)
          b.classList.toggle('on', down.has(n))
          fingers.set(e.pointerId, { n, b, x: e.clientX, y: e.clientY })
        }
        return b
      }),
    )
    show()
  }
  function show() {
    const act = keys.querySelector('.a')
    if (mode === 'cellar') {
      act.lastChild.textContent = facts.act ?? ''
      act.hidden = !facts.act
      keys.querySelector('.y').hidden = !facts.other
      keys.querySelector('.lb').hidden = !facts.dress
      keys.querySelector('.rb').classList.toggle('on', !!facts.lamp)
    }
    if (mode === 'battle') keys.querySelector('.up').hidden = !facts.blow
  }
  // Left of the middle walks, right of it looks round, and so does a thumb
  // that holds the trigger.
  root.onpointerdown = (e) => {
    if (e.target.closest('button') || mode === 'menu') return
    root.setPointerCapture(e.pointerId)
    if (e.clientX < innerWidth * 0.45 && left === null) {
      left = e.pointerId
      from = [e.clientX, e.clientY]
      ring.style.transform = 'translate(' + from[0] + 'px,' + from[1] + 'px)'
      ring.classList.add('on')
    } else fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  }
  root.onpointermove = (e) => {
    if (e.pointerId === left) {
      const far = innerHeight * 0.17,
        x = (e.clientX - from[0]) / far,
        y = (from[1] - e.clientY) / far,
        l = Math.max(1, Math.hypot(x, y))
      lx = x / l
      ly = y / l
      run = y > (run ? 1.25 : 1.55) && ly > 0.8
      ring.classList.toggle('run', run)
      ring.firstChild.style.transform = 'translate(' + lx * 72 + '%,' + -ly * 72 + '%)'
      return
    }
    const f = fingers.get(e.pointerId)
    if (!f || (f.n && f.n !== 'rt')) return
    const k = (settings.look * 3.3) / innerHeight
    turned[0] += (e.clientX - f.x) * k
    turned[1] -= (e.clientY - f.y) * k
    f.x = e.clientX
    f.y = e.clientY
  }
  root.onpointerup = root.onpointercancel = (e) => {
    if (e.pointerId === left) {
      left = null
      lx = ly = 0
      run = false
      ring.classList.remove('on', 'run')
    }
    const f = fingers.get(e.pointerId)
    fingers.delete(e.pointerId)
    if (!f?.n || f.n === 'lt') return
    down.delete(f.n)
    f.b.classList.remove('on')
    show()
  }
  root.oncontextmenu = (e) => e.preventDefault()
  function drop() {
    left = null
    lx = ly = 0
    run = false
    down.clear()
    fingers.clear()
    ring.classList.remove('on', 'run')
    for (const b of keys.children) b.classList.remove('on')
  }
  addEventListener('blur', drop)

  // The controller of this device, handed on as it is.
  const held = new Set()
  const release = plays({
    live: () => true,
    press: (n, on) => (on ? (held.add(n), fresh.add(n)) : held.delete(n)),
    back: () => fresh.add(mode === 'menu' ? 'b' : 'start'),
    turn(yaw, pitch) {
      turned[0] += yaw
      turned[1] += pitch
    },
  })
  const fine = (v) => Math.round(v * 1e4) / 1e4
  function tick() {
    raf = requestAnimationFrame(tick)
    const now = JSON.stringify([fine(lx + pad.lx), fine(ly + pad.ly), [...new Set([...down, ...held, ...fresh])], run, by.pad ? pad.kind : 'glass'])
    fresh.clear()
    if (now === last && !turned[0] && !turned[1]) return
    last = now
    const [x, y, b, r, kind] = JSON.parse(now)
    send({ k: 'pad', a: [x, y, 0, 0], b, t: turned.splice(0, 2, 0, 0).map(fine), r, kind })
  }
  set('menu')
  tick()

  function end() {
    cancelAnimationFrame(raf)
    removeEventListener('blur', drop)
    release()
    root.remove()
  }
  return {
    hear(m) {
      if (m.k !== 'tell') return
      if (m.shake) {
        by.pad ? pad.shake(...m.shake) : feel(Math.min(400, m.shake[2] * Math.min(1, m.shake[0] + m.shake[1])))
        return
      }
      facts = m
      set(m.mode)
      show()
    },
    lost: end,
    end,
  }
}
