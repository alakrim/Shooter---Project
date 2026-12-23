import { $, settings } from './ui.js'

// What somebody has in his hands: a sheet of glass, a mouse, or a controller.
// The last one that was used counts, and the page shows its own marks for it.
// Glass, keys or a controller: which words fit.
export const kind = () => (by.pad ? (pad.kind === 'glass' ? 'glass' : 'pad') : by.touch ? 'glass' : 'keys')
export const by = { touch: matchMedia('(pointer:coarse)').matches, pad: false }
function show() {
  document.body.classList.toggle('touch', by.touch && !by.pad)
  document.body.classList.toggle('gamepad', by.pad)
}
function hand(pad) {
  if (by.pad === pad || (far && !pad)) return
  by.pad = pad
  if (!pad) let_()
  show()
  for (const f of watchers) f(pad)
}
const watchers = new Set()
// Tells you when a controller is picked up or put down. Answers how to stop.
export const watch = (f) => (watchers.add(f), () => watchers.delete(f))

// --- the controller -----------------------------------------------------------
// The standard order. What is printed on them differs from maker to maker.
const names = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'back', 'start', 'ls', 'rs', 'up', 'down', 'left', 'right']
const printed = {
  xbox: { a: 'A', b: 'B', x: 'X', y: 'Y', lb: 'LB', rb: 'RB', lt: 'LT', rt: 'RT', back: '⧉', start: '≡' },
  // The glass of another device has its own marks.
  glass: Object.fromEntries(names.map((n) => [n, ''])),
  ps: { a: '✕', b: '○', x: '□', y: '△', lb: 'L1', rb: 'R1', lt: 'L2', rt: 'R2', back: '⧉', start: '≡' },
}
export const pad = {
  // Both sticks, -1 to 1, with the slack taken out. Up and right are positive.
  lx: 0, ly: 0, rx: 0, ry: 0, run: false,
  down: new Set(),
  kind: 'xbox',
  letter: (name) => printed[pad.kind][name],
  // Shakes it: the heavy side, the light side, how long.
  shake(heavy, light = heavy, ms = 90) {
    if (!by.pad || !settings.rumble) return
    if (far) return far.tell({ shake: [heavy, light, ms] })
    now()?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, heavy), weakMagnitude: Math.min(1, light) })?.catch?.(() => {})
  },
  // A knock in the trigger itself, where there is one.
  kick(k, ms = 60) {
    if (!by.pad || !settings.rumble) return
    if (far) return pad.shake(k * 0.8, k * 0.5, ms)
    const v = now()?.vibrationActuator
    if (v?.effects?.includes?.('trigger-rumble')) v.playEffect('trigger-rumble', { duration: ms, strongMagnitude: Math.min(1, k * 0.8), weakMagnitude: Math.min(1, k * 0.5), rightTrigger: Math.min(1, k), leftTrigger: 0 })?.catch?.(() => {})
    else pad.shake(k * 0.9, k * 0.6, ms)
  },
}
let slot = -1,
  running = false,
  last = 0,
  turned = 0
const games = []
// A game says who listens while it is being played: `live()` answers yes or no,
// `press(name, down)` hears the buttons, `turn(yaw, pitch)` the right stick,
// `away()` puts something down that is held in front of the game. `name` and
// `facts()` are for a device that is the controller: what it should offer.
export function plays(game) {
  games.push(game)
  return () => games.splice(games.indexOf(game), 1)
}
const playing = () => games.findLast((g) => g.live())
// Where the controllers are asked for: a game that is half of a page asks there.
let all = () => navigator.getGamepads?.() ?? []
export function ask(f) {
  all = f
  begin()
}
// Or another device is the controller, and this is what it says:
// { a: both sticks, b: names of buttons, taps: pressed since the last look, t: how far to turn, r: running, kind, tell(what) }.
let far = null
export function drive(source) {
  far = source
  begin()
}
const now = () => all()[slot]
function let_() {
  Object.assign(pad, { lx: 0, ly: 0, rx: 0, ry: 0, run: false })
  pad.down.clear()
}
// Takes out the slack in the middle and at the rim, all round.
function stick(x, y, slack) {
  const l = Math.hypot(x, y)
  if (l < slack) return [0, 0]
  const k = Math.min(1, (l - slack) / (0.96 - slack)) / l
  return [x * k, -y * k]
}
function print(kind) {
  pad.kind = kind
  for (const k in printed.xbox) document.body.style.setProperty('--pad-' + k, "'" + printed[kind][k] + "'")
}
// The controller on this device, in the same words another device would use.
function near() {
  let g = now()
  // Whichever is touched is the one.
  for (const o of all())
    if (o && o !== g && o.buttons.length >= 12 && (!g || o.buttons.some((b) => b.pressed))) {
      g = o
      slot = o.index
      print(/054c|playstation|dualsense|dualshock/i.test(o.id) ? 'ps' : 'xbox')
    }
  return g && {
    a: [...stick(g.axes[0] ?? 0, g.axes[1] ?? 0, 0.17), ...stick(g.axes[2] ?? 0, g.axes[3] ?? 0, 0.13)],
    b: names.filter((n, i) => {
      const b = g.buttons[i]
      return b && (b.pressed || b.value > (pad.down.has(n) ? 0.18 : 0.32))
    }),
  }
}
let told = ''
function poll(time) {
  if (!running) return
  requestAnimationFrame(poll)
  const dt = Math.min(0.1, (time - last) / 1000)
  last = time
  const r = far ?? near()
  if (!r) return by.pad && hand(false)
  // A tap can be over before anybody looks. It counts all the same.
  const { a: [lx, ly, rx, ry] } = r,
    pressed = far ? [...new Set([...far.b, ...far.taps.splice(0)])] : r.b
  if (!by.pad) {
    if (!far && !pressed.length && Math.hypot(lx, ly) < 0.5 && Math.hypot(rx, ry) < 0.5) return
    hand(true)
  }
  if (far && pad.kind !== far.kind) print(far.kind)
  pad.run = !!r.r
  Object.assign(pad, { lx, ly, rx, ry })
  const fresh = pressed.filter((n) => !pad.down.has(n)),
    gone = [...pad.down].filter((n) => !pressed.includes(n))
  pad.down = new Set(pressed)
  for (const n of gone) {
    held.delete(n)
    if (n === 'a') cursor.up()
    playing()?.press(n, false)
  }
  for (const n of fresh) {
    const game = playing()
    if (game) game.press(n, true)
    else menu(n)
  }
  const game = playing()
  if (game) {
    cursor.hide()
    // Slow in the middle, fast at the rim, and faster still when it is held there.
    const l = Math.hypot(rx, ry)
    turned = Math.abs(rx) > 0.94 ? Math.min(1, turned + dt * 2.6) : 0
    if (l) {
      const k = l ** 0.75 * settings.look * dt
      game.turn(rx * k * (3 + 1.7 * turned), ry * k * 1.9)
    }
    // A thumb on glass says how far, not how fast.
    if (far?.t[0] || far?.t[1]) game.turn(...far.t.splice(0, 2, 0, 0))
  } else steer(dt)
  if (far) {
    far.t[0] = far.t[1] = 0
    const news = JSON.stringify({ mode: game?.name ?? 'menu', ...game?.facts?.() })
    if (news !== told) far.tell(JSON.parse((told = news)))
  }
}
function begin() {
  if (running || !(far || navigator.getGamepads)) return
  running = true
  last = performance.now()
  requestAnimationFrame(poll)
}

// --- menus --------------------------------------------------------------------
// The cross or the left stick walks from button to button, A presses, B goes
// back. On the plan the stick moves a pointer and A holds what is under it.
const held = new Map()
const seen = (n) => n.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) ?? n.getClientRects().length > 0
const front = () => {
  const modal = $('#modal')
  return modal.open ? modal : ($('#paper') ?? [...document.querySelectorAll('#below, #table, #hub, #title')].find(seen) ?? document.body)
}
const choices = (root) => [...root.querySelectorAll('button, select, input')].filter((n) => !n.disabled && seen(n))
// The first thing to stand on: what the page thinks is most likely.
let page = null,
  chosen = false
function stand() {
  const root = front(),
    all = choices(root),
    at = document.activeElement,
    best = all.find((n) => n.classList.contains('primary'))
  if (page !== root.firstElementChild) {
    page = root.firstElementChild
    chosen = false
  }
  // Until he has walked himself, he stands on the main button, even if that
  // one only woke up a moment ago.
  if (all.includes(at) && (chosen || at === best || !best)) return at
  const to = best ?? all[0]
  to?.focus({ preventScroll: false })
  return to
}
function walk(dx, dy) {
  const from = stand()
  if (!from) return
  chosen = true
  if (dx && from.type === 'range') {
    dx > 0 ? from.stepUp() : from.stepDown()
    from.dispatchEvent(new Event('input', { bubbles: true }))
    return
  }
  if (dx && from.tagName === 'SELECT') {
    from.selectedIndex = Math.max(0, Math.min(from.length - 1, from.selectedIndex + dx))
    from.dispatchEvent(new Event('change', { bubbles: true }))
    return
  }
  const a = from.getBoundingClientRect(),
    mid = (r) => [r.left + r.width / 2, r.top + r.height / 2]
  let to = null,
    least = Infinity
  for (const n of choices(front())) {
    if (n === from) continue
    const b = n.getBoundingClientRect(),
      [x, y] = mid(b),
      [ax, ay] = mid(a)
    // How far ahead it lies, and how far beside the way.
    const ahead = dx ? (dx > 0 ? b.left - a.right : a.left - b.right) : dy > 0 ? b.top - a.bottom : a.top - b.bottom
    if (dx ? (x - ax) * dx < 6 : (y - ay) * dy < 6) continue
    const beside = dx ? Math.max(0, b.top - a.bottom, a.top - b.bottom) : Math.max(0, b.left - a.right, a.left - b.right)
    if (ahead < -Math.min(dx ? b.width : b.height, dx ? a.width : a.height) * 0.6) continue
    const d = Math.max(0, ahead) + beside * 3 + Math.abs(dx ? y - ay : x - ax) * 0.2
    if (d < least) {
      least = d
      to = n
    }
  }
  to?.focus()
  to?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}
function back() {
  const root = front()
  if (root === $('#modal')) {
    if (root.querySelector('#cancel')) return root.querySelector('#cancel').click()
    // Whatever Escape would do.
    if (!root.dispatchEvent(new Event('cancel', { cancelable: true }))) return
    if (root.onclose || !root.querySelector('.plain')) return root.close()
  }
  const ways = choices(root).filter((n) => n.classList.contains('plain') && !n.dataset.armed)
  ways.at(-1)?.click()
}
// The back button of a phone: out of a menu, or out of the fight for a moment.
export function stepBack() {
  const game = !$('#modal').open && playing()
  if (!game) return back()
  if (game.back) return game.back()
  game.press('start', true)
  game.press('start', false)
}
function menu(n) {
  const way = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[n]
  if (way) {
    cursor.hide()
    held.set(n, 0.42)
    return walk(...way)
  }
  if ((n === 'b' || n === 'back') && !$('#modal').open && games.some((g) => g.away?.())) return
  if (n === 'b') return back()
  if (n === 'start' && $('#modal').open) return back()
  if (n !== 'a') return
  if (cursor.on) return cursor.press()
  const at = stand()
  if (at?.type !== 'range') at?.click()
}
function steer(dt) {
  if (by.pad && document.activeElement !== null && !cursor.on) stand()
  for (const [n, t] of held) {
    if (n.startsWith('stick')) continue
    if (t - dt > 0) held.set(n, t - dt)
    else {
      held.set(n, 0.11)
      walk(...{ up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[n])
    }
  }
  const { lx, ly, ry } = pad,
    l = Math.hypot(lx, ly)
  if (!$('#modal').open && seen($('#table'))) {
    if (l) cursor.move(lx * l * dt, -ly * l * dt)
  } else {
    cursor.hide()
    // The stick as a cross: once per push, then again and again.
    if (l > 0.6) {
      const t = (held.get('stick') ?? 0) - dt
      if (t <= 0) {
        walk(...(Math.abs(lx) > Math.abs(ly) ? [Math.sign(lx), 0] : [0, -Math.sign(ly)]))
        held.set('stick', held.has('stick') ? 0.13 : 0.42)
      } else held.set('stick', t)
    } else if (l < 0.4) held.delete('stick')
  }
  // The right stick reads on.
  if (ry) {
    let n = document.activeElement
    while (n && n !== document.body && n.scrollHeight <= n.clientHeight + 2) n = n.parentElement
    n?.scrollBy?.(0, -ry * 900 * dt)
  }
}
// A pointer for the plan, where things lie anywhere.
const cursor = {
  on: false, x: 0, y: 0, node: null, grip: null,
  tell(kind, at) {
    at?.dispatchEvent(new PointerEvent(kind, { bubbles: true, cancelable: true, pointerId: 77, pointerType: 'mouse', button: 0, buttons: kind === 'pointerup' ? 0 : 1, clientX: cursor.x, clientY: cursor.y }))
  },
  move(dx, dy) {
    if (!cursor.on) {
      cursor.on = true
      cursor.node ??= document.body.appendChild(Object.assign(document.createElement('div'), { id: 'cursor' }))
      cursor.node.hidden = false
      if (!cursor.x) Object.assign(cursor, { x: innerWidth * 0.36, y: innerHeight * 0.6 })
      document.activeElement?.blur()
    }
    const k = innerHeight * 1.05
    cursor.x = Math.max(4, Math.min(innerWidth - 4, cursor.x + dx * k))
    cursor.y = Math.max(4, Math.min(innerHeight - 4, cursor.y + dy * k))
    cursor.node.style.transform = 'translate(' + cursor.x + 'px,' + cursor.y + 'px)'
    if (cursor.grip) cursor.tell('pointermove', cursor.grip)
  },
  press() {
    const at = document.elementFromPoint(cursor.x, cursor.y)
    cursor.grip = at
    cursor.tell('pointerdown', at)
  },
  up() {
    const at = cursor.grip
    if (!at) return
    cursor.grip = null
    cursor.tell('pointerup', at)
    at.closest?.('button')?.click()
  },
  hide() {
    if (!cursor.on) return
    cursor.up()
    cursor.on = false
    cursor.node.hidden = true
  },
}

// --- which of them is in use
addEventListener('gamepadconnected', begin)
addEventListener('pointerdown', (e) => {
  if (!e.isTrusted) return
  if (e.pointerType === 'touch' && !by.touch) by.touch = true
  hand(false)
  show()
}, true)
addEventListener('mousemove', (e) => e.isTrusted && Math.abs(e.movementX) + Math.abs(e.movementY) > 12 && hand(false), true)
// Some systems turn the buttons of a controller into keys as well.
addEventListener('keydown', (e) => e.isTrusted && !now()?.buttons.some((b) => b.pressed) && hand(false), true)
if (navigator.getGamepads?.()?.some?.((g) => g)) begin()
show()
