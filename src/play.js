import { sprintFactor } from './arsenal.js'
import { icon, symbols } from './icons.js'
import { report } from './report.js'
import { receive } from './protocol.js'
import { World } from './world.js'
import {
  advance,
  blastShielded,
  assign,
  clamp,
  create,
  distance,
  fuze,
  roles,
  objectives,
  step,
  visible,
  identified,
  sight,
  trace,
  smokeRadius,
  weapons,
  lead,
} from './battle.js'
import { footfall } from './stride.js'
import { height } from './ground.js'
import { audio } from './sound.js'
import { Mud } from './mud.js'

const $ = (q) => document.querySelector(q),
  overlay = $('#overlay'),
  ctx = overlay.getContext('2d')
const modal = $('#modal'),
  keys = new Set()
const input = { x: 0, z: 0, pitch: 0, yaw: 0, zoom: false, fire: false, reload: false, crouch: false }
let world,
  s,
  p,
  orders,
  drawSound,
  active = false,
  paused = false,
  swapAt = 0,
  respawn = 0,
  frags = 0,
  hit = 0,
  hurt = 0
let last,
  bank = 0,
  raf,
  frames = 0,
  sample,
  vignette
let threat = 0,
  aimReturn = 0,
  flash = 0,
  hitBearing = 0,
  insideSmoke = 0
let net,
  ally = -1,
  debrief = null
const footsteps = new Int32Array(200),
  confirmed = new Float32Array(200),
  mud = new Mud()
let left,
  right,
  trigger,
  stickX = 0,
  stickZ = 0
const touch = matchMedia('(pointer:coarse)').matches
function resize() {
  const pixel = Math.min(1.5, devicePixelRatio)
  overlay.width = innerWidth * pixel
  overlay.height = innerHeight * pixel
  ctx.setTransform(pixel, 0, 0, pixel, 0, 0)
  vignette = ctx.createRadialGradient(
    innerWidth / 2,
    innerHeight / 2,
    innerHeight * 0.18,
    innerWidth / 2,
    innerHeight / 2,
    innerWidth * 0.58,
  )
  vignette.addColorStop(0, '#00000000')
  vignette.addColorStop(0.64, '#070e1724')
  vignette.addColorStop(1, '#07101a8c')
  world?.resize()
}
addEventListener('resize', resize)
function clear() {
  keys.clear()
  left = right = trigger = null
  stickRun = false
  stickX = stickZ = 0
  input.frag = input.smoke = input.fire = input.reload = false
  $('#stick i').style.transform = ''
}
function take(id) {
  if (id < 0) return
  p = s.units[id]
  input.yaw = p.yaw
  input.pitch = -0.152
  input.zoom = false
  input.crouch = !!(p.watch?.low && distance(p, p.watch) < 0.55)
  hurt = respawn = aimReturn = threat = flash = 0
  audio.reset()
  mud.reset()
  confirmed.fill(0)
  for (const u of s.units) footsteps[u.id] = footfall(u)
  $('#insignia').innerHTML = icon(symbols[p.role])
  $('#identity b').textContent = p.name || roles[p.role].name + '  #' + String(p.id + 1).padStart(2, '0')
  for (const id of ['#aim', '#duck']) {
    const on = id === '#duck' && input.crouch
    $(id).classList.toggle('on', on)
    $(id).setAttribute('aria-pressed', String(on))
  }
  clear()
}
function swap() {
  if (!active || paused || !p.hp || s.tick < swapAt || s.alive[0] < 2) return
  if (net) {
    transmit(true)
    return
  }
  take(assign(s, [p.id]))
  swapAt = s.tick + 240
}
function detach() {
  if (!net) return
  net.socket.onclose = net.socket.onmessage = null
  net.socket.close()
  net = null
}
function exit() {
  detach()
  active = false
  cancelAnimationFrame(raf)
  document.exitPointerLock?.()
  modal.close()
  clear()
  audio.mix(false)
  $('#plan').hidden = false
  $('#live').hidden = $('#portrait').hidden = true
}
function pause() {
  if (!active || paused) return
  cancelAnimationFrame(raf)
  paused = true
  clear()
  audio.mix(false)
  document.exitPointerLock?.()
  modal.innerHTML =
    '<label>BLACK RIDGE</label><h2>PAUSED</h2><p>' +
    (touch
      ? 'Left thumb to move. Drag on the right to look. Hold the bullet button to fire. Tap the canister for smoke or the round grenade for a timed explosion.'
      : 'WASD to move. Click the field for mouse look, or drag to aim. Fire with left click or Space. Right click to zoom. C crouches, R reloads, G throws smoke, F throws a grenade, Q swaps.') +
    '</p><p>' +
    weapons[p.weapon].name +
    ' · ' +
    roles[p.role].task +
    ' · ' +
    (p.tactic === 'Hold' ? 'Hold position' : p.tactic + ' → ' + p.order) +
    '</p><button class="primary">RESUME</button><button id="mix"></button><button id="leave">' +
    (debrief ? 'RETREAT' : 'RETURN TO MAP') +
    '</button>'
  if (net) modal.querySelector('h2').textContent = 'CO-OP / MATCH STILL LIVE'
  const label = () => ($('#mix').textContent = audio.enabled ? 'MUTE SOUND' : 'ENABLE SOUND')
  label()
  $('#mix').onclick = () => {
    audio.toggle()
    label()
    drawSound()
  }
  // Leaving a campaign mission is a retreat: the survivors come home, the
  // fallen stay where they fell and the mission counts as lost.
  $('#leave').onclick = debrief
    ? () => {
        modal.close()
        s.winner = 1
        s.retreat = true
        end()
      }
    : exit
  modal.querySelector('.primary').onclick = resume
  modal.showModal()
}
function resume() {
  modal.close()
  paused = false
  last = sample = performance.now()
  frames = 0
  audio.mix(true)
  raf = requestAnimationFrame(frame)
}
function end() {
  if (net) {
    modal.close()
    detach()
    orders = null
  }
  paused = true
  clear()
  document.exitPointerLock?.()
  audio.mix(false)
  if (debrief) {
    const show = debrief
    active = false
    $('#plan').hidden = false
    $('#live').hidden = $('#portrait').hidden = true
    show(s, frags)
    return
  }
  modal.innerHTML = report(s, frags, !orders)
  modal.querySelector('.primary').onclick = () => {
    exit()
    if (orders) start(orders, drawSound, null, s.size)
  }
  $('#leave').onclick = exit
  modal.showModal()
}
modal.oncancel = (e) => {
  if (!active) return
  e.preventDefault()
  if (s.winner === -1) resume()
  else exit()
}
// Android generates a compatibility click only for the primary touch.
// Dispatch every pad on its own press. Keep keyboard and accessibility clicks.
function press(id, action) {
  const button = $(id)
  button.onpointerdown = (e) => {
    if (e.button !== 0 || !active || paused || button.disabled) return
    e.preventDefault()
    action()
  }
  button.onclick = (e) => {
    if (e.detail === 0 && active && !paused && !button.disabled) action()
  }
}
function toggle(name, id) {
  input[name] = !input[name]
  $(id).classList.toggle('on', input[name])
  $(id).setAttribute('aria-pressed', String(input[name]))
}
press('#pause', pause)
press('#swap', swap)
press('#aim', () => toggle('zoom', '#aim'))
press('#duck', () => toggle('crouch', '#duck'))
press('#smoke', () => {
  if (p.smoke) input.smoke = true
})
press('#frag', () => {
  if (p.frag) input.frag = true
})
press('#reload', () => {
  input.reload = true
})
function look(dx, dy) {
  const k = (input.zoom ? 0.56 : 1) * (touch ? 3.1 / innerHeight : 0.0034)
  input.yaw += dx * k
  input.pitch = clamp(input.pitch - dy * k, -0.73, 0.63)
}
let stickRun = false
const field = $('#input')
field.oncontextmenu = (e) => e.preventDefault()
field.onpointerdown = (e) => {
  field.setPointerCapture(e.pointerId)
  if (e.pointerType === 'mouse') {
    if (e.button === 2) {
      toggle('zoom', '#aim')
      return
    }
    if (!document.pointerLockElement) field.requestPointerLock?.()?.catch(() => {})
    input.fire = true
    right = e
  } else if (e.clientX < innerWidth * 0.42 && !left) {
    left = e
    stick(e)
  } else if (!right) right = e
}
function stick(e) {
  const el = $('#stick').getBoundingClientRect()
  const x = e.clientX - el.left - el.width / 2,
    z = el.top + el.height / 2 - e.clientY
  const d = Math.max(el.width * 0.33, Math.hypot(x, z))
  stickX = x / d
  stickZ = z / d
  stickRun = z > el.width * (stickRun ? 0.49 : 0.61) && stickZ >= 0.8
  $('#stick i').style.transform = 'translate(' + stickX * 72 + '%,' + -stickZ * 72 + '%)'
}
field.onpointermove = (e) => {
  if (document.pointerLockElement) return
  if (e.pointerId === left?.pointerId) stick(e)
  if (e.pointerId === trigger?.pointerId) {
    look(e.clientX - trigger.clientX, e.clientY - trigger.clientY)
    trigger = e
  } else if (e.pointerId === right?.pointerId) {
    look(e.clientX - right.clientX, e.clientY - right.clientY)
    right = e
  }
}
$('#fire').onpointerdown = (e) => {
  if (trigger) return
  e.preventDefault()
  $('#fire').setPointerCapture(e.pointerId)
  input.fire = true
  trigger = e
}
$('#fire').onpointermove = field.onpointermove
function release(e) {
  if (e.pointerId === left?.pointerId) {
    left = null
    stickRun = false
    stickX = stickZ = 0
    $('#stick i').style.transform = ''
  }
  if (e.pointerId === right?.pointerId) right = null
  if (e.pointerId === trigger?.pointerId) {
    trigger = null
    input.fire = false
  }
  if (e.pointerType === 'mouse' && e.button === 0) input.fire = false
}
window.addEventListener('pointerup', release)
window.addEventListener('pointercancel', release)
field.addEventListener('lostpointercapture', release)
$('#fire').addEventListener('lostpointercapture', release)
document.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement) look(e.movementX, e.movementY)
})
document.addEventListener('mousedown', (e) => {
  if (document.pointerLockElement && e.button === 0) input.fire = true
})
document.addEventListener('mouseup', () => {
  if (document.pointerLockElement) input.fire = false
})
document.addEventListener('keydown', (e) => {
  if (!active || paused || e.repeat) return
  keys.add(e.code)
  if (e.code === 'Escape' || e.code === 'KeyP') pause()
  if (e.code === 'KeyQ') swap()
  if (e.code === 'KeyC') $('#duck').click()
  if (e.code === 'KeyG') $('#smoke').click()
  if (e.code === 'KeyF') $('#frag').click()
  if (e.code === 'KeyR') input.reload = true
  if (e.code === 'Space') {
    e.preventDefault()
    input.fire = true
  }
})
document.addEventListener('keyup', (e) => {
  keys.delete(e.code)
  if (e.code === 'Space') input.fire = false
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause()
})
window.addEventListener('blur', pause)

function tick() {
  input.sprint = stickRun || keys.has('ShiftLeft') || keys.has('ShiftRight')
  input.x = stickX + Number(keys.has('KeyD')) - Number(keys.has('KeyA'))
  input.z = stickZ + Number(keys.has('KeyW')) - Number(keys.has('KeyS'))
  if (keys.has('ArrowRight')) look(17, 0)
  if (keys.has('ArrowLeft')) look(-17, 0)
  if (keys.has('ArrowUp')) look(0, -12)
  if (keys.has('ArrowDown')) look(0, 12)
  if (net) {
    if (!net.sent || performance.now() - net.sent > 28 || input.reload || input.smoke || input.frag)
      transmit()
    input.smoke = input.frag = input.reload = false
    return
  }
  advance(s, { [p.id]: input })
  input.smoke = input.frag = input.reload = false
  events(s.events)
  if (!p.hp) {
    if (!respawn) respawn = s.tick + 45
    if (s.tick >= respawn) take(assign(s))
  }
}
function splash(e) {
  const d = distance(e, p)
  const radius = e.frag ? 8 : 16
  if (d >= radius) return
  const covered = blastShielded(e, p, s.obstacles)
  const delay = mud.burst(e, p, input.yaw, s.tick, covered)
  if (audio.bank)
    audio.sample('slop', (0.13 + 1.1 * (1 - d / radius)) * (covered ? 0.45 : 1), 0, 0.74, false, delay)
}
function events(list) {
  for (const e of list) {
    world.event(e, p, s.obstacles)
    audio.event(e, p, input.yaw, s.obstacles, world.field.surface)
    if (e.kind === 'hit') {
      if (e.by === p.id) {
        hit = e.dead ? 0.36 : 0.17
        if (e.dead) frags++
      }
      if (e.id === p.id) {
        hurt = 1
        const src = s.units[e.by] ?? list.find((v) => v.kind === 'shell')
        if (src) {
          threat = 1
          hitBearing = Math.atan2(src.x - p.x, p.z - src.z)
        }
      }
    }
    if (e.kind === 'shell') {
      flash = Math.max(flash, clamp(1 - distance(e, p) / (e.frag ? 11 : 22), 0, 1) * (e.frag ? 0.37 : 0.7))
      splash(e)
    }
    if (e.kind === 'shot' && e.id === p.id) {
      const kick =
        [0.014, 0.007, 0.012, 0.026, 0.011][weapons[p.weapon].model] *
        (weapons[p.weapon].pellets ? 1.9 : 1) *
        (input.crouch ? 0.65 : 1)
      const next = Math.min(0.62, input.pitch + kick)
      aimReturn += (next - input.pitch) * 0.77
      input.pitch = next
    }
  }
}

function transmit(swap = false) {
  if (net.socket.readyState !== WebSocket.OPEN) return
  net.sent = performance.now()
  net.socket.send(JSON.stringify({ ...input, id: p.id, swap }))
}
function online(connection) {
  net = connection
  const { socket, msg } = net
  receive(s, msg.state)
  take(msg.id)
  socket.onmessage = (e) => {
    const packet = JSON.parse(e.data)
    receive(s, packet.state)
    ally = packet.ally
    swapAt = packet.cooldown
    if (packet.id !== p.id) take(packet.id)
    if (!paused) events(packet.events)
    if (s.winner !== -1) end()
  }
  // Acknowledge the first snapshot before a slow first frame can stall LAN startup.
  transmit()
  socket.onclose = () => {
    exit()
    modal.innerHTML =
      '<h2>CO-OP ENDED</h2><p>Your partner or the host disconnected.</p><button class="primary">RETURN TO MAP</button>'
    modal.querySelector('button').onclick = () => modal.close()
    modal.showModal()
  }
}

const cyan = '#79dcff',
  coral = '#ff7861'
function dot(x, y, r, c) {
  ctx.fillStyle = c
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
}
function text(node, value) {
  if (node.textContent !== value) node.textContent = value
}
function guidance(scale, r, k) {
  const leader = p.followId !== undefined && s.units[p.followId]?.hp > 0 ? s.units[p.followId] : null
  const turn = leader ? null : p.waypoints[0]
  const holding = p.tactic === 'Hold'
  const suppressing = p.action === 'suppress'
  const retreating = p.action === 'retreat'
  const covering = !holding && (p.role === 2 || p.role === 3)
  const flag = objectives.find((f) => f.name === p.order) ?? objectives[0]
  const next = leader ?? turn ?? (holding || covering || suppressing || retreating ? { x: p.gx, z: p.gz } : flag)
  const meters = distance(p, next)
  const label = leader
    ? (p.action === 'heal' ? 'HEAL ' : 'FOLLOW ') + (leader.name || roles[leader.role].name.toUpperCase())
    : turn
      ? 'WAYPOINT'
      : retreating
        ? 'FALL BACK'
        : suppressing
          ? 'SUPPRESS ' + p.order
          : holding
            ? 'HOLD'
            : p.action === 'heal'
              ? 'HEAL · ' + p.order
              : p.action === 'attack'
                ? 'ATTACK ' + p.order
                : covering
                  ? 'COVER ' + p.order
                  : p.order + ' · ' + flag.site.toUpperCase()
  const guide = $('#guide')
  const onWatch = p.watch && meters < 1.6
  const heading = onWatch ? Math.round((p.watch.yaw * 180) / Math.PI + 360) % 360 : 0
  text(
    guide,
    onWatch
      ? 'GUARD  ' + String(heading).padStart(3, '0') + '°' + (p.watch.low ? '  LOW' : '')
      : label + '   ' + Math.round(meters) + ' M',
  )
  const directed = !!leader || !!turn || holding || covering || suppressing || retreating || p.customOrder
  guide.classList.toggle('directed', directed)
  const color = leader ? '#45d9e8' : retreating ? '#ff7866' : directed ? '#ffbd61' : '#9ddfff'
  if (onWatch) {
    ctx.save()
    ctx.rotate(p.watch.yaw)
    ctx.beginPath()
    ctx.moveTo(-4 * k, -r + 11 * k)
    ctx.lineTo(0, -r + 4 * k)
    ctx.lineTo(4 * k, -r + 11 * k)
    ctx.strokeStyle = color
    ctx.lineWidth = 2 * k
    ctx.stroke()
    ctx.restore()
    return
  }
  if (meters < 2) return
  const factor = Math.min((r - 5 * k) / meters, scale)
  const x = (next.x - p.x) * factor,
    y = (next.z - p.z) * factor
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(x, y)
  ctx.strokeStyle = color
  ctx.lineWidth = 1.4 * k
  ctx.setLineDash([3 * k, 3 * k])
  ctx.stroke()
  ctx.translate(x, y)
  ctx.rotate(Math.atan2(y, x))
  ctx.beginPath()
  ctx.moveTo(4 * k, 0)
  ctx.lineTo(-3 * k, 3.8 * k)
  ctx.lineTo(-3 * k, -3.8 * k)
  ctx.fillStyle = color
  ctx.fill()
  ctx.restore()
}
function radar(w, h, k) {
  const r = h * 0.088,
    scale = r / 33
  ctx.save()
  ctx.translate(w * 0.968 - r - Math.min(h * 0.16, w * 0.115), h * 0.128)
  dot(0, 0, r, '#0d1b25ad')
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.clip()
  const arc = Math.atan(Math.tan((world.cam.fov * Math.PI) / 360) * world.cam.aspect)
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.arc(0, 0, r, -Math.PI / 2 - arc, -Math.PI / 2 + arc)
  ctx.fillStyle = '#b9def126'
  ctx.fill()
  ctx.strokeStyle = '#c2dfeb42'
  ctx.lineWidth = 0.85
  for (const fraction of [0.33, 0.667, 1]) {
    ctx.beginPath()
    ctx.arc(0, 0, r * fraction, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.beginPath()
  ctx.moveTo(-r, 0)
  ctx.lineTo(r, 0)
  ctx.moveTo(0, -r)
  ctx.lineTo(0, r)
  ctx.stroke()
  ctx.save()
  ctx.rotate(-input.yaw)
  ctx.fillStyle = '#c4d2cc6b'
  for (const c of s.obstacles) {
    ctx.fillRect((c.x - p.x - c.w * 0.5) * scale, (c.z - p.z - c.d * 0.5) * scale, c.w * scale, c.d * scale)
  }
  for (const f of s.flags) {
    ctx.strokeStyle = [cyan, coral][f.owner] || '#faf3da8c'
    ctx.strokeRect((f.x - p.x) * scale - k * 3, (f.z - p.z) * scale - k * 3, k * 6, k * 6)
  }
  guidance(scale, r, k)
  for (const g of s.grenades) {
    const x = (g.x - p.x) * scale,
      z = (g.z - p.z) * scale
    dot(x, z, 6 * scale, '#ff994a46')
    dot(x, z, 3 * k, '#ffbd5e')
  }
  for (const cloud of s.screens)
    dot((cloud.x - p.x) * scale, (cloud.z - p.z) * scale, smokeRadius(s, cloud) * scale, '#f1f1e999')
  if (s.impact) {
    const x = (s.impact.x - p.x) * scale,
      z = (s.impact.z - p.z) * scale
    dot(x, z, 9 * scale, '#ff630042')
    dot(x, z, 2.4 * k, '#ffb34e')
    ctx.beginPath()
    ctx.arc(x, z, 9 * scale, -Math.PI / 2, Math.PI * (1.5 - 1.2 * fuze(s.tick)))
    ctx.strokeStyle = '#ffae55'
    ctx.lineWidth = 1.6 * k
    ctx.stroke()
  }
  for (const u of s.units) {
    if (!u.hp || u.id === p.id || (u.side && (confirmed[u.id] < 0.32 || distance(u, p) >= 22))) continue
    dot((u.x - p.x) * scale, (u.z - p.z) * scale, 2.4 * k, u.side ? coral : u.id === ally ? '#ffbb40' : cyan)
  }
  ctx.restore()
  ctx.fillStyle = '#f6faf8'
  ctx.beginPath()
  ctx.moveTo(0, -7 * k)
  ctx.lineTo(5 * k, 5 * k)
  ctx.lineTo(0, 3 * k)
  ctx.lineTo(-5 * k, 5 * k)
  ctx.fill()
  for (let j = 0; j < 24; j++) {
    ctx.fillStyle = j % 3 ? '#e1ece568' : '#e1ece5c9'
    ctx.fillRect(-0.65, -r, 1.3, (j % 3 ? 3 : 6) * k)
    ctx.rotate(Math.PI / 12)
  }
  ctx.restore()
}

function paint(dt) {
  const w = innerWidth,
    h = innerHeight,
    mid = w / 2,
    k = clamp(h / 720, 0.64, 1.6)
  ctx.clearRect(0, 0, w, h)
  if (insideSmoke) {
    ctx.fillStyle = 'rgba(153,163,162,' + insideSmoke * 0.91 + ')'
    ctx.fillRect(0, 0, w, h)
  }
  if (flash > 0) {
    ctx.fillStyle = 'rgba(255,215,156,' + flash + ')'
    ctx.fillRect(0, 0, w, h)
  }
  ctx.fillStyle = vignette
  ctx.fillRect(0, 0, w, h)
  if (hurt || p.hp < 36 || p.suppression > 0.1) {
    const g = ctx.createRadialGradient(mid, h * 0.5, h * 0.21, mid, h * 0.5, w * 0.54)
    g.addColorStop(0, 'transparent')
    g.addColorStop(
      1,
      hurt || p.hp < 36
        ? 'rgba(130,0,0,' + Math.max(hurt, 0.54) + ')'
        : 'rgba(8,10,14,' + p.suppression + ')',
    )
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
  }
  if (hurt > 0) {
    // Leave the reticle clear and keep the blood on the side that took the hit.
    const side = Math.sin(hitBearing - input.yaw) < 0 ? -1 : 1
    ctx.save()
    ctx.translate(mid + side * w * 0.55, h * (0.46 + 0.085 * Math.cos(p.id)))
    ctx.rotate(p.id * 0.83)
    ctx.globalAlpha = 0.76 * hurt
    const size = Math.min(h * 1.32, w * 0.67)
    ctx.drawImage(world.damageStain.image, -size * 0.5, -size * 0.5, size, size)
    ctx.restore()
  }
  const scoped = input.zoom && weapons[p.weapon].scope && p.hp && !p.load
  if (scoped) {
    const lens = h * 0.435
    ctx.save()
    ctx.translate(mid, h / 2)
    const shade = ctx.createRadialGradient(0, 0, lens * 0.68, 0, 0, lens * 1.03)
    shade.addColorStop(0, 'transparent')
    shade.addColorStop(0.86, '#0006')
    shade.addColorStop(1, '#040709f5')
    ctx.fillStyle = shade
    ctx.fillRect(-mid, -h / 2, w, h)
    ctx.fillStyle = '#11191bd9'
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2)
      ctx.fillRect(-0.65, 7, 1.3, lens - 7)
      ctx.fillRect(-2, lens * 0.5, 4, lens * 0.5)
      for (let j = 1; j <= 4; j++) ctx.fillRect(-3, lens * j * 0.1, 6, 1)
    }
    ctx.restore()
  }
  mud.draw(ctx, w, h, dt, s.tick)
  if (threat > 0) {
    ctx.save()
    ctx.translate(mid, h / 2)
    ctx.rotate(hitBearing - input.yaw)
    ctx.strokeStyle = 'rgba(255,65,41,' + threat + ')'
    ctx.lineWidth = k * 5
    ctx.beginPath()
    ctx.arc(0, 0, h * 0.157, -2.03, -1.11)
    ctx.stroke()
    ctx.restore()
  }
  // Let the player see the silhouette before identifying it. Both the
  // shoulder camera and the soldier need sight. No radar echoes through walls.
  const camera = world.cam.position
  for (const u of s.units) {
    if (!u.side) continue
    const l = distance(u, p)
    const chest =
      u.hp &&
      p.hp &&
      l < 30 &&
      insideSmoke < 0.6 &&
      world.project(u.x, height(u.x, u.z) + sight.eyeHeight(u.crouch) - 0.22, u.z)
    const inScope = !scoped || (chest && Math.hypot(chest.x - mid, chest.y - h / 2) < h * 0.405)
    if (chest && inScope && identified(p, u, s, l) && visible(camera, u, s, camera.y)) {
      confirmed[u.id] += dt
      if (confirmed[u.id] >= 0.1) audio.contact(s.tick)
    } else confirmed[u.id] = 0
  }
  radar(w, h, k)
  for (const u of s.units) {
    if (!u.hp || u.id === p.id) continue
    const l = distance(u, p)
    if (l > 44 || scoped || insideSmoke > 0.6) continue
    const loc = world.project(u.x, height(u.x, u.z) + (u.crouch ? 1.67 : 2.11), u.z)
    if (loc) {
      if (!u.side) dot(loc.x, loc.y, (u.id === ally ? 6 : 3) * k, u.id === ally ? '#ffbb40' : cyan)
      else if (confirmed[u.id] >= 0.32) {
        ctx.fillStyle = coral
        ctx.beginPath()
        ctx.moveTo(loc.x - 4 * k, loc.y - 3 * k)
        ctx.lineTo(loc.x + 4 * k, loc.y - 3 * k)
        ctx.lineTo(loc.x, loc.y + 2 * k)
        ctx.fill()
      }
    }
  }
  ctx.textAlign = 'center'
  ctx.font = '700 ' + Math.round(k * 17) + 'px Barlow Condensed'
  for (const f of s.flags) {
    const loc = world.project(f.x, height(f.x, f.z) + 5.75, f.z)
    if (!loc || scoped || loc.y < h * 0.115) continue
    const tint = [cyan, coral][f.owner] || '#fff3dc'
    ctx.save()
    ctx.translate(loc.x, loc.y)
    ctx.rotate(Math.PI * 0.25)
    ctx.strokeStyle = tint
    ctx.fillStyle = '#10181abb'
    ctx.lineWidth = k
    ctx.fillRect(-10 * k, -10 * k, 20 * k, 20 * k)
    ctx.strokeRect(-10 * k, -10 * k, 20 * k, 20 * k)
    ctx.restore()
    ctx.fillStyle = tint
    ctx.fillText(f.name, loc.x, loc.y + 5 * k)
    ctx.fillRect(loc.x - k * 13, loc.y + 16 * k, 26 * k * Math.abs(f.meter), 3 * k)
  }
  if (s.impact) {
    const loc = world.project(s.impact.x, height(s.impact.x, s.impact.z) + 1, s.impact.z)
    if (loc) {
      dot(loc.x, loc.y, k * 14, '#bb3000cc')
      ctx.fillStyle = 'white'
      ctx.fillText('!', loc.x, loc.y + 5 * k)
    }
  }
  ctx.save()
  ctx.translate(mid, h / 2)
  ctx.rotate(hit ? Math.PI / 4 : 0)
  const obstructed =
    (input.zoom || input.fire || p.crouch) &&
    trace(
      p.x,
      height(p.x, p.z) + sight.eyeHeight(p.crouch),
      p.z,
      Math.sin(input.yaw),
      Math.tan(input.pitch),
      -Math.cos(input.yaw),
      2.4,
      s.obstacles,
    ) < 2.4
  ctx.fillStyle = hit ? coral : obstructed ? '#ffb552' : '#fff'
  ctx.shadowColor = '#182027'
  ctx.shadowBlur = 3
  const gap = (input.zoom ? 5 : 10) + p.suppression * 10 + p.recoil * 9
  if (!scoped || hit)
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2)
      ctx.fillRect(-1, k * gap, 2, k * 9)
    }
  ctx.fillRect(-1, -1, 2.4, 2.4)
  ctx.restore()
  if (p.load) {
    ctx.strokeStyle = '#ffcb73'
    ctx.lineWidth = 2 * k
    ctx.beginPath()
    ctx.arc(mid, h / 2, 23 * k, -Math.PI / 2, Math.PI * (1.5 - p.load))
    ctx.stroke()
  }
  if ($('#frag').disabled === !!p.frag) $('#frag').disabled = !p.frag
  if ($('#smoke').disabled === !!p.smoke) $('#smoke').disabled = !p.smoke
  const remain = Math.max(0, s.limits.time - Math.floor(s.tick * step))
  text($('#timer'), Math.floor(remain / 60) + ':' + String(remain % 60).padStart(2, '0'))
  $('#identity i').style.width = (100 * p.hp) / p.maxHp + '%'
  text($('#identity span'), s.alive[0] + ' / ' + s.counts[0] + '  ALIVE')
  const board =
    '<b>' +
    Math.min(100, Math.floor(s.score[0])) +
    '</b>' +
    s.flags
      .map((f) => '<span style="color:' + ([cyan, coral][f.owner] || 'white') + '">' + f.name + '</span>')
      .join('') +
    '<b>' +
    Math.min(100, Math.floor(s.score[1])) +
    '</b>'
  if ($('#score').dataset.board !== board) {
    $('#score').innerHTML = board
    $('#score').dataset.board = board
  }
  const gun = weapons[p.weapon]
  const sprint = $('#sprint')
  sprint.hidden = !sprintFactor(gun)
  if (!sprint.hidden) {
    text(sprint.querySelector('span'), p.exhausted ? 'WINDED' : p.sprinting ? 'RUNNING' : 'SPRINT')
    sprint.classList.toggle('running', !!p.sprinting)
    sprint.classList.toggle('winded', !!p.exhausted)
    sprint.style.setProperty('--air', Math.round(p.stamina * 100) + '%')
  }
  text(
    $('#reload b'),
    p.jam > 0
      ? 'JAMMED'
      : p.overheat
        ? 'OVERHEATED'
        : p.load && gun.reload !== 'single'
          ? 'RELOADING'
          : p.ammo + ' / ' + gun.magazine,
  )
  const disabled = s.tick < swapAt || s.alive[0] < 2 || !p.hp
  if ($('#swap').disabled !== disabled) $('#swap').disabled = disabled
  text($('#swap span'), s.tick < swapAt ? Math.ceil((swapAt - s.tick) / 30) + 's' : 'SWAP')
  const capture = s.flags.find((f) => distance(f, p) < 7)
  const status = !p.hp
    ? 'KILLED IN ACTION  /  SWITCHING SOLDIER'
    : s.impact && distance(s.impact, p) < 9
      ? p.crouch
        ? 'INCOMING  /  STAY LOW'
        : 'INCOMING  /  CROUCH'
      : p.aid > 0 && s.tick - p.aid < 22
        ? '+  FIELD DRESSING'
        : insideSmoke > 0.4
          ? 'SMOKE SCREEN'
          : obstructed && (input.zoom || input.fire)
            ? 'MUZZLE BLOCKED'
            : s.grenades.some((g) => distance(g, p) < 6)
              ? 'GRENADE / TAKE COVER'
              : p.jam > 0
                ? 'STOPPAGE  /  CLEARING'
                : p.overheat
                  ? 'BARREL OVERHEATED  /  LET IT COOL'
                  : p.suppression > 0.7
                    ? 'SUPPRESSED'
                    : capture
                      ? (capture.owner === 0 ? 'DEFENDING ' : 'CAPTURING ') + capture.name
                      : s.tick < 125
                        ? touch
                          ? 'LEFT TO MOVE    ·    RIGHT TO LOOK    ·    HOLD TO FIRE'
                          : 'WASD MOVE   /   CLICK TO AIM & FIRE   /   P PAUSE'
                        : ''
  const hint = status.startsWith('LEFT') || status.startsWith('WASD')
  $('#status').classList.toggle('hint', hint)
  text($('#status'), hint && (input.fire || input.zoom || p.walking) ? '' : status)
  $('#reload').classList.toggle('low', (!p.load && p.ammo <= gun.magazine * 0.24) || p.jam > 0 || p.overheat)
  $('#identity').classList.toggle('low', p.hp < 36)
}

function frame(now) {
  if (!active || paused) return
  if (innerWidth < innerHeight && !net) {
    last = now
    raf = requestAnimationFrame(frame)
    return
  }
  const dt = clamp((now - last) / 1000, 0, 0.2)
  last = now
  hit = Math.max(0, hit - dt)
  hurt = Math.max(0, hurt - dt * 1.6)
  threat = Math.max(0, threat - dt * 1.24)
  flash = Math.max(0, flash - dt * 3)
  const recovery = aimReturn * (1 - Math.exp(-dt * 5.5))
  input.pitch = clamp(input.pitch - recovery, -0.73, 0.63)
  aimReturn -= recovery
  insideSmoke = 0
  for (const cloud of s.screens)
    insideSmoke = Math.max(insideSmoke, clamp((smokeRadius(s, cloud) - distance(cloud, p)) / 2, 0, 1))
  bank += dt
  while (bank >= step && s.winner === -1) {
    tick()
    bank -= step
  }
  audio.update(s, p, input.yaw)
  for (const u of s.units) {
    if (!u.hp || !u.walking) continue
    const contact = footfall(u)
    if (footsteps[u.id] === contact) continue
    footsteps[u.id] = contact
    if (distance(u, p) > 10) continue
    const surface = world.footstep(u, contact)
    audio.step(u, p, input.yaw, surface)
  }
  frames++
  if (now - sample > 2200) {
    const fps = (1000 * frames) / (now - sample)
    const scale = clamp(world.scale + (fps < 28 ? -0.12 : fps > 54 ? 0.05 : 0), 0.72, 1)
    if (scale !== world.scale) {
      world.scale = scale
      world.resize()
    }
    frames = 0
    sample = now
  }
  // Resizing clears WebGL, so always draw after adjusting resolution.
  world.render(s, p, input, dt)
  paint(dt)
  if (s.winner !== -1) end()
  else raf = requestAnimationFrame(frame)
}
// A phone room starts its socket read timeout as soon as the peer joins.
// Prepare geometry and submit the first frame before the handshake.
export function prepareWorld(warm = false) {
  if (world && !warm) return true
  try {
    world ??= new World($('#view'))
    if (warm) {
      const preview = create(undefined, 17),
        unit = preview.units[12]
      world.render(preview, unit, { yaw: 0, pitch: -0.152 }, 0.1)
    }
    return true
  } catch (err) {
    world = null
    audio.mix(false)
    console.error(err)
    modal.innerHTML =
      '<h2>3D UNAVAILABLE</h2><p>Use a current WebGL 2 browser with hardware acceleration enabled.</p><button class="primary">RETURN</button>'
    modal.querySelector('button').onclick = () => modal.close()
    if (!modal.open) modal.showModal()
    return false
  }
}
// A campaign passes a muster object as the plan and options with the
// soldier to lead and a debrief callback that replaces the skirmish report.
export function start(plan, updateSound, connection = null, size = 25, options = {}) {
  orders = plan
  drawSound = updateSound
  debrief = options.debrief ?? null
  if (!prepareWorld()) {
    if (connection) {
      connection.socket.onclose = null
      connection.socket.close()
    }
    return
  }
  $('#plan').hidden = true
  $('#live').hidden = $('#portrait').hidden = false
  s = create(orders, undefined, connection?.msg.state.size ?? size)
  active = true
  bank = hit = swapAt = frags = 0
  ally = -1
  if (connection) online(connection)
  else {
    const chosen = options.lead === undefined ? -1 : s.units.findIndex((u) => u.ref === options.lead)
    take(chosen >= 0 ? lead(s, chosen) : assign(s))
  }
  world.reset()
  resize()
  resume()
}

export function benchmarkWorld() {
  return prepareWorld() ? world : null
}
