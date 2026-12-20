import './style.css'
import { benchmark } from './benchmark.js'
import { overviewFrame, projectZ, groundPoint, shade, mapTilt } from './recon.js'
import { makeTable } from './table.js'
import { phoneRoom } from './lan.js'
import { formations } from './formations.js'
import { field, preview, move } from './navigation.js'
import { recognition } from './conditions.js'
import { sizes, roles, objectives, plan, opposing, route, clamp, distance } from './battle.js'
import { arrange, settle, savedPlans, savePlan, deletePlan } from './deploy.js'
import { campaignHub } from './hub.js'
import { sections, duties, ranks, dutyOf, deployed, currentPlan, setup, mission } from './campaign.js'
import { weapon, issue, weaponIndex } from './arsenal.js'
import { icon, symbols } from './icons.js'
import { prepareWorld, start, benchmarkWorld } from './play.js'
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
    '<label>FIELD MANUAL / 01</label><h2>TAKE BLACK RIDGE</h2><p><strong>Deploy.</strong> Drag a squad in the blue zone, or select a role and tap the map. Tap a flag to pin it. Tap it again to restore automatic targeting. Advance moves in, Flank goes around. Tap Route and place up to two stops. Hold defends your last stop or your starting position. Pinned and routed squads stay on mission. Open Soldiers to place each man. Tap Post and pick ground to defend. Face sets a watch direction. Crouch holds low. Rejoin returns him to his squad. Plans replaces all orders or saves your own with every position. Your radar points to the next stop, covering position or flag. Medics heal within 5 m.</p><p><strong>Binoculars.</strong> Teal shows where you can identify a moving enemy at dawn. Amber shows clear lanes beyond the fog limit. Dark ground is blind. The dashed ring marks weapon range.</p><p><strong>Control.</strong> Stand within 7 m of a flag with more soldiers than the enemy. Each captured flag earns 1 point per second. Reach 100, eliminate the enemy, or lead after 3 minutes.</p><p><strong>Fight.</strong> Move on the left, drag right to look and hold fire to shoot. Push past the stick or hold Shift to sprint with a light weapon. Aim or crouch to slow down. Rest to regain breath. Flares expose both sides. The canister lays smoke. The round grenade has a short fuse and can hurt you. Aim and crouch toggle while moving. An amber reticle warns of a blocked shot. Duck behind cover when shells whistle. On death you switch soldiers.</p><button class="primary">RETURN TO MAP</button><button id="credits">SOUND CREDITS</button>'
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
const boardView = { ...overviewFrame, tilt: mapTilt }
const markersOnMap = []
const screenZ = (p) => mz(projectZ(p.x, p.z, boardView.tilt))
const mx = (x) => 50 + (100 * x) / field.width,
  mz = (z) => 50 + (100 * z) / field.depth
$('.home').style.top = $('.hostile').style.bottom = mz(field.front) + '%'
function place(el, p) {
  el.style.left = mx(p.x) + '%'
  el.style.top = screenZ(p) + '%'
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
  markersOnMap.push([el, p])
  place(el, p)
}
const dotLayer = document.createElement('div')
dotLayer.id = 'dots'
markers.append(dotLayer)
const strength = $('#strength')
for (const n of sizes) strength.add(new Option(n + ' vs ' + n, n, n === 25, n === 25))
let perSide = 25
strength.onchange = () => {
  perSide = Number(strength.value)
  updateStrength()
  draw()
}
// Every soldier has a place relative to their squad marker. A campaign
// keeps them by name; a skirmish keeps one slot per soldier in the order.
let campaign = null,
  skirmish = null
function legacySlot(i, n) {
  const slot = n === 5 ? i : [2, 1, 3, 0, 4][i % 5]
  return { dx: (slot - 2) * 1.45, dz: (slot % 2) * 1.5 + (i >= 5 ? 3.2 : 0) }
}
function members(k) {
  if (campaign) {
    const plan = currentPlan(campaign)
    return deployed(campaign)
      .filter((v) => plan.posts[v.id].squad === k)
      .map((v) => ({
        key: v.id,
        dx: plan.posts[v.id].dx,
        dz: plan.posts[v.id].dz,
        watch: plan.posts[v.id].watch,
        soldier: v,
      }))
  }
  const n = perSide / roles.length
  return Array.from({ length: n }, (_, i) => ({ key: i, ...(orders[k].slots?.[i] ?? legacySlot(i, n)) }))
}
function setMember(k, key, dx, dz, watch) {
  if (campaign) {
    Object.assign(currentPlan(campaign).posts[key], { dx, dz, watch })
    hub.save()
    return
  }
  const order = orders[k]
  order.slots = members(k).map(({ dx, dz, watch }) => ({ ...settle(order, dx, dz), watch }))
  order.slots[key] = { dx, dz, watch }
}
// Keep a squad's soldiers inside the zone after its marker moves.
function hold(k) {
  if (!campaign && !orders[k].slots) return
  for (const m of members(k)) {
    const o = settle(orders[k], m.dx, m.dz)
    if (o.dx !== m.dx || o.dz !== m.dz) setMember(k, m.key, o.dx, o.dz, m.watch)
  }
}
function updateStrength() {
  for (const [i, card] of cards.entries()) {
    const count = members(i).length
    card.querySelector('span').innerHTML = icon('person') + count
    units[i].querySelector('span').innerHTML = '<i></i>'.repeat(Math.min(10, count))
    units[i].classList.toggle('empty', !count)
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
let table,
  surveyFrame = 0
function renderBoard() {
  if (!$('#live').hidden) return
  if (!table) {
    const world = benchmarkWorld()
    if (!world) return
    table = makeTable(world)
  }
  table($('#model'), boardView)
  $('#model').hidden = false
  for (const [el, p] of markersOnMap) place(el, p)
  draw()
}
$('#tilt').onclick = () => {
  boardView.tilt = boardView.tilt ? 0 : mapTilt
  $('#tilt').setAttribute('aria-pressed', String(!!boardView.tilt))
  renderBoard()
}
function survey(on, p, role, dragging) {
  const canvas = $('#terrain')
  map.classList.toggle('survey', on)
  canvas.hidden = !on || !p
  cancelAnimationFrame(surveyFrame)
  if (canvas.hidden) return
  surveyFrame = requestAnimationFrame(() => {
    const ctx = canvas.getContext('2d')
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    shade(ctx, boardView, p, role, undefined, dragging)
  })
}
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
$('#arrange').onclick = () => openArrange(selected)
const tones = ['#79d7ff', '#ffcf7a', '#ff9a7a', '#b9f08a', '#e9f1f5']
function describe(k, m) {
  if (!campaign) {
    const n = perSide / roles.length
    return (
      '<strong>' + roles[k].name + ' ' + (m.key + 1) + ' / ' + n + '</strong> · ' + weapon(issue[0][k]).name
    )
  }
  const v = m.soldier
  return (
    '<strong>' +
    ranks[v.rank].short +
    ' ' +
    v.name +
    '</strong> · ' +
    duties[dutyOf(v)] +
    ' · ' +
    weapon(v.weapon).name +
    (campaign.lead === v.id ? ' · <b>You lead</b>' : '')
  )
}
function openArrange(k) {
  if (k < 0) return
  const list = () =>
    members(k).map((m) => ({
      key: m.key,
      dx: m.dx,
      dz: m.dz,
      watch: m.watch,
      role: campaign ? dutyOf(m.soldier) : k,
      gun: weaponIndex(campaign ? m.soldier.weapon : issue[0][k]),
      label: campaign
        ? m.soldier.name
            .split(' ')
            .map((w) => w[0])
            .join('')
        : String(m.key + 1),
      tone: tones[campaign ? dutyOf(m.soldier) : k],
      detail: describe(k, m),
    }))
  const others = []
  orders.forEach((p, j) => {
    if (j !== k) for (const m of members(j)) others.push({ x: p.x + m.dx, z: p.z + m.dz })
  })
  if (!table) renderBoard()
  if (!table) return
  const opts = {
    table,
    title: (campaign ? sections[k] : roles[k].name).toUpperCase() + '   /   ORDERS',
    anchor: orders[k],
    members: list(),
    others,
    set: (key, dx, dz, watch) => setMember(k, key, dx, dz, watch),
  }
  if (campaign)
    opts.extra = (key, el, refresh) => {
      const plan = currentPlan(campaign)
      sections.forEach((name, j) => {
        if (j === k) return
        const b = document.createElement('button')
        b.textContent = '→ ' + (j + 1)
        b.title = 'Move to ' + name
        b.onclick = () => {
          const taken = members(j).length
          plan.posts[key] = {
            squad: j,
            ...settle(orders[j], ((taken % 6) - 2.5) * 1.8, 2 + Math.floor(taken / 6) * 2),
          }
          hub.save()
          opts.members = list()
          refresh()
        }
        el.append(b)
      })
      const lead = document.createElement('button')
      lead.textContent = campaign.lead === key ? 'Leading' : 'Lead'
      lead.onclick = () => {
        campaign.lead = key
        hub.save()
        opts.members = list()
        refresh()
      }
      const bench = document.createElement('button')
      bench.textContent = 'Reserve'
      bench.onclick = () => {
        campaign.roster.find((v) => v.id === key).reserve = true
        delete plan.posts[key]
        hub.save()
        opts.members = list()
        refresh()
      }
      el.append(lead, bench)
    }
  arrange(modal, opts)
  modal.addEventListener('close', draw, { once: true })
}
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
    cards[i].querySelector('strong').textContent = campaign ? sections[i] : roles[i].name
    cards[i].querySelector('small').textContent =
      p.flag || p.via?.length || (p.tactic && p.tactic !== 'Advance')
        ? hold
          ? p.via?.length
            ? 'Move & defend'
            : 'Defend position'
          : (p.tactic || 'Advance') + ' → ' + route(p).name
        : campaign
          ? members(i)
              .map((m) => duties[dutyOf(m.soldier)])
              .filter((d, j, list) => list.indexOf(d) === j)
              .join(', ') || 'No soldiers'
          : roles[i].task
    if (!show || (!overview && !focus)) return
    const hue = focus ? '#ffba52' : '#79d7ff'
    const soldiers = members(i)
    const guards = soldiers.filter((m) => m.watch).length
    if (guards)
      cards[i].querySelector('small').textContent =
        guards + ' on guard · ' + (soldiers.length - guards) + ' with squad'
    for (const m of soldiers)
      if (m.watch) {
        const w = m.watch
        const x = mx(w.x),
          z = screenZ(w)
        lines.push(
          '<g stroke="#ffd28c"><path stroke-dasharray="4 4" d="M' +
            mx(p.x + m.dx) +
            ' ' +
            screenZ({ x: p.x + m.dx, z: p.z + m.dz }) +
            ' L' +
            x +
            ' ' +
            z +
            '"/><path transform="translate(' +
            x +
            ' ' +
            z +
            ') scale(.75 1) rotate(' +
            (w.yaw * 180) / Math.PI +
            ')" d="M-1 0L0 -2L1 0" /><circle cx="' +
            x +
            '" cy="' +
            z +
            '" r=".55" fill="#ffb053"/></g>',
        )
      }
    if (!soldiers.some((m) => !m.watch)) return
    const points = preview(p, roles[i].hold)
    const coords = points.map((v) => mx(v.x) + ',' + screenZ(v)).join(' ')
    const end = points.at(-1)
    const tx = mx(end.x),
      ty = screenZ(end)
    if (hold) lines.push('<circle cx="' + tx + '" cy="' + ty + '" r="4" stroke="' + hue + '" />')
    if (focus)
      p.via?.forEach((v, j) => {
        lines.push(
          '<g transform="translate(' +
            mx(v.x) +
            ' ' +
            screenZ(v) +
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
  const dots = []
  orders.forEach((p, k) => {
    // Unit symbols show the count. Reveal the exact formation on selection
    // and keep outlying custom placements visible even in the overview.
    for (const m of members(k)) {
      if (k !== selected && Math.abs(m.dx) < 4.4 && Math.abs(m.dz) < 5.4) continue
      dots.push(
        '<i class="' +
          (k === selected ? 'active' : '') +
          '" style="left:' +
          mx(p.x + m.dx) +
          '%;top:' +
          screenZ({ x: p.x + m.dx, z: p.z + m.dz }) +
          '%"></i>',
      )
    }
  })
  $('#dots').innerHTML = dots.join('')
  updateStrength()
  if (campaign) lottery()
}
$('#paths').setAttribute('viewBox', '0 0 100 100')
$('#paths').setAttribute('preserveAspectRatio', 'none')
function mapPoint(e, low) {
  const r = map.getBoundingClientRect()
  const point = groundPoint(boardView, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)
  return { x: clamp(point.x, -field.deployX, field.deployX), z: clamp(point.z, low, field.rear) }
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
  Object.assign(orders[selected], target)
  hold(selected)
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
function adopt(next) {
  // Campaign orders live in the saved plan, so replace them in place.
  orders.splice(0, orders.length, ...next)
}
$('#plans').onclick = () => {
  modal.innerHTML =
    '<label>BLACK RIDGE / 144 × 132 M</label><h2>BATTLE PLANS</h2><p>' +
    (perSide <= 10
      ? 'With few troops, concentrate on two flags. A plan replaces your orders.'
      : 'Choose a plan to replace your orders, or save your own with every soldier’s position.') +
    '</p>'
  for (const f of formations) {
    const b = document.createElement('button')
    b.className = 'formation'
    b.innerHTML = '<strong>' + f.name + '</strong><span>' + f.detail + '</span>'
    b.onclick = () => {
      adopt(f.orders())
      overview = true
      $('#routes').setAttribute('aria-pressed', 'true')
      for (let k = 0; k < orders.length; k++) hold(k)
      select(-1)
      modal.close()
    }
    modal.append(b)
  }
  const mine = savedPlans()
  if (mine.length) modal.insertAdjacentHTML('beforeend', '<h3>YOUR PLANS</h3>')
  for (const saved of mine) {
    const row = document.createElement('div')
    row.className = 'saved'
    const b = document.createElement('button')
    b.className = 'formation'
    b.innerHTML =
      '<strong>' +
      saved.name.replace(/[<>&]/g, '') +
      '</strong><span>' +
      saved.orders
        .map((o) => (o.tactic === 'Hold' ? 'Hold' : (o.tactic ?? 'Advance') + (o.flag ? ' ' + o.flag : '')))
        .join(' · ') +
      '</span>'
    b.onclick = () => {
      adopt(JSON.parse(JSON.stringify(saved.orders)))
      orders.forEach((o, k) => {
        const shape = saved.shapes?.[k] ?? []
        members(k).forEach((m, i) => {
          if (shape[i]) setMember(k, m.key, shape[i].dx, shape[i].dz, shape[i].watch)
        })
        hold(k)
      })
      select(-1)
      modal.close()
    }
    const x = document.createElement('button')
    x.className = 'remove'
    x.textContent = '×'
    x.setAttribute('aria-label', 'Delete ' + saved.name)
    x.onclick = () => {
      deletePlan(saved.name)
      $('#plans').onclick()
    }
    row.append(b, x)
    modal.append(row)
  }
  modal.insertAdjacentHTML(
    'beforeend',
    '<div class="save"><input id="plan-name" maxlength="24" placeholder="NAME THIS PLAN" autocomplete="off"><button id="save-plan">SAVE</button></div><button id="cancel">KEEP ORDERS</button>',
  )
  $('#save-plan').onclick = () => {
    const name = $('#plan-name').value.trim() || 'Plan ' + (mine.length + 1)
    savePlan(
      name,
      orders,
      orders.map((_, k) => members(k).map(({ dx, dz, watch }) => ({ dx, dz, watch }))),
    )
    $('#plans').onclick()
  }
  $('#cancel').onclick = () => modal.close()
  if (!modal.open) modal.showModal()
}
// Campaign and skirmish share the map. The hub decides what to fight next.
const hub = campaignHub({
  modal,
  onDeploy(c) {
    if (!campaign) skirmish = orders
    campaign = c
    orders = currentPlan(c).orders
    mode()
  },
  onLeave: leaveCampaign,
})
function leaveCampaign() {
  if (campaign) orders = skirmish ?? plan()
  campaign = null
  mode()
}
function mode() {
  const on = !!campaign
  document.body.classList.toggle('campaign', on)
  for (const b of document.querySelectorAll('[data-mode]'))
    b.setAttribute('aria-pressed', String((b.dataset.mode === 'campaign') === on))
  $('#strength').hidden = $('#size-label').hidden = on
  $('#mission-label').hidden = $('#company').hidden = !on
  $('#start').firstChild.textContent = on ? 'BEGIN MISSION ' : 'BEGIN ASSAULT '
  if (on) $('#mission-label').textContent = mission(campaign).name.toUpperCase()
  lottery()
  cards.forEach((card, i) => (card.querySelector('svg').outerHTML = icon(on ? 'people' : symbols[i])))
  select(-1)
}
function lottery() {
  const lead = campaign && leader()
  $('.lottery').lastChild.textContent = !campaign
    ? 'Random soldier on deployment'
    : lead
      ? 'You lead ' + ranks[lead.rank].short + ' ' + lead.name
      : 'No soldiers deployed'
}
function leader() {
  const ready = deployed(campaign)
  return (
    ready.find((v) => v.id === campaign.lead) ?? [...ready].sort((a, b) => b.rank - a.rank || b.xp - a.xp)[0]
  )
}
for (const b of document.querySelectorAll('[data-mode]'))
  b.onclick = () => {
    if (b.dataset.mode === 'campaign') hub.open()
    else leaveCampaign()
  }
$('#company').onclick = () => hub.open()
updateStrength()
draw()
requestAnimationFrame(() =>
  requestAnimationFrame(() => {
    if (!table) renderBoard()
  }),
)
$('#start').onclick = () => {
  select(-1)
  audio.init()
  if (!campaign) return start(orders, soundButton, null, perSide)
  const lead = leader()
  if (!lead) return hub.open()
  hub.save()
  start(setup(campaign), soundButton, null, 25, {
    lead: lead.id,
    debrief: (s) => hub.debrief(s),
  })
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
