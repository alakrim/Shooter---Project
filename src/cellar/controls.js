import { by, pad, plays } from '../pad.js'
import { seated, settings } from '../ui.js'

// Thumbs, a mouse and keys, or a controller. `read()` gives the rules one step
// of input; a tap counts once however long the frame was.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

export function createControls(root, { pause }) {
  const q = (name) => root.querySelector('.' + name)
  const field = q('field'),
    ring = q('stick'),
    knob = q('stick i')
  const c = { yaw: 0, pitch: 0, live: false, aim: false, drag: 1, fire: false, act: false }
  const taps = { reload: false, lamp: false, dress: false, other: false }
  const keys = new Set()
  let left = null,
    right = null,
    trigger = null,
    dash = false,
    sx = 0,
    sz = 0,
    run = false

  c.look = (dx, dy) => {
    const k = settings.look * (c.aim ? 0.5 : 1) * (by.touch ? 3.3 / innerHeight : 0.0032) * c.drag
    c.yaw += dx * k
    c.pitch = clamp(c.pitch - dy * k, -1.2, 1.05)
  }
  function stick(e) {
    const r = ring.getBoundingClientRect()
    const x = e.clientX - r.left - r.width / 2,
      z = r.top + r.height / 2 - e.clientY
    const d = Math.max(r.width * 0.33, Math.hypot(x, z))
    sx = x / d
    sz = z / d
    run = z > r.width * (run ? 0.49 : 0.61) && sz >= 0.8
    knob.style.transform = 'translate(' + sx * 72 + '%,' + -sz * 72 + '%)'
  }
  field.oncontextmenu = (e) => e.preventDefault()
  field.onpointerdown = (e) => {
    if (!c.live) return
    field.setPointerCapture(e.pointerId)
    if (e.pointerType === 'mouse') {
      if (!document.pointerLockElement) field.requestPointerLock?.()?.catch?.(() => {})
      if (e.button === 2) c.aim = true
      else if (e.button === 0) c.fire = true
      right = e
    } else if (e.clientX < innerWidth * 0.42 && !left) {
      left = e
      stick(e)
    } else if (!right) right = e
  }
  const slide = (e) => {
    if (document.pointerLockElement) return
    if (e.pointerId === left?.pointerId) stick(e)
    if (e.pointerId === trigger?.pointerId) {
      c.look(e.clientX - trigger.clientX, e.clientY - trigger.clientY)
      trigger = e
    } else if (e.pointerId === right?.pointerId) {
      c.look(e.clientX - right.clientX, e.clientY - right.clientY)
      right = e
    }
  }
  field.onpointermove = slide
  // The trigger thumb keeps looking round while it holds.
  const shoot = q('fire')
  shoot.onpointerdown = (e) => {
    if (trigger) return
    e.preventDefault()
    shoot.setPointerCapture(e.pointerId)
    c.fire = true
    trigger = e
  }
  shoot.onpointermove = slide
  const act = q('act')
  act.onpointerdown = (e) => {
    e.preventDefault()
    act.setPointerCapture(e.pointerId)
    c.act = true
    act.pointer = e.pointerId
  }
  function tap(name, what) {
    q(name).onpointerdown = (e) => {
      e.preventDefault()
      what()
    }
  }
  tap('aim', () => (c.aim = !c.aim))
  tap('reload', () => (taps.reload = true))
  tap('lamp', () => (taps.lamp = true))
  tap('dress', () => (taps.dress = true))
  tap('other', () => (taps.other = true))
  tap('pause', pause)

  const off = new AbortController()
  const on = (target, name, f) => target.addEventListener(name, f, { signal: off.signal })
  function release(e) {
    if (e.pointerId === left?.pointerId) {
      left = null
      run = false
      sx = sz = 0
      knob.style.transform = ''
    }
    if (e.pointerId === right?.pointerId) right = null
    if (e.pointerId === trigger?.pointerId) {
      trigger = null
      c.fire = false
    }
    if (e.pointerId === act.pointer) {
      act.pointer = null
      c.act = keys.has('KeyE')
    }
    if (e.pointerType === 'mouse') {
      if (e.button === 0) c.fire = false
      if (e.button === 2) c.aim = false
    }
  }
  for (const n of ['pointerup', 'pointercancel']) on(window, n, release)
  on(document, 'mousemove', (e) => {
    if (c.live && document.pointerLockElement) c.look(e.movementX, e.movementY)
  })
  on(document, 'mousedown', (e) => {
    if (!c.live || !document.pointerLockElement) return
    if (e.button === 0) c.fire = true
    if (e.button === 2) c.aim = true
  })
  on(document, 'mouseup', (e) => {
    if (e.button === 0) c.fire = false
    if (e.button === 2) c.aim = false
  })
  on(document, 'keydown', (e) => {
    if (!c.live || e.repeat) return
    keys.add(e.code)
    if (e.code === 'Escape' || e.code === 'KeyP') pause()
    if (e.code === 'KeyR') taps.reload = true
    if (e.code === 'KeyF') taps.lamp = true
    if (e.code === 'KeyH') taps.dress = true
    if (e.code === 'KeyQ') taps.other = true
    if (e.code === 'KeyE') c.act = true
    if (e.code === 'Space') {
      e.preventDefault()
      c.fire = true
    }
  })
  on(document, 'keyup', (e) => {
    keys.delete(e.code)
    if (e.code === 'KeyE') c.act = false
    if (e.code === 'Space') c.fire = false
  })
  on(document, 'visibilitychange', () => document.hidden && pause())
  if (!seated) on(window, 'blur', pause)
  // Leaving the mouse free on purpose is a pause as well.
  on(document, 'pointerlockchange', () => {
    if (!document.pointerLockElement && c.live && !by.touch && !by.pad) pause()
  })

  // The controller. Left walks, right looks, the triggers aim and fire.
  const unplug = plays({
    name: 'cellar',
    live: () => c.live,
    facts: () => c.facts?.(),
    turn(yaw, pitch) {
      const k = (c.aim ? 0.45 : 1) * c.drag
      c.yaw += yaw * k
      c.pitch = clamp(c.pitch + pitch * k, -1.2, 1.05)
    },
    press(n, down) {
      if (n === 'rt') c.fire = down
      if (n === 'lt') c.aim = down
      if (n === 'a') c.act = down
      if (!down) return
      if (n === 'x') taps.reload = true
      if (n === 'y') taps.other = true
      if (n === 'lb') taps.dress = true
      if (n === 'rb' || n === 'up') taps.lamp = true
      if (n === 'ls') dash = !dash
      if (n === 'start') pause()
    },
  })

  c.read = () => {
    // Running ends when the stick comes back.
    if (pad.ly < 0.55) dash = false
    const input = {
      x: sx + Number(keys.has('KeyD')) - Number(keys.has('KeyA')) + pad.lx,
      z: sz + Number(keys.has('KeyW')) - Number(keys.has('KeyS')) + pad.ly,
      run: run || dash || pad.run || keys.has('ShiftLeft') || keys.has('ShiftRight'),
      yaw: c.yaw, pitch: c.pitch, aim: c.aim, fire: c.fire, act: c.act,
      magnet: by.touch || by.pad ? 0.1 : 0,
      ...taps,
    }
    for (const k in taps) taps[k] = false
    return input
  }
  c.arrows = (dt) => {
    const k = 1000 * dt
    if (keys.has('ArrowRight')) c.look(k, 0)
    if (keys.has('ArrowLeft')) c.look(-k, 0)
    if (keys.has('ArrowUp')) c.look(0, -k * 0.7)
    if (keys.has('ArrowDown')) c.look(0, k * 0.7)
  }
  c.let = () => {
    left = right = trigger = null
    sx = sz = 0
    run = dash = false
    c.fire = c.act = c.aim = false
    act.pointer = null
    for (const k in taps) taps[k] = false
    keys.clear()
    knob.style.transform = ''
  }
  c.dispose = () => {
    off.abort()
    unplug()
  }
  return c
}
