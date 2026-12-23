import { sprintFactor } from './arsenal.js'
import { report } from './report.js'
import { Relief } from './relief.js'
import { Planner } from './planner.js'
import { loadArmy } from './army.js'
import { arrowOf, manNames, squadNames } from './orders.js'
import { later, t } from './words.js'
import { raidPost } from './bases.js'
import { waiting } from './staff.js'
import { icon } from './icons.js'
import { sections } from './campaign.js'
import { show, stageRenderer } from './stage.js'
import { button, dialog, el, seated, settings, sure } from './ui.js'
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
  leaderless,
  lowering,
  heir,
  mateWait,
  inReach,
  dispatch,
  runnerTime,
} from './battle.js'
import { footfall } from './stride.js'
import { height } from './ground.js'
import { audio } from './sound.js'
import { by, kind, pad, plays } from './pad.js'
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
  again = null,
  leaving = () => {},
  chart = null,
  reading = false,
  counted = 0,
  news = '',
  newsUntil = 0,
  active = false,
  paused = false,
  swapAt = 0,
  respawn = null,
  riding = 0,
  blade = false,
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
  caught = new Int32Array(200),
  mud = new Mud()
let left,
  right,
  trigger,
  stickX = 0,
  stickZ = 0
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
  stickRun = dash = false
  stickX = stickZ = 0
  input.frag = input.smoke = input.fire = input.reload = input.whistle = false
  $('#stick i').style.transform = ''
}
function take(id) {
  if (id < 0) return
  p = s.units[id]
  input.yaw = p.yaw
  input.pitch = -0.152
  input.zoom = false
  input.crouch = !!(p.watch?.low && distance(p, p.watch) < 0.55)
  hurt = aimReturn = threat = flash = 0
  respawn = null
  riding = 0
  audio.reset()
  mud.reset()
  confirmed.fill(0)
  caught.fill(0)
  for (const u of s.units) footsteps[u.id] = footfall(u)
  $('#self b').textContent = p.name ? p.name.split(' ').at(-1) : t(manNames[p.role])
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
  active = reading = false
  cancelAnimationFrame(raf)
  document.exitPointerLock?.()
  modal.close()
  clear()
  audio.mix(false)
  $('#live').hidden = true
  $('#table').hidden = true
  leaving()
}
export const onLeave = (action) => (leaving = action)
// The other one has gone back to the room, so this one goes as well.
// Unless it is over: then he may read the report to its end.
export const quit = () => active && s.winner === -1 && exit()
function pause() {
  if (!active || paused) return
  cancelAnimationFrame(raf)
  paused = true
  clear()
  audio.mix(false)
  document.exitPointerLock?.()
  const mix = button('', () => {
    audio.toggle()
    label()
  })
  const label = () => (mix.textContent = audio.enabled ? t('Sound is on') : t('Sound is off'))
  label()
  // Leaving a campaign mission is a retreat: the survivors come home, the
  // fallen stay where they fell and the mission counts as lost.
  const leave = debrief
    ? sure(t('Order the retreat'), t('Retreat: this battle counts as lost'), () => {
        modal.close()
        s.winner = 1
        s.retreat = true
        end()
      })
    : button(t('Leave the battle'), exit, { kind: 'plain' })
  dialog(
    el('h2', net ? t('The battle goes on') : t('Paused')),
    el(
      'p',
      kind() === 'pad'
        ? t('Left stick walks, press it to run. {rt} fires, {lt} aims, {x} reloads, {b} crouches, {y} changes the soldier. {rb} throws a grenade, {lb} smoke.', Object.fromEntries(['rt', 'lt', 'x', 'b', 'y', 'rb', 'lb'].map((n) => [n, pad.letter(n)]))) + (net ? '' : ' ' + t('{back} opens the map.', { back: pad.letter('back') }))
        : kind() === 'glass'
        ? t('Left thumb walks, push it all the way up to run. Right thumb looks. Hold the red button to fire and slide on it to follow a target.')
        : t('W A S D to walk, Shift to run, mouse to look and fire, right click to aim. C crouches, R reloads, F throws a grenade, G smoke, M opens the map.'),
    ),
    el('p', t(weapons[p.weapon].name) + '. ' + t(weapons[p.weapon].detail), 'soft'),
    mix,
    button(t('Back to the fight'), resume, { kind: 'primary' }),
    leave,
  )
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
  const online = !!net
  if (reading) closeMap()
  if (net) {
    modal.close()
    detach()
  }
  paused = true
  clear()
  document.exitPointerLock?.()
  audio.mix(false)
  if (debrief) {
    const show = debrief
    active = false
    $('#live').hidden = true
    show(s, frags)
    return
  }
  modal.className = ''
  modal.innerHTML = report(s, frags)
  const redo = again && !online && button(t('Same plan, once more'), () => (modal.close(), again()))
  const choice = el('div', '', 'row')
  choice.append(...(redo ? [redo] : []), button(t('Back to the map'), exit, { kind: 'primary' }))
  modal.append(choice)
  if (!modal.open) modal.showModal()
}
// Added, not set: the room for two uses the same dialog and clears what it set.
modal.addEventListener('cancel', (e) => {
  if (!active) return
  e.preventDefault()
  if (s.winner === -1) resume()
  else exit()
})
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
press('#chart', () => openMap())
press('#aim', () => toggle('zoom', '#aim'))
press('#duck', () => toggle('crouch', '#duck'))
press('#smoke', () => {
  if (p.smoke) input.smoke = true
})
press('#blow', () => {
  input.whistle = true
})
press('#frag', () => {
  if (p.frag) input.frag = true
})
press('#reload', () => {
  input.reload = true
})
function look(dx, dy) {
  const k = settings.look * (input.zoom ? 0.56 : 1) * (by.touch ? 3.1 / innerHeight : 0.0034)
  input.yaw += dx * k
  input.pitch = clamp(input.pitch - dy * k, -0.73, 0.63)
}
let stickRun = false,
  dash = false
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
  if (reading && !e.repeat && ['KeyM', 'Escape'].includes(e.code)) return closeMap()
  if (!active || paused || reading || e.repeat) return
  keys.add(e.code)
  if (e.code === 'Escape' || e.code === 'KeyP') pause()
  if (e.code === 'KeyQ') swap()
  if (e.code === 'KeyM') openMap()
  if (e.code === 'KeyC') $('#duck').click()
  if (e.code === 'KeyG') $('#smoke').click()
  if (e.code === 'KeyF') $('#frag').click()
  if (e.code === 'KeyR') input.reload = true
  if (e.code === 'KeyT') input.whistle = true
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
if (!seated) window.addEventListener('blur', pause)

// The controller. In the pause menu and on the map it moves the menus instead.
plays({
  name: 'battle',
  facts: () => ({ blow: !$('#blow').hidden }),
  live: () => active && !paused && !reading && s.winner === -1,
  // The map is put away with the button that took it out.
  away: () => reading && (closeMap(), true),
  turn(yaw, pitch) {
    const k = input.zoom ? 0.42 : 1
    input.yaw += yaw * k
    input.pitch = clamp(input.pitch + pitch * k, -0.73, 0.63)
  },
  press(n, down) {
    if (n === 'rt') input.fire = down
    if (n === 'lt' && input.zoom !== down) toggle('zoom', '#aim')
    if (!down) return
    if (n === 'ls' || n === 'a') dash = !dash
    const way = { x: '#reload', b: '#duck', y: '#swap', lb: '#smoke', rb: '#frag', up: '#blow', back: '#chart', start: '#pause' }[n]
    if (way && !(way === '#blow' && $('#blow').hidden)) $(way).click()
  },
})

function tick() {
  if (pad.ly < 0.55) dash = false
  input.sprint = stickRun || dash || pad.run || keys.has('ShiftLeft') || keys.has('ShiftRight')
  input.x = stickX + Number(keys.has('KeyD')) - Number(keys.has('KeyA')) + pad.lx
  input.z = stickZ + Number(keys.has('KeyW')) - Number(keys.has('KeyS')) + pad.ly
  if (keys.has('ArrowRight')) look(17, 0)
  if (keys.has('ArrowLeft')) look(-17, 0)
  if (keys.has('ArrowUp')) look(0, -12)
  if (keys.has('ArrowDown')) look(0, 12)
  if (net) {
    if (!net.sent || performance.now() - net.sent > 28 || input.reload || input.smoke || input.frag || input.whistle)
      transmit()
    input.smoke = input.frag = input.reload = input.whistle = false
    return
  }
  advance(s, riding ? {} : { [p.id]: input })
  input.smoke = input.frag = input.reload = input.whistle = false
  events(s.events)
  if (!p.hp) {
    // A mate takes over in a moment. With the whole squad gone you ride along
    // with another one until a runner has found it.
    respawn ??= { at: s.tick + mateWait, next: riding || heir(s, p.id) }
    if (s.tick < respawn.at) return
    const next = heir(s, p.id)
    if (!next) return
    const until = riding || (next.own ? 0 : s.tick + next.wait - mateWait)
    take(until > s.tick ? next.id : lead(s, next.id))
    if (until > s.tick) riding = until
  } else if (riding && s.tick >= riding) take(lead(s, p.id))
}
// Watching over a man's shoulder until he is yours.
function follow(dt) {
  if (!riding || !p.hp) return
  const turn = Math.atan2(Math.sin(p.yaw - input.yaw), Math.cos(p.yaw - input.yaw))
  input.yaw += turn * Math.min(1, dt * 5)
  input.pitch += (-0.1 - input.pitch) * Math.min(1, dt * 3)
  input.zoom = false
  input.crouch = !!p.crouch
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
    if (e.kind === 'alarm') {
      audio.alarm(e, p, input.yaw)
      tell(e.side ? t('Their bell is ringing. Their reserve is coming.') : t('They are at our flag.'))
      continue
    }
    if (e.kind === 'whistle') {
      audio.whistle(1)
      tell(t('There they go.'))
      continue
    }
    if (e.kind === 'stab') {
      audio.blade(distance(e, p))
      if (e.id === p.id) world.shake = Math.max(world.shake, 0.22)
      continue
    }
    if (e.kind === 'officer') {
      tell(e.side ? t('Their officer is down. They have stopped.') : t('Your officer is down. The men go to ground.'))
      continue
    }
    if (e.kind === 'command') {
      if (!e.side) {
        audio.whistle(0.5)
        tell(t('{name} takes the whistle.', { name: s.units[e.id].name || t('A corporal') }))
      }
      continue
    }
    if (e.kind === 'orders') {
      tell(t('The {squad} have their orders.', { squad: squadName(e.squad).toLowerCase() }))
      continue
    }
    world.event(e, p, s.obstacles)
    // On one screen the loudspeaker is shared: what is nearer to the other one
    // sounds in his half.
    const o = net?.one && ally >= 0 && ally !== p.id && s.units[ally]
    if (!o || e.x === undefined || distance(e, o) > distance(e, p) || (net.lead && distance(e, o) === distance(e, p))) audio.event(e, p, input.yaw, s.obstacles, world.field.surface)
    if (e.kind === 'hit') {
      if (e.by === p.id) {
        hit = e.dead ? 0.36 : 0.17
        if (e.dead) frags++
      }
      if (e.id === p.id) {
        hurt = 1
        pad.shake(e.dead ? 1 : 0.7, 0.6, e.dead ? 500 : 180)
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
      const near = 1 - distance(e, p) / (e.frag ? 14 : 30)
      if (near > 0) pad.shake(near, near * 0.6, 120 + 260 * near)
    }
    if (e.kind === 'shot' && e.id === p.id) {
      const kick =
        [0.014, 0.007, 0.012, 0.026, 0.011][weapons[p.weapon].model] *
        (weapons[p.weapon].pellets ? 1.9 : 1) *
        (input.crouch ? 0.65 : 1)
      pad.kick(0.25 + kick * 18, 70)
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
    if (packet.id !== p.id || (riding && !packet.riding)) take(packet.id)
    riding = packet.riding
    if (!paused) events(packet.events)
    else {
      // The room keeps fighting while this phone is in the pause menu.
      for (const event of packet.events) {
        if (event.kind === 'hit') world.rememberHit(event)
        if (event.kind === 'shell') world.marks.breach(event.breached)
      }
    }
    if (s.winner !== -1) end()
  }
  // Acknowledge the first snapshot before a slow first frame can stall LAN startup.
  transmit()
  socket.onclose = () => {
    exit()
    dialog(el('h2', t('Your friend has gone')), el('p', t('They left, or the connection dropped.')), button(t('Back'), () => modal.close(), { kind: 'primary' }))
  }
}

const ours = '#5ea2ee',
  theirs = '#e2503b',
  cyan = '#8fc0f2',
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
// Where this man was told to go, in a few words.
function errand() {
  const leader = p.followId !== undefined && s.units[p.followId]?.hp > 0 ? s.units[p.followId] : null
  const team = s.teams?.find((q) => !q.side && q.k === p.squad)
  const attacks = team?.job === 'attack' && team.phase !== 'broken'
  const flag = team ? (s.flags.find((f) => (attacks ? f.side : !f.side)) ?? s.flags[0]) : (s.flags.find((f) => f.name === p.order) ?? s.flags[0])
  const holding = team ? !attacks || team.phase === 'await' : p.tactic === 'Hold'
  // Places on the way are passed when you are near them, not exactly on them.
  const turn = leader ? null : (attacks && team.phase !== 'await' ? team.points?.find((v) => (v.z - p.z) * Math.sign(flag.z - v.z || 1) < -4 && distance(v, flag) < distance(p, flag)) : p.waypoints[0])
  const next = leader ?? turn ?? (holding ? { x: p.gx, z: p.gz } : flag)
  let text = siteOf(flag, true)
  if (leader) text = leader.name ? t('Stay with {name}', { name: leader.name }) : t('Stay with your leader')
  else if (p.action === 'retreat') text = t('Fall back')
  else if (team?.phase === 'await') text = distance(p, next) > 2.5 ? t('Wait here for the whistle') : t('Wait for the whistle')
  else if (team && turn && attacks) text = t('The way in')
  else if (holding) text = distance(p, next) > 2.5 ? t('Your post') : t('Hold here')
  return { next, text, meters: distance(p, next), holding }
}
// A flag by name, or what to do about it.
const sites = {
  A: [later('Quarry'), later('Take the Quarry'), later('Taking the Quarry')],
  B: [later('Relay'), later('Take the Relay'), later('Taking the Relay')],
  C: [later('Mill'), later('Take the Mill'), later('Taking the Mill')],
}
const siteOf = (f, take = false) =>
  f.name === 'H' ? (take ? t('Back to our flag') : t('Our flag')) : f.name === 'D' ? (take ? t('Take their flag') : t('Their flag')) : t(sites[f.name][take ? 1 : 0])
// A strip of the horizon along the top. It shows where the flags are and
// where you were sent. It never shows the enemy.
function compass(w, h, k) {
  const half = Math.min(w * 0.2, 210),
    top = 52,
    span = 1.05
  const place = (yaw) => {
    const a = Math.atan2(Math.sin(yaw - input.yaw), Math.cos(yaw - input.yaw))
    return Math.abs(a) < span ? (a / span) * half : null
  }
  ctx.save()
  ctx.translate(w / 2, top)
  ctx.textAlign = 'center'
  ctx.font = '700 11px "Libre Franklin"'
  for (let i = 0; i < 24; i++) {
    const x = place((i * Math.PI) / 12)
    if (x === null) continue
    ctx.globalAlpha = 0.75 * (1 - Math.abs(x) / half) + 0.1
    ctx.fillStyle = '#f1f4f2'
    if (i % 6) ctx.fillRect(x - 0.6, -4, 1.2, i % 3 ? 3 : 6)
    else ctx.fillText(t('NESW')[i / 6], x, 2)
  }
  for (const f of s.flags) {
    const x = place(Math.atan2(f.x - p.x, p.z - f.z))
    if (x === null) continue
    ctx.globalAlpha = 1
    ctx.fillStyle = [ours, theirs][s.teams ? f.side : f.owner] ?? '#f1f4f2'
    ctx.fillRect(x - 0.7, -14, 1.4, 11)
    ctx.fillRect(x, -14, 8, 5.5)
  }
  const e = errand()
  if (e.meters > 2.5) {
    const x = place(Math.atan2(e.next.x - p.x, p.z - e.next.z))
    const at = x ?? (Math.sin(Math.atan2(e.next.x - p.x, p.z - e.next.z) - input.yaw) < 0 ? -half : half)
    ctx.globalAlpha = 1
    ctx.fillStyle = '#e6b655'
    ctx.beginPath()
    ctx.moveTo(at, 5)
    ctx.lineTo(at + 5, 12)
    ctx.lineTo(at - 5, 12)
    ctx.fill()
  }
  ctx.restore()
  text($('#guide'), s.tick < (s.zero ?? 0) ? '' : e.meters > 2.5 ? e.text + ', ' + Math.round(e.meters) + ' m' : e.holding ? e.text : '')
  void h
  void k
}
function tell(words) {
  news = words
  newsUntil = s.tick + 110
}
const squadName = (k) => t((s.mission ? sections[k] : squadNames[k]) ?? 'men')

// The staff map in the middle of a fight. Alone, time slows to a crawl while
// you read it. Orders leave by runner and take as long as he does.
const slow = 0.12
async function openMap() {
  if (!active || paused || reading || net || !p.hp || riding || s.tick < (s.zero ?? 0)) return
  reading = true
  clear()
  input.zoom = false
  $('#aim').classList.remove('on')
  document.exitPointerLock?.()
  chart ??= new Planner(new Relief(stageRenderer(), await loadArmy()), $('#table'))
  const live = plansOf(s)
  chart.open({
    live: true,
    mode: s.mode,
    place: s.place,
    squads: () =>
      live
        .map((order, k) => {
          const men = s.units.filter((u) => !u.side && u.squad === k && u.hp)
          if (!men.length) return null
          const x = men.reduce((t, u) => t + u.x, 0) / men.length,
            z = men.reduce((t, u) => t + u.z, 0) / men.length
          return {
            k, order, x, z, name: (s.mission ? sections[k] : squadNames[k]) ?? 'men', late: s.runners?.some((r) => r.squad === k),
            men: men.map((u) => ({ key: u.id, id: u.id, name: u.name, role: u.role, weapon: u.weapon, x: u.x, z: u.z, yaw: u.yaw, helmet: true })),
          }
        })
        .filter(Boolean),
    commander: () => s.officers?.[0],
    owner: (name) => s.flags.find((f) => f.name === name)?.owner,
    // Only what somebody has actually seen in the last few seconds.
    seen: () => {
      const known = s.units.filter((u) => u.side && u.hp && s.intel[0].some((c) => s.tick - c.tick < 200 && Math.hypot(c.x - u.x, c.z - u.z) < 5))
      return known.length ? [{ x: 0, z: 0, men: known }] : []
    },
    changed() {},
    send(k) {
      const delay = dispatch(s, k, structuredClone(live[k]))
      tell(delay < 0 ? t('Nobody left to carry the order.') : delay ? t('A runner is on his way.') : t('They heard you.'))
    },
    pick(id) {
      const u = s.units[id]
      if (!u?.hp || id === p.id) return closeMap()
      take(lead(s, id))
      closeMap()
    },
    sheet(sheet, board) {
      const lost = leaderless(s, 0)
      sheet.append(el('h2', t('The map')), el('p', lost ? t('Nobody is in charge. Orders have to wait.') : t('Drag an arrow to send a squad somewhere else. Tap a man to fight as him.')))
      for (const q of board.squads) {
        const r = s.runners?.find((v) => v.squad === q.k),
          a = arrowOf(q.order)
        const f = el('div', '', 'fact')
        const bound = a?.flag === raidPost.name ? t('to their flag') : a?.flag ? t({ A: later('to the Quarry'), B: later('to the Relay'), C: later('to the Mill') }[a.flag]) : a ? t('moving up') : t('holding')
        const word = r ? t('runner, {n} s', { n: Math.max(1, Math.ceil((r.at - s.tick) / 30)) }) : s.teams?.find((v) => !v.side && v.k === q.k)?.phase === 'await' ? t('waiting for you') : bound
        f.append(el('span', t('{n} {squad}', { n: q.men.length, squad: t(q.name).toLowerCase() })), el('b', word))
        sheet.append(f)
      }
      sheet.append(el('span', '', 'fill'), button(t('Back to the fight'), closeMap, { kind: 'primary' }))
    },
  })
  $('#live').classList.add('reading')
  chart.eyeOn = 0
  chart.told = ''
  // Paper is sharp even when the battle runs at reduced resolution.
  world.renderer.setPixelRatio(Math.min(2, devicePixelRatio))
  world.renderer.setSize(innerWidth, innerHeight, false)
}
function closeMap() {
  if (!reading) return
  reading = false
  chart.leave()
  $('#live').classList.remove('reading')
  world.resize()
  world.renderer.shadowMap.needsUpdate = true
  last = performance.now()
  clear()
}
// What each squad is doing now, as arrows.
function plansOf(s) {
  const list = []
  for (const u of s.units) {
    if (u.side || !u.hp || list[u.squad]) continue
    const via = u.waypoints.slice(0, 2).map((v) => ({ x: v.x, z: v.z }))
    const team = s.teams?.find((q) => !q.side && q.k === u.squad)
    if (team?.job === 'attack' && team.phase !== 'broken') {
      const next = team.phase === 'await' ? team.points[0] : via[0]
      list[u.squad] = { tactic: 'Advance', flag: s.flags.find((f) => f.side).name, how: team.how, via: next && Math.hypot(next.x - u.x, next.z - u.z) > 6 ? [{ x: next.x, z: next.z }] : undefined }
      continue
    }
    list[u.squad] =
      u.tactic === 'Hold'
        ? { tactic: 'Hold', via: Math.hypot(u.gx - u.x, u.gz - u.z) > 4 ? [...via.slice(0, 1), { x: u.gx, z: u.gz }] : undefined }
        : { tactic: 'Advance', flag: u.order, via: via.length ? via.slice(0, 1) : undefined }
  }
  return list
}
void runnerTime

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
  compass(w, h, k)
  for (const u of s.units) {
    if (!u.hp || u.id === p.id) continue
    const l = distance(u, p)
    if (l > 44 || scoped || insideSmoke > 0.6) continue
    const loc = world.project(u.x, height(u.x, u.z) + (u.crouch ? 1.67 : 2.11), u.z)
    if (loc) {
      if (!u.side) dot(loc.x, loc.y, (u.id === ally ? 6 : 3) * k, u.id === ally ? '#ffbb40' : cyan)
      else if (settings.mark && confirmed[u.id] >= 0.32) {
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
  ctx.font = '700 ' + Math.round(clamp(k * 17, 11, 20)) + 'px "Libre Franklin"'
  ctx.shadowColor = '#000a'
  ctx.shadowBlur = 4
  for (const f of s.flags) {
    const loc = world.project(f.x, height(f.x, f.z) + 5.75, f.z)
    if (!loc || scoped || loc.y < h * 0.19 || s.tick < (s.zero ?? 0)) continue
    ctx.fillStyle = [ours, theirs][s.teams ? f.side : f.owner] ?? '#f1f4f2'
    ctx.fillText(siteOf(f), loc.x, loc.y)
    if (!s.teams && f.meter) ctx.fillRect(loc.x - k * 16, loc.y + 5 * k, 32 * k * Math.abs(f.meter), 2.5 * k)
  }
  ctx.shadowBlur = 0
  if (s.impact) {
    const loc = world.project(s.impact.x, height(s.impact.x, s.impact.z) + 1, s.impact.z)
    if (loc) {
      ctx.strokeStyle = '#ff7a3c'
      ctx.lineWidth = 2 * k
      ctx.beginPath()
      ctx.arc(loc.x, loc.y, k * (12 + 26 * clamp(fuze(s.tick), 0, 1)), 0, Math.PI * 2)
      ctx.stroke()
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
  if (settings.glance && p.hp && !riding) eyes(mid, h, k)
  if (p.load) {
    ctx.strokeStyle = '#ffcb73'
    ctx.lineWidth = 2 * k
    ctx.beginPath()
    ctx.arc(mid, h / 2, 23 * k, -Math.PI / 2, Math.PI * (1.5 - p.load))
    ctx.stroke()
  }
  if ($('#frag').disabled === !!p.frag) $('#frag').disabled = !p.frag
  if ($('#smoke').disabled === !!p.smoke) $('#smoke').disabled = !p.smoke
  const remain = Math.max(0, s.limits.time + (s.zero ?? 0) / 30 - Math.floor(s.tick * step))
  $('#self s').style.width = (100 * p.hp) / p.maxHp + '%'
  const clock = '<time>' + Math.floor(remain / 60) + ':' + String(remain % 60).padStart(2, '0') + '</time>'
  const board = s.teams
    ? s.flags.map((f) => pole(f, f.side ? '' : '<b>' + s.alive[0] + '</b>')).join(clock) + (s.flags.length > 1 ? '' : clock)
    : '<b>' + Math.min(100, Math.floor(s.score[0])) + '</b><span>' +
      s.flags.map((f) => '<i class="' + (['ours', 'lost'][f.owner] ?? '') + '"></i>').join('') +
      '</span><b>' + Math.min(100, Math.floor(s.score[1])) + '</b>' + clock
  if ($('#score').dataset.board !== board) {
    $('#score').innerHTML = board
    $('#score').dataset.board = board
  }
  const gun = weapons[p.weapon]
  $('#stick').classList.toggle('run', !!p.sprinting)
  $('#stick').classList.toggle('winded', !!p.exhausted)
  text(
    $('#reload b'),
    p.jam > 0
      ? t('Jammed')
      : p.overheat
        ? t('Too hot')
        : p.load && gun.reload !== 'single'
          ? t('Loading')
          : p.ammo + ' / ' + gun.magazine,
  )
  // Two players cannot stop the clock to read a map, so they swap directly.
  if ($('#swap').hidden === !!net) $('#swap').hidden = !net
  if ($('#chart').hidden !== !!net) $('#chart').hidden = !!net
  const whistles = p.hp && !riding && s.tick >= (s.zero ?? 0) && waiting(s, 0) > 0
  if ($('#blow').hidden === !!whistles) $('#blow').hidden = !whistles
  const near = p.hp && !riding && !!s.teams && !!inReach(s, p)
  if (near !== blade) {
    blade = near
    $('#fire').innerHTML = icon(near ? 'blade' : 'bullet')
  }
  const disabled = s.tick < swapAt || s.alive[0] < 2 || !p.hp
  if ($('#swap').disabled !== disabled) $('#swap').disabled = disabled
  const capture = s.flags.find((f) => distance(f, p) < (f.reach ?? 7) && (!s.teams || f.side))
  const lost = s.teams && s.flags.find((f) => !f.side && f.inside)
  const wait = (s.zero ?? 0) - s.tick
  const status =
    wait > 0
      ? t('Zero in {n}', { n: Math.ceil(wait / 30) })
      : !p.hp
        ? riding || respawn?.next?.own === false ? t('Your squad is gone') : t('You are hit')
        : riding
          ? t('{name} takes over in {n} s', { name: p.name ? p.name.split(' ').at(-1) : t('Another man'), n: Math.ceil((riding - s.tick) / 30) })
        : s.impact && distance(s.impact, p) < 9
          ? p.crouch
            ? t('Incoming. Stay down.')
            : t('Incoming. Get down.')
          : s.grenades.some((g) => distance(g, p) < 6)
            ? t('Grenade')
            : p.jam > 0
              ? t('Clearing a jam')
              : obstructed && (input.zoom || input.fire)
                ? t('The muzzle is blocked')
                : s.tick < newsUntil
                  ? news
                  : capture && capture.owner !== 0
                    ? s.teams
                      ? capture.contested ? t('Not while they are in here') : t('The flag is coming down, {n} s', { n: Math.ceil((lowering(s) - capture.held[0]) / 30) })
                      : t(sites[capture.name][2])
                    : lost
                      ? lost.contested ? t('They are at our flag') : t('Our flag is coming down, {n} s', { n: Math.ceil((lowering(s) - lost.held[1]) / 30) })
                      : ''
  $('#status').classList.toggle('count', wait > 0)
  text($('#status'), status)
  $('#reload').classList.toggle('low', (!p.load && p.ammo <= gun.magazine * 0.24) || p.jam > 0 || p.overheat)
  $('#self').classList.toggle('low', p.hp < 36)
}

// A flag on its pole, as far down as it is.
const pole = (f, note) => {
  const down = Math.min(1, f.held[1 - f.side] / lowering(s))
  return '<span class="pole ' + (f.side ? 'red' : 'blue') + (f.inside ? ' rung' : '') + '"><i style="top:' + Math.round(down * 58) + '%"></i></span>' + note
}
// Somebody over there has stopped to look. The arc points at him and closes
// as he makes up his mind; past the end of it he knows.
function eyes(mid, h, k) {
  ctx.save()
  ctx.translate(mid, h / 2)
  ctx.lineCap = 'round'
  for (const u of s.units) {
    if (!u.side || !u.hp || u.heed !== p.id || u.notice < 0.12) continue
    const known = u.target === p.id || u.notice >= 1
    if (!known) caught[u.id] = 0
    else caught[u.id] ||= s.tick
    if (known && s.tick - caught[u.id] > 40) continue
    const a = Math.atan2(u.x - p.x, p.z - u.z) - input.yaw - Math.PI / 2,
      wide = 0.05 + 0.24 * Math.min(1, u.notice)
    ctx.strokeStyle = known ? 'rgba(255,86,58,.85)' : 'rgba(241,244,242,' + (0.3 + 0.6 * u.notice) + ')'
    ctx.lineWidth = (known ? 3.4 : 2.6) * k
    ctx.beginPath()
    ctx.arc(0, 0, 62 * k, a - wide, a + wide)
    ctx.stroke()
  }
  ctx.restore()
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
  bank += reading ? dt * slow : dt
  while (bank >= step && s.winner === -1) {
    tick()
    bank -= step
  }
  // The last seconds before the whistle are counted on a wristwatch.
  const left = Math.ceil(((s.zero ?? 0) - s.tick) / 30)
  if (left !== counted) {
    if (left > 0) audio.watch()
    else if (counted > 0) {
      if (!s.teams) audio.whistle(1)
      tell(!s.teams ? t('Over the top.') : s.mode === 'hold' ? t('Here they come.') : waiting(s, 0) ? t('They wait for your whistle.') : t('Quietly now.'))
    }
    counted = left
  }
  follow(dt)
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
    const scale = clamp(world.scale + (fps < 28 ? -0.12 : fps > 54 ? 0.05 : 0), 0.6, 1)
    if (scale !== world.scale) {
      world.scale = scale
      world.resize()
    }
    frames = 0
    sample = now
  }
  // Resizing clears WebGL, so always draw after adjusting resolution.
  if (reading && chart) {
    chart.eyeOn = (chart.eyeOn ?? 0) + dt
    if (chart.eyeOn > 0.12) {
      chart.eyeOn = 0
      if (!chart.drag) {
        chart.refresh()
        // Rewrite the words only when they changed: a button that is replaced
        // under a finger never hears the tap.
        const now = [s.alive[0], leaderless(s, 0), ...(s.runners ?? []).map((r) => r.squad + ':' + Math.ceil((r.at - s.tick) / 30)), ...chart.squads.map((q) => q.men.length + JSON.stringify(arrowOf(q.order)))].join()
        if (!chart.start && now !== chart.told) {
          chart.told = now
          chart.write()
        }
      }
    }
    ctx.clearRect(0, 0, innerWidth, innerHeight)
    if (chart.step(dt) || chart.dirty) {
      chart.dirty = false
      chart.draw(world.renderer)
    }
    if (!p.hp || riding) closeMap()
  } else {
    world.render(s, p, input, dt)
    paint(dt)
  }
  if (s.winner !== -1) end()
  else raf = requestAnimationFrame(frame)
}
// A phone room starts its socket read timeout as soon as the peer joins.
// Prepare geometry and submit the first frame before the handshake.
export async function prepareWorld(warm = false) {
  try {
    world ??= new World(stageRenderer())
    // Two callers may arrive while the men are still loading. Both wait.
    await world.ready
    if (warm && !active) {
      const preview = create(undefined, 17),
        unit = preview.units[12]
      world.reset()
      world.render(preview, unit, { yaw: 0, pitch: -0.152 }, 0.1)
      world.reset()
    }
    return world
  } catch (err) {
    world = null
    audio.mix(false)
    console.error(err)
    dialog(el('h2', t('This phone cannot draw the field')), el('p', t('Ashline needs WebGL 2. Update Android System WebView or your browser and try again.')), button(t('Back'), () => modal.close(), { kind: 'primary' }))
    return null
  }
}
// The plan is a list of squad orders or a campaign muster. Options: size,
// seed, commander and lead (unit index or campaign ref), debrief(s) in place
// of the report, connection for two players, again to offer a rematch.
export async function start(plan, options = {}) {
  const { connection = null, size = 25, seed } = options
  debrief = options.debrief ?? null
  // Listen before anything slow, or the first packet of a room is lost.
  const early = []
  if (connection) connection.socket.onmessage = (e) => early.push(e)
  if (!(await prepareWorld())) {
    if (connection) {
      connection.socket.onclose = null
      connection.socket.close()
    }
    return
  }
  show(null)
  for (const id of ['title', 'hub', 'table']) $('#' + id).hidden = true
  $('#live').hidden = false
  $('#live').classList.remove('reading')
  reading = false
  again = options.again ? () => start(plan, options) : null
  s = create(plan, connection ? undefined : seed, connection?.msg.state.size ?? size, connection ? { mode: connection.msg.state.mode } : { zero: 7, commander: options.commander, mode: options.mode, place: options.place, odds: options.odds })
  counted = 0
  newsUntil = 0
  active = true
  bank = hit = swapAt = frags = 0
  ally = -1
  world.reset()
  if (connection) {
    online(connection)
    for (const e of early) connection.socket.onmessage(e)
  } else {
    const chosen = options.lead === undefined ? -1 : s.units.findIndex((u) => !u.side && (u.ref ?? u.id) === options.lead)
    take(chosen >= 0 ? lead(s, chosen) : assign(s))
  }
  resize()
  resume()
}

// For the scripts that look at the screen during development.
if (import.meta.env?.DEV) window.ashline = { peek: () => ({ s, p, input, world }), advance }
export function benchmarkWorld() {
  return world
}
