import './style.css'
import { benchmark } from './benchmark.js'
import { surveys } from './recon.js'
import { phoneRoom } from './lan.js'
import { formations } from './formations.js'
import { field, preview, move } from './navigation.js'
import { recognition } from './conditions.js'
import { sizes, roles, objectives, plan, opposing, route, clamp, distance } from './battle.js'
import { icon, symbols } from './icons.js'
import { prepareWorld, start } from './play.js'
import { audio } from './sound.js'

audio.prepare()
document.querySelector('#benchmark').onclick = benchmark

const $ = (q) => document.querySelector(q)
const map = $('#map'),
  markers = $('#markers'),
  modal = $('#modal')
let orders = plan(),
  plotting = false,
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
    '<label>FIELD MANUAL / 01</label><h2>TAKE BLACK RIDGE</h2><p><strong>Deploy.</strong> Drag a squad in the blue zone, or select a role and tap the map. Tap a flag to pin it. Tap it again to restore automatic targeting. Advance moves in, Flank goes around. Tap Route and place up to two stops. Hold defends your last stop or your starting position. Pinned and routed squads stay on mission. Plans replaces all orders. Your radar points to the next stop, covering position or flag. Medics heal within 5 m.</p><p><strong>Binoculars.</strong> Amber shows firing lanes. The blue ring estimates where a moving soldier becomes visible in the opening fog. The dashed ring marks weapon range.</p><p><strong>Control.</strong> Stand within 7 m of a flag with more soldiers than the enemy. Each captured flag earns 1 point per second. Reach 100, eliminate the enemy, or lead after 3 minutes.</p><p><strong>Fight.</strong> Move on the left, drag right to look and hold fire to shoot. Crouch to stay hidden. Flares expose both sides. The canister lays smoke. The round grenade has a short fuse and can hurt you. Aim and crouch toggle while moving. An amber reticle warns of a blocked shot. Duck behind cover when shells whistle. On death you switch soldiers.</p><button class="primary">RETURN TO MAP</button><button id="credits">SOUND CREDITS</button>'
  modal.querySelector('button').onclick = () => modal.close()
  $('#credits').onclick = () => {
    modal.innerHTML =
      '<label>BLACK RIDGE / AUDIO</label><h2>SOUND CREDITS</h2>' +
      '<p><strong>Oculus Audio Pack 01</strong> by Oculus VR, LLC. Voice, gear, footsteps and rain. Edited, filtered, mixed and converted to mono. CC BY 4.0.</p>' +
      '<p>developers.meta.com/vr/downloads/package/oculus-audio-pack-1/<br>creativecommons.org/licenses/by/4.0/</p>' +
      '<p><strong>The Free Firearm Sound Library</strong> by Ben Jaszczak, Brian Nelson, Kevin Heras and Matthew Nanney. Water and blast effects by rubberduck. CC0 1.0.</p>' +
      '<button class="primary">RETURN TO MAP</button>'
    modal.querySelector('button').onclick = () => modal.close()
  }
  modal.showModal()
}
const mx = (x) => 50 + (100 * x) / field.width,
  mz = (z) => 50 + (100 * z) / field.depth
$('.home').style.top = $('.hostile').style.bottom = mz(field.front) + '%'
function place(el, p) {
  el.style.left = mx(p.x) + '%'
  el.style.top = mz(p.z) + '%'
}
for (const p of [...opposing(), ...objectives]) {
  const el = document.createElement(p.name ? 'button' : 'div')
  el.className = p.name ? 'point' : 'foe'
  el.innerHTML = p.name ? '<b>' + p.name + '</b><small>' + p.site + '</small>' : icon('enemy')
  if (p.name) {
    el.dataset.flag = p.name
    el.setAttribute('aria-label', 'Objective ' + p.name)
    el.onclick = () => {
      if (selected < 0) return
      const order = orders[selected]
      if (order.tactic === 'Hold') order.tactic = 'Advance'
      if (order.flag === p.name) delete order.flag
      else order.flag = p.name
      draw()
    }
  }
  markers.append(el)
  place(el, p)
}
const strength = $('#strength')
for (const n of sizes) strength.add(new Option(n + ' vs ' + n, n, n === 25, n === 25))
let perSide = 25
strength.onchange = () => {
  perSide = Number(strength.value)
  updateStrength()
  draw()
}
function updateStrength() {
  const count = perSide / roles.length
  for (const [i, card] of cards.entries()) {
    card.querySelector('span').innerHTML = icon('person') + count
    units[i].querySelector('span').innerHTML = '<i></i>'.repeat(count)
  }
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
    '</span>'
  $('#roles').append(card)
  const unit = document.createElement('button')
  unit.className = 'unit'
  unit.setAttribute('aria-label', 'Position ' + role.name)
  unit.innerHTML = '<b></b>' + icon(symbols[i]) + '<span></span>'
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
    const moved = drag?.moved
    drag = null
    if (moved) draw()
  }
  cards.push(card)
  units.push(unit)
})
function select(i) {
  plotting = false
  selected = i
  draw()
}
const survey = surveys(map, $('#terrain'))
let inspecting = false
$('#sight').onclick = () => {
  inspecting = !inspecting
  $('#sight').setAttribute('aria-pressed', String(inspecting))
  draw()
}
let overview = true
$('#routes').setAttribute('aria-pressed', 'true')
$('#plot').onclick = () => {
  const order = orders[selected]
  if (!plotting && order.via?.length) delete order.via
  else {
    plotting = !plotting
    if (plotting && order.tactic === 'Flank') order.tactic = 'Advance'
  }
  draw()
}
$('#routes').onclick = () => {
  overview = !overview
  $('#routes').setAttribute('aria-pressed', String(overview))
  draw()
}
$('#done').onclick = () => select(-1)
$('#task').onclick = () => {
  delete orders[selected].flag
  draw()
}
for (const btn of document.querySelectorAll('[data-tactic]')) {
  btn.onclick = () => {
    plotting = false
    if (btn.dataset.tactic === 'Flank') delete orders[selected].via
    orders[selected].tactic = btn.dataset.tactic
    draw()
  }
}
function draw() {
  const active = orders[selected],
    show = !!active || overview
  const lines = []
  const vantage = active?.tactic === 'Hold' && active.via?.length ? active.via.at(-1) : active
  survey(inspecting, vantage, selected, !!drag?.moved)
  $('#sector').textContent =
    inspecting && active
      ? 'FOG  ·  ' + Math.round(recognition(selected, 0, { walking: true })) + ' M'
      : 'SECTOR 07'
  $('.location h2').textContent = inspecting
    ? active
      ? 'RANGE · ' + roles[selected].range + ' M'
      : 'TERRAIN'
    : 'BLACK RIDGE'
  map.classList.toggle('editing', !!active)
  map.classList.toggle('plotting', plotting)
  if (plotting) {
    $('#sector').textContent = 'TAP MAP  ·  ' + (active.via?.length ? '2 / 2' : '1 / 2')
    $('.location h2').textContent = 'SET WAYPOINT'
  }
  $('#plot').setAttribute('aria-pressed', String(plotting))
  $('#plot').textContent = plotting ? 'Finish' : active?.via?.length ? 'Clear path' : 'Route'
  $('#commands').hidden = !active
  $('#tip').hidden = !!active
  $('#tip').innerHTML =
    icon('hand') +
    (inspecting
      ? 'Select a squad to see firing lanes'
      : perSide <= 10
        ? 'Small force · focus on two flags'
        : overview
          ? 'Tap a squad to give orders'
          : 'Drag squads or tap to give orders')
  for (const el of document.querySelectorAll('[data-flag]')) {
    el.disabled = !active || plotting
    el.classList.toggle(
      'assigned',
      !!active && active.tactic !== 'Hold' && route(active).name === el.dataset.flag,
    )
  }
  if (active) {
    for (const el of document.querySelectorAll('[data-tactic]'))
      el.setAttribute('aria-pressed', String(el.dataset.tactic === (active.tactic || 'Advance')))
    $('#task').textContent =
      active.tactic === 'Hold' ? 'Stay' : (active.flag ? 'Pin ' : 'Auto ') + route(active).name
    $('#task').disabled = !active.flag || active.tactic === 'Hold'
  }
  units.forEach((unit, i) => {
    const p = orders[i],
      focus = i === selected,
      hold = p.tactic === 'Hold'
    place(unit, p)
    for (const el of [unit, cards[i]]) el.classList.toggle('active', focus)
    cards[i].querySelector('small').textContent =
      p.flag || p.via?.length || (p.tactic && p.tactic !== 'Advance')
        ? hold
          ? p.via?.length
            ? 'Move & defend'
            : 'Defend position'
          : (p.tactic || 'Advance') + ' → ' + route(p).name
        : roles[i].task
    if (!show || (!overview && !focus)) return
    const hue = focus ? '#ffba52' : '#79d7ff'
    const points = preview(p, roles[i].hold)
    const coords = points.map((v) => mx(v.x) + ',' + mz(v.z)).join(' ')
    const end = points.at(-1)
    const tx = mx(end.x),
      ty = mz(end.z)
    if (hold) lines.push('<circle cx="' + tx + '" cy="' + ty + '" r="4" stroke="' + hue + '" />')
    if (focus)
      p.via?.forEach((v, j) => {
        lines.push(
          '<g transform="translate(' +
            mx(v.x) +
            ' ' +
            mz(v.z) +
            ') scale(.67 1)"><circle r="2.15" fill="#141b1f" stroke="' +
            hue +
            '"/><text y=".95" font-size="2.8" font-weight="bold" text-anchor="middle" fill="' +
            hue +
            '">' +
            (j + 1) +
            '</text></g>',
        )
      })
    lines.unshift(
      '<g opacity="' +
        (focus || !active ? 1 : 0.48) +
        '"><polyline points="' +
        coords +
        '" stroke="#0a141abb" class="under"/><polyline points="' +
        coords +
        '" stroke="' +
        hue +
        '" class="march"/><circle cx="' +
        tx +
        '" cy="' +
        ty +
        '" r="0.62" fill="' +
        hue +
        '"/></g>',
    )
  })
  $('#paths').innerHTML = lines.join('')
}
$('#paths').setAttribute('viewBox', '0 0 100 100')
$('#paths').setAttribute('preserveAspectRatio', 'none')
function mapPoint(e, low) {
  const r = map.getBoundingClientRect()
  return {
    x: clamp(((e.clientX - r.left) / r.width - 0.5) * field.width, -field.deployX, field.deployX),
    z: clamp(((e.clientY - r.top) / r.height - 0.5) * field.depth, low, field.rear),
  }
}
function relocate(e) {
  const p = mapPoint(e, field.front)
  move(p, 0, 0)
  p.z = clamp(p.z, field.front, field.rear)
  // Snap occupied drops to the nearest free space, including on narrow screens.
  const free = (v) => orders.every((q, i) => selected === i || distance(q, v) >= 11)
  let target = p
  if (!free(p)) {
    let best = Infinity
    for (let x = -field.deployX; x <= field.deployX; x++)
      for (let z = field.front; z <= field.rear; z++) {
        const v = { x, z },
          d = distance(p, v)
        if (d < best && free(v)) {
          best = d
          target = v
        }
      }
  }
  orders[selected] = { ...orders[selected], ...target }
  draw()
}
map.onpointerdown = (e) => {
  if (e.target.closest('button') || selected < 0 || drag) return
  const r = map.getBoundingClientRect()
  if (plotting) {
    const point = mapPoint(e, -field.rear)
    move(point, 0, 0)
    const via = (orders[selected].via ??= [])
    via.push(point)
    plotting = via.length < 2
    draw()
  } else if (e.clientY > r.top + r.height * (mz(field.front) / 100 - 0.015)) relocate(e)
  else select(-1)
}
$('#plans').onclick = () => {
  modal.innerHTML =
    '<label>BLACK RIDGE / 144 × 132 M</label><h2>BATTLE PLANS</h2><p>' +
    (perSide <= 10
      ? 'With few troops, concentrate on two flags. A plan replaces your orders.'
      : 'Choose a starting plan to replace your orders.') +
    '</p>'
  for (const f of formations) {
    const b = document.createElement('button')
    b.className = 'formation'
    b.innerHTML = '<strong>' + f.name + '</strong><span>' + f.detail + '</span>'
    b.onclick = () => {
      orders = f.orders()
      overview = true
      $('#routes').setAttribute('aria-pressed', 'true')
      select(-1)
      modal.close()
    }
    modal.append(b)
  }
  modal.insertAdjacentHTML('beforeend', '<button id="cancel">KEEP ORDERS</button>')
  $('#cancel').onclick = () => modal.close()
  modal.showModal()
}
updateStrength()
draw()
$('#start').onclick = () => {
  select(-1)
  audio.init()
  start(orders, soundButton, null, perSide)
}

if (document.querySelector('meta[name=coop]')) installCoop()
if (location.origin === 'https://appassets.androidplatform.net') {
  window.addEventListener('message', (e) => {
    if (e.data === 'ashline-lan' && e.ports.length === 1) installCoop(e.ports[0])
  })
}
function installCoop(port) {
  const size = port ? 10 : 6
  const coop = document.createElement('button')
  coop.innerHTML = icon('people')
  coop.setAttribute('aria-label', 'Co-op')
  coop.title = 'Co-op'
  $('.tools').prepend(coop)
  coop.onclick = () => {
    modal.innerHTML =
      '<label>LOCAL NETWORK / 2 PLAYERS</label><h2>CO-OP ASSAULT</h2><p>Lead a platoon together against ' +
      perSide +
      ' bots. Host with your current deployment, or enter a host’s code to use theirs.</p><button class="primary" id="host">HOST MATCH</button><input id="code" placeholder="' +
      size +
      '-CHARACTER CODE" maxlength="' +
      size +
      '" autocomplete="off" aria-label="Room code"><button id="join">JOIN MATCH</button><button id="cancel">CANCEL</button>'
    if (port)
      modal.querySelector('p').textContent =
        'Use the same trusted Wi-Fi. Host ' +
        perSide +
        ' vs ' +
        perSide +
        ' with your orders or join your partner’s match.'
    $('#cancel').onclick = () => modal.close()
    $('#host').onclick = () => connect({ host: orders, size: perSide })
    $('#join').onclick = () => connect({ join: $('#code').value.toUpperCase().trim() })
    modal.showModal()
  }
  async function connect(request) {
    audio.init()
    modal.innerHTML = '<label>BLACK RIDGE</label><h2>PREPARING BATTLEFIELD…</h2>'
    // Give the dialog a paint before asset creation and let the warm frame
    // finish before opening the connection. Escape may dismiss it meanwhile.
    const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    const loading = modal.querySelector('h2')
    const cancelledLoad = () => !modal.open || !loading.isConnected
    await nextFrame()
    await nextFrame()
    if (cancelledLoad() || !prepareWorld(true)) return
    await nextFrame()
    if (cancelledLoad()) return
    const socket = port
      ? phoneRoom(port)
      : new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/battle')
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
        modal.querySelector('p').textContent = port
          ? 'On the other phone, open Co-op and enter this code. Both phones must be on the same trusted Wi-Fi. Code expires in two minutes.'
          : 'Have your partner open this server on the same network and join with this code. Match starts when they arrive. Code expires in two minutes.'
      } else if (msg.start) {
        modal.removeEventListener('cancel', cancel)
        modal.close()
        start(msg.start, soundButton, { socket, msg })
      }
    }
    socket.onclose = (event) => {
      if (cancelled) return
      cancel()
      modal.innerHTML =
        '<h2>ROOM UNAVAILABLE</h2><p>Check the room code and network, or create a new room.</p><button class="primary">BACK</button>'
      if (event.reason === 'wifi')
        modal.querySelector('p').textContent = 'Connect to a private IPv4 Wi-Fi network and try again.'
      modal.querySelector('button').onclick = () => modal.close()
      modal.showModal()
    }
  }
}
