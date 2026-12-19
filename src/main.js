import './style.css'
import { roles, objectives, plan, opposing, route, clamp, distance } from './battle.js'
import { icon, symbols } from './icons.js'
import { start } from './play.js'
import { audio } from './sound.js'

const $ = (q) => document.querySelector(q)
const map = $('#map'),
  markers = $('#markers'),
  modal = $('#modal')
let orders = plan(),
  selected = -1,
  drag = null
document.querySelectorAll('[data-icon]').forEach((i) => (i.innerHTML = icon(i.dataset.icon)))
const soundButton = () => ($('#sound').innerHTML = icon(audio.enabled ? 'sound' : 'mute'))
soundButton()
$('#sound').onclick = () => {
  audio.toggle()
  soundButton()
}
$('#help').onclick = () => {
  modal.innerHTML =
    '<label>FIELD MANUAL / 01</label><h2>TAKE BLACK RIDGE</h2><p><strong>Deploy.</strong> Drag a squad in the blue zone, or select a role and tap the map. Each squad heads for its nearest flag. Marksmen and support hang back. Medics heal within 5 m.</p><p><strong>Control.</strong> Stand within 7 m of a flag with more soldiers than the enemy. Each captured flag earns 1 point per second. Reach 100, eliminate the enemy, or lead after 3 minutes.</p><p><strong>Fight.</strong> Move on the left, drag right to look and hold fire to shoot. Crouch behind sandbags. Swap to a random ally or take over automatically on death.</p><button class="primary">RETURN TO MAP</button>'
  modal.querySelector('button').onclick = () => modal.close()
  modal.showModal()
}
function place(el, p) {
  el.style.left = 50 + p.x / 1.2 + '%'
  el.style.top = 50 + p.z / 0.8 + '%'
}
for (const p of [...opposing(), ...objectives]) {
  const el = document.createElement('div')
  el.className = p.name ? 'point' : 'foe'
  el.innerHTML = p.name ? '<b>' + p.name + '</b>' : icon('enemy')
  markers.append(el)
  place(el, p)
}
const units = [],
  cards = []
roles.forEach((role, i) => {
  const card = document.createElement('button')
  card.className = 'role'
  card.innerHTML =
    icon(symbols[i]) +
    '<div><strong>' +
    role.name +
    '</strong><small>' +
    role.task +
    '</small></div><span>' +
    icon('person') +
    '5</span>'
  $('#roles').append(card)
  const unit = document.createElement('button')
  unit.className = 'unit'
  unit.setAttribute('aria-label', 'Position ' + role.name)
  unit.innerHTML = '<b></b>' + icon(symbols[i]) + '<span>' + '<i></i>'.repeat(5) + '</span>'
  markers.append(unit)
  card.onclick = () => select(selected === i ? -1 : i)
  unit.onpointerdown = (e) => {
    e.stopPropagation()
    if (drag) return
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false }
    unit.setPointerCapture(e.pointerId)
    select(i)
  }
  unit.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 4) drag.moved = true
    if (drag.moved) relocate(e)
  }
  unit.onlostpointercapture = () => {
    if (drag?.moved) select(-1)
    drag = null
  }
  cards.push(card)
  units.push(unit)
})
function select(i) {
  selected = i
  draw()
}
function draw() {
  $('#paths').innerHTML = ''
  units.forEach((unit, i) => {
    const p = orders[i],
      f = route(p)
    place(unit, p)
    for (const el of [unit, cards[i]]) el.classList.toggle('active', selected === i)
    if (i === selected) {
      const x = 50 + p.x / 1.2,
        y = 50 + p.z / 0.8
      $('#paths').innerHTML =
        '<line x1="' +
        x +
        '%" y1="' +
        y +
        '%" x2="' +
        (50 + f.x / 1.2) +
        '%" y2="50%" stroke="#ffb448" stroke-width="2" stroke-dasharray="6 6"/>'
    }
  })
  $('#tip').innerHTML =
    icon('hand') +
    (selected < 0
      ? 'Drag squads to position them'
      : roles[selected].name + '  →  ' + route(orders[selected]).name + '  ·  Tap blue zone to place')
}
function relocate(e) {
  const r = map.getBoundingClientRect()
  const p = {
    x: clamp(((e.clientX - r.left) / r.width - 0.5) * 120, -51, 51),
    z: clamp(((e.clientY - r.top) / r.height - 0.5) * 80, 16, 27),
  }
  // Snap occupied drops to the nearest free space, including on narrow screens.
  const free = (v) => orders.every((q, i) => selected === i || distance(q, v) >= 8)
  let target = p
  if (!free(p)) {
    let best = Infinity
    for (let x = -51; x <= 51; x++)
      for (let z = 16; z <= 27; z++) {
        const v = { x, z },
          d = distance(p, v)
        if (d < best && free(v)) {
          best = d
          target = v
        }
      }
  }
  orders[selected] = target
  draw()
}
map.onpointerdown = (e) => {
  if (e.target.closest('button') || selected < 0 || drag) return
  const r = map.getBoundingClientRect()
  if (e.clientY > r.top + r.height * 0.66) relocate(e)
  select(-1)
}
$('#reset').onclick = () => {
  orders = plan()
  select(-1)
}
draw()
$('#start').onclick = () => {
  select(-1)
  audio.init()
  start(orders, soundButton)
}

// The companion server advertises co-op only when a match host is available.
if (document.querySelector('meta[name=coop]')) {
  const coop = document.createElement('button')
  coop.innerHTML = icon('people')
  coop.setAttribute('aria-label', 'Co-op')
  coop.title = 'Co-op'
  $('.tools').prepend(coop)
  coop.onclick = () => {
    modal.innerHTML =
      '<label>LOCAL NETWORK / 2 PLAYERS</label><h2>CO-OP ASSAULT</h2><p>Lead a platoon together against 25 bots. Host with your current deployment, or enter a host’s code to use theirs.</p><button class="primary" id="host">HOST MATCH</button><input id="code" placeholder="6-CHARACTER CODE" maxlength="6" autocomplete="off" aria-label="Room code"><button id="join">JOIN MATCH</button><button id="cancel">CANCEL</button>'
    $('#cancel').onclick = () => modal.close()
    $('#host').onclick = () => connect({ host: orders })
    $('#join').onclick = () => connect({ join: $('#code').value.toUpperCase().trim() })
    modal.showModal()
  }
  function connect(request) {
    audio.init()
    const socket = new WebSocket(
      (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/battle',
    )
    let cancelled = false
    modal.innerHTML =
      '<label>CO-OP</label><h2>CONNECTING…</h2><p>Waiting for the host.</p><button id="cancel">CANCEL</button>'
    function cancel() {
      cancelled = true
      audio.mix(false)
      socket.close()
      modal.close()
      modal.removeEventListener('cancel', cancel)
    }
    modal.addEventListener('cancel', cancel)
    $('#cancel').onclick = cancel
    socket.onopen = () => socket.send(JSON.stringify(request))
    socket.onmessage = (e) => {
      if (cancelled) return
      const msg = JSON.parse(e.data)
      if (msg.code) {
        modal.querySelector('h2').textContent = 'ROOM ' + msg.code
        modal.querySelector('p').textContent =
          'Have your partner open this server on the same network and join with this code. Match starts when they arrive. Code expires in two minutes.'
      } else if (msg.start) {
        modal.removeEventListener('cancel', cancel)
        modal.close()
        start(msg.start, soundButton, { socket, msg })
      }
    }
    socket.onclose = () => {
      if (cancelled) return
      cancel()
      modal.innerHTML =
        '<h2>ROOM UNAVAILABLE</h2><p>Check the room code and network, or create a new room.</p><button class="primary">BACK</button>'
      modal.querySelector('button').onclick = () => modal.close()
      modal.showModal()
    }
  }
}
