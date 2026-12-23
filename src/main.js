import './style.css'
import './tactics.css'
import './screens.css'
import { createMenuBackdrop } from './backdrop.js'
import { benchmark } from './benchmark.js'
import { overviewFrame, pixel, groundPoint, shade, mapTilt } from './recon.js'
import { makeTable } from './table.js'
import { phoneRoom } from './lan.js'
import { formations } from './formations.js'
import { field, preview, move } from './navigation.js'
import { recognition } from './conditions.js'
import { sizes, roles, objectives, plan, opposing, route, clamp, distance } from './battle.js'
import { arrange, settle, shapes, spacings, formation, savedPlans, savePlan, deletePlan } from './deploy.js'
import { campaignHub } from './hub.js'
import { sections, duties, ranks, dutyOf, deployed, currentPlan, setup, mission } from './campaign.js'
import { weapon, issue, weaponIndex } from './arsenal.js'
import { icon, symbols, figurine } from './icons.js'
import { prepareWorld, start, benchmarkWorld } from './play.js'
import { audio } from './sound.js'
import { watchAt, arcCos } from './watch.js'
import {
  maxSoldierWaypoints,
  cleanDirective,
  hasCustomOrder,
  wouldCycleFollow,
  defaultRetreatPoint,
  describeOrder,
  previewSoldierPath,
  defaultSkirmishPlan,
  resizeSlots,
} from './tactics.js'

audio.prepare()

const $ = (q) => document.querySelector(q)
const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch])

const map = $('#map'),
  markers = $('#markers'),
  calloutsLayer = $('#callouts'),
  pathsSvg = $('#paths'),
  subBar = $('#sub-bar'),
  formPop = $('#form-pop'),
  modal = $('#modal')

document.querySelectorAll('[data-icon]').forEach((i) => (i.innerHTML = icon(i.dataset.icon)))
const soundButton = () => {
  const glyph = icon(audio.enabled ? 'sound' : 'mute')
  for (const id of ['#sound', '#front-sound', '#zombie-sound']) {
    const el = $(id)
    if (el) el.innerHTML = glyph
  }
}
soundButton()
for (const id of ['#sound', '#front-sound', '#zombie-sound']) {
  const el = $(id)
  if (el) {
    el.onclick = () => {
      audio.toggle()
      soundButton()
    }
  }
}

function openManual() {
  modal.innerHTML =
    '<label>FIELD MANUAL / BLACK RIDGE</label><h2>HOW TO PLAY</h2>' +
    '<p><strong>Squads and individual men.</strong> Select a squad on the left to move the whole group together, or click the arrow beside its name to give orders to one soldier at a time. You can also tap any marker on the map or drag men around inside the blue deployment zone.</p>' +
    '<p><strong>Giving orders.</strong> <b>Move</b> lays down up to four waypoints around cover (drag a numbered dot to bend the path, or right-click / double-tap to delete it). <b>Attack</b> pushes a flag or enemy line, with <b>Flank</b> and <b>Suppress</b> modifiers above the bar. <b>Defend</b> holds ground or sets a draggable <b>Watch</b> cone. <b>Heal</b> sends a medic toward an ally or flag, and <b>Retreat</b> marks a rally spot behind the line.</p>' +
    '<p><strong>Following another soldier.</strong> Pick <b>Follow</b> in the soldier bar and tap an ally on the map to keep them paired up through the fight. If the man in front goes down, his follower carries on alone.</p>' +
    '<p><strong>Map tools.</strong> Scroll or tap <b>+ / −</b> to zoom in on the trenches, and drag open ground to pan. The binoculars show dawn fog visibility and weapon range, <b>3D</b> switches between angled and flat map views, and <b>Detail</b> opens the close-up cover plate.</p>' +
    '<p><strong>In combat.</strong> Hold ground within 7 m of a flag to build score at a point per second. First side to 100 points, last platoon standing, or whoever leads when the clock runs out wins. Move with WASD, click to look and shoot, right-click to aim, C to crouch, R to reload, G for smoke, F for a frag, and Q to swap soldiers.</p>' +
    '<button class="primary">CLOSE</button><button id="credits">SOUND CREDITS</button>'
  modal.querySelector('button').onclick = () => modal.close()
  $('#credits').onclick = () => {
    modal.innerHTML =
      '<label>BLACK RIDGE / AUDIO</label><h2>SOUND CREDITS</h2>' +
      '<p><strong>Oculus Audio Pack 01</strong> by Oculus VR, LLC. Voice, gear, footsteps and rain, edited and mixed down to mono. CC BY 4.0.</p>' +
      '<p>developers.meta.com/vr/downloads/package/oculus-audio-pack-1/<br>creativecommons.org/licenses/by/4.0/</p>' +
      '<p><strong>The Free Firearm Sound Library</strong> by Ben Jaszczak, Brian Nelson, Kevin Heras and Matthew Nanney. Water and blast effects by rubberduck. CC0 1.0.</p>' +
      '<button class="primary">CLOSE</button>'
    modal.querySelector('button').onclick = () => modal.close()
  }
  modal.showModal()
}
$('#help').onclick = openManual
$('#front-help').onclick = openManual

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
let perSide = 25
let orders = defaultSkirmishPlan(perSide)
let campaign = null,
  skirmish = null

let selectedSquad = -1
let selectedMember = null // number (skirmish slot idx) or soldier.id (campaign)
let scope = 'squad' // 'squad' | 'soldier'
let sidebarView = 'squads' // 'squads' | 'squad' | 'all'
let tool = null // null | 'move' | 'attack' | 'defend' | 'heal' | 'retreat' | 'follow' | 'watch'
let hovered = null // { squad, key }
let overview = true
let inspecting = false
let labelMode = 'smart' // 'smart' | 'all' | 'off'
let formOpen = false
let formGap = 2
let drag = null

const boardView = { ...overviewFrame, tilt: mapTilt }
let zoomLevel = 1

// ---------------------------------------------------------------------------
// Coordinate projection & Zoom / Pan
// ---------------------------------------------------------------------------
function applyZoomView() {
  const aspect = map.clientWidth && map.clientHeight ? map.clientWidth / map.clientHeight : 16 / 9
  const baseW = overviewFrame.w
  const baseH = overviewFrame.h
  boardView.w = clamp(baseW / zoomLevel, 42, baseW)
  boardView.h = clamp(baseH / zoomLevel, 38, baseH)
  // Keep aspect ratio matched gently when zoomed
  if (zoomLevel > 1.01) {
    const viewAspect = aspect * Math.hypot(1, boardView.tilt)
    boardView.w = clamp(Math.max(boardView.w, boardView.h * viewAspect), 42, baseW)
    boardView.h = clamp(boardView.w / viewAspect, 38, baseH)
  }
  boundView()
  $('#zoom-reset').textContent = zoomLevel === 1 ? '1×' : zoomLevel.toFixed(1) + '×'
}
function boundView() {
  boardView.x = clamp(boardView.x, (boardView.w - field.width) * 0.5, (field.width - boardView.w) * 0.5)
  boardView.z = clamp(boardView.z, (boardView.h - field.depth) * 0.5, (field.depth - boardView.h) * 0.5)
}
const toUV = (p) => pixel(boardView, p)
const mx = (p) => toUV(p)[0] * 100
const my = (p) => toUV(p)[1] * 100

function place(el, p) {
  const [u, v] = toUV(p)
  el.style.left = u * 100 + '%'
  el.style.top = v * 100 + '%'
}
function mapPoint(e, low = -field.rear) {
  const r = map.getBoundingClientRect()
  const point = groundPoint(boardView, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)
  return {
    x: Math.round(clamp(point.x, -field.deployX, field.deployX) * 100) / 100,
    z: Math.round(clamp(point.z, low, field.rear) * 100) / 100,
  }
}
function updateZoneLines() {
  const enemyV = pixel(boardView, { x: boardView.x, z: -field.front })[1] * 100
  const homeV = pixel(boardView, { x: boardView.x, z: field.front })[1] * 100
  $('.zone.hostile').style.top = enemyV + '%'
  $('.zone.home').style.top = homeV + '%'
}

let table,
  surveyFrame = 0,
  boardFrame = 0
function renderBoard(immediate = false) {
  if (!$('#live').hidden || $('#plan').hidden) return
  if (immediate) {
    doRenderBoard()
    return
  }
  if (!boardFrame) {
    boardFrame = requestAnimationFrame(() => {
      boardFrame = 0
      doRenderBoard()
    })
  }
}
function doRenderBoard() {
  if (!$('#live').hidden || $('#plan').hidden) return
  if (!table) {
    const world = benchmarkWorld()
    if (!world) return
    table = makeTable(world)
  }
  table($('#model'), boardView)
  $('#model').hidden = false
  updateZoneLines()
  draw()
}
function setZoom(next, anchorWorld) {
  const clamped = clamp(Math.round(next * 10) / 10, 1, 3.6)
  if (anchorWorld) {
    const prev = { x: boardView.x, z: boardView.z, w: boardView.w, h: boardView.h }
    zoomLevel = clamped
    applyZoomView()
    const fracX = (anchorWorld.x - prev.x) / prev.w
    const fracZ = (anchorWorld.z - prev.z) / prev.h
    boardView.x = anchorWorld.x - fracX * boardView.w
    boardView.z = anchorWorld.z - fracZ * boardView.h
    boundView()
  } else {
    zoomLevel = clamped
    if (zoomLevel === 1) {
      boardView.x = 0
      boardView.z = 0
    }
    applyZoomView()
  }
  renderBoard()
}
$('#zoom-in').onclick = () => setZoom(zoomLevel + 0.5)
$('#zoom-out').onclick = () => setZoom(zoomLevel - 0.5)
$('#zoom-reset').onclick = () => {
  zoomLevel = 1
  boardView.x = boardView.z = 0
  applyZoomView()
  renderBoard()
}
map.addEventListener(
  'wheel',
  (e) => {
    if (modal.open) return
    e.preventDefault()
    const anchor = mapPoint(e)
    setZoom(zoomLevel + (e.deltaY < 0 ? 0.35 : -0.35), anchor)
  },
  { passive: false },
)
$('#tilt').onclick = () => {
  boardView.tilt = boardView.tilt ? 0 : mapTilt
  $('#tilt').setAttribute('aria-pressed', String(!!boardView.tilt))
  applyZoomView()
  renderBoard(true)
}
function survey(on, p, role, gun, dragging) {
  const canvas = $('#terrain')
  map.classList.toggle('survey', on)
  canvas.hidden = !on || !p
  cancelAnimationFrame(surveyFrame)
  if (canvas.hidden) return
  surveyFrame = requestAnimationFrame(() => {
    const ctx = canvas.getContext('2d')
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    shade(ctx, boardView, p, role, gun, dragging)
  })
}

// ---------------------------------------------------------------------------
// Soldier & Squad Accessors (unified across Skirmish & Campaign)
// ---------------------------------------------------------------------------
function legacySlot(i, n) {
  const slot = n === 5 ? i : [2, 1, 3, 0, 4][i % 5]
  return { dx: (slot - 2) * 1.45, dz: (slot % 2) * 1.5 + (i >= 5 ? 3.2 : 0) }
}
function ensureSlots(k) {
  if (campaign) return
  if (!orders[k].slots) {
    const n = perSide / roles.length
    orders[k].slots = Array.from({ length: n }, (_, i) => ({
      ...settle(orders[k], legacySlot(i, n).dx, legacySlot(i, n).dz),
    }))
  }
}
function members(k) {
  if (campaign) {
    const cp = currentPlan(campaign)
    return deployed(campaign)
      .filter((v) => cp.posts[v.id].squad === k)
      .map((v, idx) => {
        const post = cp.posts[v.id]
        return {
          key: v.id,
          idx,
          squad: k,
          dx: post.dx,
          dz: post.dz,
          watch: post.watch,
          order: post.order,
          soldier: v,
          role: dutyOf(v),
          gun: weaponIndex(v.weapon),
          pos: { x: orders[k].x + post.dx, z: orders[k].z + post.dz },
        }
      })
  }
  const n = perSide / roles.length
  return Array.from({ length: n }, (_, i) => {
    const sl = orders[k].slots?.[i] ?? legacySlot(i, n)
    return {
      key: i,
      idx: i,
      squad: k,
      dx: sl.dx,
      dz: sl.dz,
      watch: sl.watch,
      order: sl.order,
      role: k,
      gun: weaponIndex(issue[0][k]),
      pos: { x: orders[k].x + sl.dx, z: orders[k].z + sl.dz },
    }
  })
}
function allMembers() {
  const out = []
  for (let k = 0; k < orders.length; k++) out.push(...members(k))
  return out
}
function findMember(k, key) {
  return members(k).find((m) => m.key === key) ?? null
}
function activeMember() {
  if (selectedSquad < 0 || selectedMember === null) return null
  return findMember(selectedSquad, selectedMember)
}
function followKey(m) {
  return campaign ? 'c' + m.key : 's' + m.squad + '-' + m.key
}
function followSpecOf(m) {
  return campaign ? { ref: m.key } : { squad: m.squad, member: m.key }
}
function followTargetMember(spec) {
  if (!spec) return null
  if (campaign) {
    if (!Number.isInteger(spec.ref)) return null
    for (let k = 0; k < orders.length; k++) {
      const m = members(k).find((x) => x.key === spec.ref)
      if (m) return m
    }
    return null
  }
  if (!Number.isInteger(spec.squad) || !Number.isInteger(spec.member)) return null
  return members(spec.squad)?.find((x) => x.key === spec.member) ?? null
}
function memberCallsign(m, short = false) {
  if (m.order?.label) return m.order.label.toUpperCase()
  if (campaign && m.soldier) {
    const parts = m.soldier.name.split(' ')
    const last = parts.at(-1)
    return short ? last.toUpperCase() : (ranks[m.soldier.rank].short + '. ' + last).toUpperCase()
  }
  const names = ['RIFLEMAN', 'ASSAULT', 'SUPPORT', 'MARKSMAN', 'MEDIC']
  const base = names[m.squad] ?? 'TROOPER'
  const n = perSide / roles.length
  return n === 1 ? base : base + ' ' + (m.key + 1)
}
function fullDetail(m) {
  if (!campaign) {
    const n = perSide / roles.length
    return '<strong>' + memberCallsign(m) + ' (' + (m.key + 1) + '/' + n + ')</strong> · ' + weapon(issue[0][m.squad]).name
  }
  const v = m.soldier
  return (
    '<strong>' +
    ranks[v.rank].short +
    ' ' +
    esc(v.name) +
    '</strong> · ' +
    duties[dutyOf(v)] +
    ' · ' +
    weapon(v.weapon).name +
    (campaign.lead === v.id ? ' · <b>You lead</b>' : '')
  )
}
function getSlotRaw(k, key) {
  if (campaign) return currentPlan(campaign).posts[key]
  ensureSlots(k)
  return orders[k].slots[key]
}
function setMember(k, key, dx, dz, watch, order) {
  const cleaned = order === undefined ? undefined : cleanDirective(order)
  if (campaign) {
    const target = currentPlan(campaign).posts[key]
    if (!target) return
    target.dx = dx
    target.dz = dz
    if (watch) target.watch = watch
    else delete target.watch
    if (cleaned) target.order = cleaned
    else delete target.order
    hub.save()
    return
  }
  ensureSlots(k)
  const slot = { dx, dz }
  if (watch) slot.watch = watch
  if (cleaned) slot.order = cleaned
  orders[k].slots[key] = slot
}
function updateDirective(k, key, mutator) {
  const m = findMember(k, key)
  if (!m) return
  const nextOrder = m.order ? JSON.parse(JSON.stringify(m.order)) : {}
  const state = { watch: m.watch ? { ...m.watch } : undefined, order: nextOrder }
  mutator(state, m)
  setMember(k, key, m.dx, m.dz, state.watch, cleanDirective(state.order))
}
function clearSoldierCustom(k, key) {
  const m = findMember(k, key)
  if (!m) return
  setMember(k, key, m.dx, m.dz, undefined, undefined)
}
function hold(k) {
  if (!campaign && !orders[k].slots) return
  for (const m of members(k)) {
    const o = settle(orders[k], m.dx, m.dz)
    if (o.dx !== m.dx || o.dz !== m.dz) setMember(k, m.key, o.dx, o.dz, m.watch, m.order)
  }
}
function cleanDanglingFollows() {
  for (const m of allMembers()) {
    if (!m.order?.follow) continue
    if (!followTargetMember(m.order.follow)) {
      updateDirective(m.squad, m.key, (st) => delete st.order.follow)
    }
  }
}
function selectSquad(k, drill = false) {
  tool = null
  formOpen = false
  selectedSquad = k
  selectedMember = null
  scope = 'squad'
  if (drill && k >= 0) sidebarView = 'squad'
  else if (k < 0 && sidebarView === 'squad') sidebarView = 'squads'
  draw()
}
function selectSoldier(k, key, keepTool = false) {
  if (!keepTool) tool = null
  formOpen = false
  selectedSquad = k
  selectedMember = key
  scope = 'soldier'
  draw()
}
function ensureActiveSelection() {
  if (selectedSquad >= 0) {
    if (scope === 'soldier' && !activeMember()) {
      const first = members(selectedSquad)[0]
      selectedMember = first?.key ?? null
      scope = first ? 'soldier' : 'squad'
    }
    return true
  }
  const firstSquad = orders.findIndex((_, i) => members(i).length > 0)
  if (firstSquad < 0) return false
  selectedSquad = firstSquad
  selectedMember = members(firstSquad)[0]?.key ?? null
  scope = selectedMember !== null ? 'soldier' : 'squad'
  return true
}

// ---------------------------------------------------------------------------
// Objectives & Enemy markers (static DOM elements, repositioned on zoom/tilt)
// ---------------------------------------------------------------------------
const fixedMarkers = []
for (const p of [...opposing(), ...objectives]) {
  const el = document.createElement('button')
  el.className = p.name ? 'point' : 'foe'
  el.innerHTML = p.name ? '<b>' + p.name + '</b><small>' + p.site + '</small>' : icon('enemy')
  if (p.name) {
    el.dataset.flag = p.name
    el.setAttribute('aria-label', 'Objective ' + p.name)
    el.onclick = () => onFlagClick(p)
  } else {
    el.setAttribute('aria-label', 'Enemy position')
    el.onclick = () => onEnemyClick(p)
  }
  markers.append(el)
  fixedMarkers.push([el, p])
  place(el, p)
}
const dynamicLayer = document.createElement('div')
dynamicLayer.id = 'dynamic-markers'
markers.append(dynamicLayer)

function onFlagClick(flag) {
  if (!ensureActiveSelection()) return
  if (scope === 'soldier' && selectedMember !== null) {
    updateDirective(selectedSquad, selectedMember, (st) => {
      delete st.order.follow
      delete st.order.target
      if (tool === 'attack') {
        st.order.action = 'attack'
        st.order.flag = flag.name
        delete st.watch
      } else if (tool === 'heal') {
        st.order.action = 'heal'
        st.order.flag = flag.name
        delete st.watch
      } else if (tool === 'defend') {
        st.order.action = 'defend'
        st.order.flag = flag.name
        st.order.via = [{ x: flag.x, z: flag.z }]
        delete st.watch
      } else if (tool === 'move') {
        st.order.action = st.order.action === 'flank' ? 'flank' : 'move'
        st.order.flag = flag.name
        delete st.watch
      } else if (tool === 'watch') {
        const cur = activeMember()
        const origin = st.watch ?? cur.pos
        st.watch = watchAt(origin, Math.atan2(flag.x - origin.x, origin.z - flag.z), !!st.watch?.low)
      } else {
        if (st.order.flag === flag.name && !st.order.action) {
          delete st.order.flag
        } else {
          st.order.flag = flag.name
          if (!st.order.action || st.order.action === 'retreat') st.order.action = 'move'
          delete st.watch
        }
      }
    })
    if (tool === 'move' || tool === 'attack' || tool === 'defend' || tool === 'heal' || tool === 'watch') tool = null
    draw()
    return
  }
  const sq = orders[selectedSquad]
  if (sq.tactic === 'Hold') sq.tactic = 'Advance'
  if (sq.flag === flag.name) delete sq.flag
  else sq.flag = flag.name
  // Clear matching custom overrides? Keep custom soldiers independent unless squad order tool was active!
  if (tool) {
    applySquadAction(tool, { flag: flag.name })
    tool = null
  }
  draw()
}
function onEnemyClick(foe) {
  if (!ensureActiveSelection()) return
  if (tool !== 'attack' && tool !== 'suppress') return
  const target = { x: clamp(foe.x, -field.deployX, field.deployX), z: clamp(foe.z, -field.rear, field.rear) }
  if (scope === 'soldier' && selectedMember !== null) {
    updateDirective(selectedSquad, selectedMember, (st) => {
      delete st.order.follow
      delete st.watch
      st.order.action = tool === 'suppress' ? 'suppress' : 'attack'
      st.order.target = target
      delete st.order.flag
    })
  } else {
    for (const m of members(selectedSquad)) {
      updateDirective(selectedSquad, m.key, (st) => {
        delete st.order.follow
        delete st.watch
        st.order.action = tool === 'suppress' ? 'suppress' : 'attack'
        st.order.target = target
      })
    }
  }
  tool = null
  draw()
}

// ---------------------------------------------------------------------------
// Applying actions to a Soldier OR a Whole Squad
// ---------------------------------------------------------------------------
function applySquadAction(action, opts = {}) {
  const k = selectedSquad
  if (k < 0) return
  const sq = orders[k]
  if (action === 'move') {
    sq.tactic = 'Advance'
    if (opts.flag) sq.flag = opts.flag
  } else if (action === 'flank') {
    sq.tactic = 'Flank'
    delete sq.via
    if (opts.flag) sq.flag = opts.flag
  } else if (action === 'defend') {
    sq.tactic = 'Hold'
  }
  for (const m of members(k)) {
    updateDirective(k, m.key, (st, mem) => {
      if (action === 'reset') {
        st.order = {}
        delete st.watch
        return
      }
      delete st.order.follow
      if (action === 'move') {
        st.order.action = 'move'
        if (opts.flag) st.order.flag = opts.flag
        if (opts.point) st.order.via = [...(st.order.via ?? []), opts.point].slice(0, maxSoldierWaypoints)
        delete st.watch
      } else if (action === 'attack') {
        st.order.action = 'attack'
        if (opts.flag) st.order.flag = opts.flag
        if (opts.point) st.order.target = opts.point
        delete st.watch
      } else if (action === 'flank') {
        st.order.action = 'flank'
        if (opts.flag) st.order.flag = opts.flag
        delete st.watch
      } else if (action === 'suppress') {
        st.order.action = 'suppress'
        if (opts.point) st.order.target = opts.point
        delete st.watch
      } else if (action === 'defend') {
        st.order.action = 'defend'
        st.order.low = true
        if (opts.point) st.order.target = opts.point
        delete st.watch
      } else if (action === 'heal') {
        st.order.action = 'heal'
        if (opts.point) st.order.target = opts.point
        delete st.watch
      } else if (action === 'retreat') {
        st.order.action = 'retreat'
        st.order.target = opts.point ?? defaultRetreatPoint(mem.pos)
        st.order.low = true
        delete st.watch
      }
    })
  }
}

function setTool(next) {
  if (!ensureActiveSelection()) return
  formOpen = false
  if (tool === next) {
    tool = null
    draw()
    return
  }
  tool = next
  // Immediate smart defaults when pressing a bar button!
  if (next === 'defend') {
    if (scope === 'soldier' && selectedMember !== null) {
      const m = activeMember()
      if (!m?.order?.action || m.order.action !== 'defend') {
        updateDirective(selectedSquad, selectedMember, (st) => {
          delete st.order.follow
          st.order.action = 'defend'
          if (st.order.low === undefined) st.order.low = true
        })
      }
    } else {
      orders[selectedSquad].tactic = 'Hold'
    }
  } else if (next === 'heal') {
    if (scope === 'soldier' && selectedMember !== null) {
      updateDirective(selectedSquad, selectedMember, (st) => {
        st.order.action = 'heal'
      })
    } else {
      for (const m of members(selectedSquad)) {
        updateDirective(selectedSquad, m.key, (st) => {
          st.order.action = 'heal'
        })
      }
    }
  } else if (next === 'retreat') {
    if (scope === 'soldier' && selectedMember !== null) {
      updateDirective(selectedSquad, selectedMember, (st, mem) => {
        delete st.order.follow
        delete st.watch
        st.order.action = 'retreat'
        if (!st.order.target) st.order.target = defaultRetreatPoint(mem.pos)
        st.order.low = true
      })
    }
  }
  draw()
}

// Persistent Bottom Command Bar
for (const btn of document.querySelectorAll('#command-bar [data-order]')) {
  btn.onclick = () => setTool(btn.dataset.order)
}

// Toolbar buttons
$('#routes').onclick = () => {
  overview = !overview
  $('#routes').setAttribute('aria-pressed', String(overview))
  draw()
}
$('#sight').onclick = () => {
  inspecting = !inspecting
  $('#sight').setAttribute('aria-pressed', String(inspecting))
  draw()
}
$('#labels-btn').onclick = () => {
  labelMode = labelMode === 'smart' ? 'all' : labelMode === 'all' ? 'off' : 'smart'
  $('#labels-btn').setAttribute('aria-pressed', String(labelMode !== 'off'))
  $('#labels-btn').title = 'Labels: ' + labelMode.toUpperCase()
  draw()
}
$('#labels-btn').setAttribute('aria-pressed', 'true')
$('#roster-toggle').onclick = () => {
  sidebarView = sidebarView === 'all' ? 'squads' : 'all'
  $('#roster-toggle').setAttribute('aria-pressed', String(sidebarView === 'all'))
  renderSidebar()
}

// Match size selector
const strength = $('#strength')
for (const n of sizes) strength.add(new Option(n + ' vs ' + n, n, n === 25, n === 25))
strength.onchange = () => {
  perSide = Number(strength.value)
  resizeSlots(orders, perSide)
  cleanDanglingFollows()
  if (scope === 'soldier' && selectedMember !== null && !activeMember()) {
    selectedMember = null
    scope = 'squad'
  }
  draw()
}

// ---------------------------------------------------------------------------
// Sidebar Rendering (Squad View / Single Squad Soldiers / All Soldiers)
// ---------------------------------------------------------------------------
function squadSummary(k) {
  const list = members(k)
  const sq = orders[k]
  const custom = list.filter((m) => hasCustomOrder(m)).length
  const guards = list.filter((m) => m.watch).length
  const follows = list.filter((m) => m.order?.follow).length
  if (custom) {
    const bits = []
    if (guards) bits.push(guards + ' watch')
    if (follows) bits.push(follows + ' follow')
    const other = custom - guards - follows
    if (other > 0) bits.push(other + ' custom')
    return { text: bits.join(' · ') || 'Custom orders', custom: true }
  }
  if (sq.tactic === 'Hold') return { text: sq.via?.length ? 'Move & defend' : 'Hold position', custom: false }
  if (sq.flag || sq.via?.length || (sq.tactic && sq.tactic !== 'Advance'))
    return { text: (sq.tactic || 'Advance') + ' → ' + route(sq).name + ' ' + route(sq).site, custom: false }
  if (campaign) {
    return {
      text: list.map((m) => duties[dutyOf(m.soldier)]).filter((d, i, arr) => arr.indexOf(d) === i).join(', ') || 'No soldiers',
      custom: false,
    }
  }
  return { text: roles[k].task, custom: false }
}

function soldierRow(m) {
  const desc = describeOrder(m, orders[m.squad], m.squad, (spec) => {
    const t = followTargetMember(spec)
    return t ? memberCallsign(t, true) : 'ALLY'
  })
  const isSel = scope === 'soldier' && selectedSquad === m.squad && selectedMember === m.key
  const row = document.createElement('button')
  row.className = 'soldier-row' + (isSel ? ' active' : '')
  row.style.setProperty('--tone', desc.tone)
  const isLead = campaign && campaign.lead === m.key
  const metaBits = []
  if (m.order?.via?.length) metaBits.push(m.order.via.length + ' WP')
  if (m.watch?.low || m.order?.low) metaBits.push('LOW')
  row.innerHTML =
    '<span class="s-icon">' +
    icon(desc.icon) +
    '</span>' +
    '<div class="s-info"><strong>' +
    esc(memberCallsign(m)) +
    (isLead ? '<em>LEAD</em>' : '') +
    '</strong><small>' +
    esc(desc.text) +
    '</small></div>' +
    '<div class="s-right"><span class="s-badge">' +
    esc(desc.short) +
    '</span>' +
    (metaBits.length ? '<span class="s-meta">' + metaBits.join(' · ') + '</span>' : '') +
    '</div>'
  const pickTarget = activeMember()
  const isPick = (tool === 'follow' || tool === 'heal') && pickTarget
  if (isPick) {
    const blocked = tool === 'follow' && isFollowBlocked(pickTarget, m)
    row.classList.add(blocked ? 'pick-blocked' : 'pick-valid')
  }
  row.onclick = () => {
    if (tryPickLink(m)) return
    selectSoldier(m.squad, m.key)
  }
  row.onmouseenter = () => {
    hovered = { squad: m.squad, key: m.key }
    drawOverlay()
  }
  row.onmouseleave = () => {
    if (hovered?.squad === m.squad && hovered?.key === m.key) hovered = null
    drawOverlay()
  }
  return row
}

function renderSidebar() {
  const listEl = $('#roles')
  const nav = $('#roster-nav')
  const total = allMembers().length
  $('#unit-count').textContent = String(total)
  $('#roster-toggle').setAttribute('aria-pressed', String(sidebarView === 'all'))
  listEl.innerHTML = ''

  if (sidebarView === 'squads') {
    nav.hidden = true
    roles.forEach((role, i) => {
      const list = members(i)
      const sum = squadSummary(i)
      const card = document.createElement('button')
      card.className = 'role' + (selectedSquad === i ? ' active' : '')
      card.innerHTML =
        icon(campaign ? 'people' : symbols[i]) +
        '<div class="meta"><strong>' +
        esc(campaign ? sections[i] : role.name) +
        '</strong><small class="' +
        (sum.custom ? 'custom-tag' : '') +
        '">' +
        esc(sum.text) +
        '</small></div>' +
        '<div class="right"><span class="count-pill">' +
        icon('person') +
        list.length +
        '</span><span class="drill" role="button" tabindex="0" aria-label="Manage soldiers in ' +
        esc(campaign ? sections[i] : role.name) +
        '" title="Individual soldiers">' +
        icon('chevRight') +
        '</span></div>'
      card.onclick = (e) => {
        if (e.target.closest('.drill')) {
          e.stopPropagation()
          selectSquad(i, true)
          return
        }
        selectSquad(selectedSquad === i && scope === 'squad' ? -1 : i, false)
      }
      card.ondblclick = () => selectSquad(i, true)
      listEl.append(card)
    })
    return
  }

  nav.hidden = false
  if (sidebarView === 'squad' && selectedSquad >= 0) {
    const list = members(selectedSquad)
    nav.innerHTML =
      '<button id="back-squads">' +
      icon('chevLeft') +
      'SQUADS</button><strong>' +
      esc(campaign ? sections[selectedSquad] : roles[selectedSquad].name) +
      '</strong><span>' +
      list.length +
      ' MEN</span>'
    nav.querySelector('#back-squads').onclick = () => {
      sidebarView = 'squads'
      renderSidebar()
    }
    if (!list.length) {
      listEl.innerHTML = '<div class="soldier-group-label">No soldiers assigned</div>'
      return
    }
    for (const m of list) listEl.append(soldierRow(m))
    return
  }

  // All soldiers across every squad
  nav.innerHTML =
    '<button id="back-squads">' +
    icon('chevLeft') +
    'SQUADS</button><strong>ALL SOLDIERS</strong><span>' +
    total +
    '</span>'
  nav.querySelector('#back-squads').onclick = () => {
    sidebarView = 'squads'
    renderSidebar()
  }
  roles.forEach((role, k) => {
    const list = members(k)
    if (!list.length) return
    const hdr = document.createElement('div')
    hdr.className = 'soldier-group-label'
    hdr.innerHTML =
      '<span>' +
      esc(campaign ? sections[k] : role.name) +
      ' · ' +
      list.length +
      '</span><button>SELECT</button>'
    hdr.querySelector('button').onclick = () => selectSquad(k, true)
    listEl.append(hdr)
    for (const m of list) listEl.append(soldierRow(m))
  })
}

// ---------------------------------------------------------------------------
// Contextual Sub-Bar & Inline Formation Picker
// ---------------------------------------------------------------------------
function renderSubBar() {
  if (selectedSquad < 0) {
    subBar.hidden = true
    formPop.hidden = true
    return
  }
  subBar.hidden = false
  subBar.innerHTML = ''
  const mem = scope === 'soldier' ? activeMember() : null
  const sqName = campaign ? sections[selectedSquad] : roles[selectedSquad].name

  const title = document.createElement('span')
  title.className = 'sb-target'
  title.textContent = mem ? memberCallsign(mem) : sqName + ' · ' + members(selectedSquad).length
  subBar.append(title)

  const addBtn = (label, opts = {}) => {
    const b = document.createElement('button')
    if (opts.cls) b.className = opts.cls
    b.innerHTML = (opts.ico ? icon(opts.ico) : '') + esc(label)
    if (opts.pressed !== undefined) b.setAttribute('aria-pressed', String(!!opts.pressed))
    if (opts.disabled) b.disabled = true
    if (opts.title) b.title = opts.title
    b.onclick = opts.onclick
    subBar.append(b)
    return b
  }

  // Scope switch: Soldier vs Squad
  if (mem) {
    addBtn('SOLDIER', {
      pressed: true,
      title: 'Ordering this soldier only',
      onclick: () => {
        scope = 'squad'
        draw()
      },
    })
  } else {
    addBtn('SQUAD', {
      pressed: true,
      title: 'Ordering entire squad — click to pick first soldier',
      onclick: () => {
        const first = members(selectedSquad)[0]
        if (first) selectSoldier(selectedSquad, first.key)
      },
    })
  }

  subBar.insertAdjacentHTML('beforeend', '<span class="sb-sep"></span>')

  // Key tactical modifiers
  if (mem) {
    addBtn(mem.order?.follow ? 'FOLLOWING' : 'FOLLOW', {
      ico: 'follow',
      cls: 'follow-btn',
      pressed: tool === 'follow' || !!mem.order?.follow,
      title: 'Tap another friendly soldier on the map to follow',
      onclick: () => {
        if (tool !== 'follow' && mem.order?.follow) {
          updateDirective(selectedSquad, selectedMember, (st) => delete st.order.follow)
          draw()
        } else {
          setTool('follow')
        }
      },
    })
    addBtn('WATCH', {
      ico: 'scope',
      cls: 'watch-btn',
      pressed: tool === 'watch' || !!mem.watch,
      title: 'Place overwatch post and drag the firing cone',
      onclick: () => setTool('watch'),
    })
    addBtn('FLANK', {
      ico: 'routes',
      pressed: mem.order?.action === 'flank',
      onclick: () => {
        updateDirective(selectedSquad, selectedMember, (st) => {
          delete st.order.follow
          delete st.watch
          st.order.action = 'flank'
          delete st.order.target
        })
        tool = null
        draw()
      },
    })
    addBtn('SUPPRESS', {
      ico: 'ammo',
      pressed: tool === 'suppress' || mem.order?.action === 'suppress',
      title: 'Lay suppressing fire toward a flag or ground sector',
      onclick: () => {
        updateDirective(selectedSquad, selectedMember, (st) => {
          delete st.order.follow
          st.order.action = 'suppress'
        })
        setTool('suppress')
      },
    })
    addBtn(mem.watch?.low || mem.order?.low ? 'LOW' : 'STAND', {
      ico: 'duck',
      pressed: !!(mem.watch?.low || mem.order?.low),
      title: 'Toggle crouch / take cover stance',
      onclick: () => {
        updateDirective(selectedSquad, selectedMember, (st) => {
          if (st.watch) st.watch.low = !st.watch.low
          else st.order.low = !st.order.low
        })
        draw()
      },
    })
    const wps = mem.order?.via?.length ?? 0
    if (wps > 0) {
      addBtn('UNDO WP (' + wps + '/' + maxSoldierWaypoints + ')', {
        onclick: () => {
          updateDirective(selectedSquad, selectedMember, (st) => {
            if (st.order.via?.length) {
              st.order.via.pop()
              if (!st.order.via.length) delete st.order.via
            }
          })
          draw()
        },
      })
    }
    if (campaign) {
      addBtn(campaign.lead === mem.key ? 'LEADING' : 'LEAD', {
        pressed: campaign.lead === mem.key,
        onclick: () => {
          campaign.lead = mem.key
          hub.save()
          draw()
        },
      })
      const secSel = document.createElement('select')
      secSel.setAttribute('aria-label', 'Assign section')
      sections.forEach((name, j) => secSel.add(new Option(name, j, j === selectedSquad, j === selectedSquad)))
      secSel.onchange = () => {
        const dest = Number(secSel.value)
        const cp = currentPlan(campaign)
        const taken = members(dest).length
        const existing = cp.posts[mem.key]
        cp.posts[mem.key] = {
          squad: dest,
          ...settle(orders[dest], ((taken % 6) - 2.5) * 1.8, 2 + Math.floor(taken / 6) * 2),
          ...(existing.watch ? { watch: existing.watch } : {}),
          ...(existing.order ? { order: existing.order } : {}),
        }
        hub.save()
        selectedSquad = dest
        draw()
      }
      subBar.append(secSel)
      addBtn('RSV', {
        title: 'Move to company reserve',
        onclick: () => {
          const cp = currentPlan(campaign)
          campaign.roster.find((v) => v.id === mem.key).reserve = true
          delete cp.posts[mem.key]
          cleanDanglingFollows()
          hub.save()
          selectedMember = null
          scope = 'squad'
          draw()
        },
      })
    }
    addBtn('DETAIL', {
      title: 'Open close-up 3D cover table',
      onclick: () => openArrange(selectedSquad),
    })
    addBtn('RESET', {
      cls: 'reset-btn',
      disabled: !hasCustomOrder(mem),
      title: 'Clear individual order and rejoin squad',
      onclick: () => {
        clearSoldierCustom(selectedSquad, selectedMember)
        tool = null
        draw()
      },
    })
  } else {
    // Squad scope modifiers
    const sq = orders[selectedSquad]
    addBtn('FLANK', {
      ico: 'routes',
      pressed: sq.tactic === 'Flank',
      onclick: () => {
        applySquadAction('flank')
        draw()
      },
    })
    addBtn('SUPPRESS', {
      ico: 'ammo',
      pressed: tool === 'suppress',
      onclick: () => setTool('suppress'),
    })
    addBtn('FORM', {
      pressed: formOpen,
      onclick: () => {
        formOpen = !formOpen
        renderFormPop()
      },
    })
    addBtn('DETAIL', {
      title: 'Open close-up 3D cover table',
      onclick: () => openArrange(selectedSquad),
    })
    addBtn('CLEAR MEN', {
      cls: 'reset-btn',
      title: 'Clear individual overrides so whole squad moves together',
      onclick: () => {
        applySquadAction('reset')
        tool = null
        draw()
      },
    })
  }
  addBtn('DONE', {
    onclick: () => selectSquad(-1),
  })
  renderFormPop()
}

function renderFormPop() {
  if (!formOpen || selectedSquad < 0) {
    formPop.hidden = true
    return
  }
  formPop.hidden = false
  formPop.innerHTML = '<div class="fp-row sp"></div><div class="fp-row sh"></div>'
  spacings.forEach((sp) => {
    const b = document.createElement('button')
    b.textContent = sp.name
    b.setAttribute('aria-pressed', String(formGap === sp.gap))
    b.onclick = () => {
      formGap = sp.gap
      renderFormPop()
    }
    formPop.querySelector('.sp').append(b)
  })
  for (const name of Object.keys(shapes)) {
    const b = document.createElement('button')
    b.textContent = name
    b.onclick = () => {
      const list = members(selectedSquad)
      formation(name, orders[selectedSquad], list.length, formGap).forEach((slot, i) => {
        const m = list[i]
        const followBoots = m.watch && distance(m.pos, m.watch) < 0.2
        const nextWatch = followBoots
          ? watchAt({ x: orders[selectedSquad].x + slot.dx, z: orders[selectedSquad].z + slot.dz }, m.watch.yaw, m.watch.low)
          : m.watch
        setMember(selectedSquad, m.key, slot.dx, slot.dz, nextWatch, m.order)
      })
      formOpen = false
      draw()
    }
    formPop.querySelector('.sh').append(b)
  }
}

// ---------------------------------------------------------------------------
// Follow/Heal target linking helpers (shared by figurines, callouts, sidebar)
// ---------------------------------------------------------------------------
function isFollowBlocked(fromMem, candMem) {
  if (!fromMem || !candMem) return true
  const everyone = allMembers()
  const myKey = followKey(fromMem)
  return wouldCycleFollow(myKey, followKey(candMem), (k) => {
    const mm = everyone.find((x) => followKey(x) === k)
    if (!mm?.order?.follow) return null
    const tt = followTargetMember(mm.order.follow)
    return tt ? followKey(tt) : null
  })
}
function tryPickLink(targetMem) {
  const mem = activeMember()
  if (!mem || (tool !== 'follow' && tool !== 'heal')) return false
  if (tool === 'follow') {
    if (isFollowBlocked(mem, targetMem)) return true
    updateDirective(mem.squad, mem.key, (st) => {
      st.order.follow = followSpecOf(targetMem)
      delete st.watch
      delete st.order.target
      delete st.order.via
    })
    tool = null
    draw()
    return true
  }
  if (tool === 'heal' && targetMem !== mem) {
    updateDirective(mem.squad, mem.key, (st) => {
      st.order.action = 'heal'
      st.order.follow = followSpecOf(targetMem)
      delete st.watch
      delete st.order.target
      delete st.order.via
    })
    tool = null
    draw()
    return true
  }
  return false
}

// ---------------------------------------------------------------------------
// Core Map Drawing (Pixel-space SVG Vectors, Overwatch Cones, Figurines, Callouts)
// ---------------------------------------------------------------------------
function arrowDefs() {
  const colors = [
    ['blue', '#4bb8ff'],
    ['amber', '#ffaf46'],
    ['orange', '#ff9b3d'],
    ['green', '#49d687'],
    ['cyan', '#45d9e8'],
    ['steel', '#8ec5e0'],
    ['coral', '#ff7866'],
    ['gold', '#ffd97d'],
  ]
  return (
    '<defs>' +
    colors
      .map(
        ([name, hex]) =>
          '<marker id="arr-' +
          name +
          '" viewBox="0 0 12 12" refX="8.5" refY="6" markerWidth="4.2" markerHeight="4.2" markerUnits="strokeWidth" orient="auto">' +
          '<path d="M 1 1.5 L 11 6 L 1 10.5 L 3.4 6 z" fill="' +
          hex +
          '"/></marker>',
      )
      .join('') +
    '</defs>'
  )
}
function markerKeyForTone(tone) {
  if (tone === '#ffaf46') return 'amber'
  if (tone === '#ff9b3d') return 'orange'
  if (tone === '#49d687') return 'green'
  if (tone === '#45d9e8') return 'cyan'
  if (tone === '#7ec8e3' || tone === '#8ec5e0') return 'steel'
  if (tone === '#ff7866') return 'coral'
  if (tone === '#ffd97d') return 'gold'
  return 'blue'
}
function pxCoord(p, mw, mh) {
  const [u, v] = toUV(p)
  return [u * mw, v * mh]
}
function polylineSVG(pts, tone, mw, mh, opts = {}) {
  if (pts.length < 2) return ''
  const coords = pts
    .map((p) => {
      const [x, y] = pxCoord(p, mw, mh)
      return x.toFixed(1) + ',' + y.toFixed(1)
    })
    .join(' ')
  const op = opts.opacity ?? 1
  const sw = opts.width ?? 3.6
  const dash = opts.dashed ? ' stroke-dasharray="' + (opts.dash ?? '11 7') + '"' : ''
  const flow = opts.flow ? ' route-flow' : ''
  const end = opts.arrow ? ' marker-end="url(#arr-' + markerKeyForTone(tone) + ')"' : ''
  return (
    '<g opacity="' +
    op +
    '"><polyline class="route-under" points="' +
    coords +
    '" stroke-width="' +
    (sw + 3.2).toFixed(1) +
    '"/>' +
    '<polyline class="route-line' +
    flow +
    '" points="' +
    coords +
    '" stroke="' +
    tone +
    '" stroke-width="' +
    sw.toFixed(1) +
    '"' +
    dash +
    end +
    '/></g>'
  )
}
function watchConeSVG(origin, watch, range, active, mw, mh, color = '#4bb8ff') {
  const halfAngle = Math.min(0.62, Math.acos(arcCos) * 0.62)
  const reach = clamp(range * 0.85, 22, 52)
  const pts = [origin]
  const steps = 16
  for (let i = 0; i <= steps; i++) {
    const a = watch.yaw + halfAngle * ((i / steps) * 2 - 1)
    pts.push({ x: origin.x + Math.sin(a) * reach, z: origin.z - Math.cos(a) * reach })
  }
  const poly = pts
    .map((p) => {
      const [x, y] = pxCoord(p, mw, mh)
      return x.toFixed(1) + ',' + y.toFixed(1)
    })
    .join(' ')
  const [ox, oy] = pxCoord(origin, mw, mh)
  const [lx, ly] = pxCoord(pts[1], mw, mh)
  const [mxp, myp] = pxCoord(
    { x: origin.x + Math.sin(watch.yaw) * (reach * 0.94), z: origin.z - Math.cos(watch.yaw) * (reach * 0.94) },
    mw,
    mh,
  )
  const [rx, ry] = pxCoord(pts.at(-1), mw, mh)
  const op = active ? 0.95 : 0.72
  const mk = markerKeyForTone(color)
  return (
    '<g opacity="' +
    op +
    '">' +
    '<polygon points="' +
    poly +
    '" fill="' +
    color +
    '30" stroke="' +
    color +
    'c8" stroke-width="1.8"/>' +
    '<line x1="' +
    ox.toFixed(1) +
    '" y1="' +
    oy.toFixed(1) +
    '" x2="' +
    lx.toFixed(1) +
    '" y2="' +
    ly.toFixed(1) +
    '" stroke="' +
    color +
    '" stroke-width="3.2" marker-end="url(#arr-' +
    mk +
    ')"/>' +
    '<line x1="' +
    ox.toFixed(1) +
    '" y1="' +
    oy.toFixed(1) +
    '" x2="' +
    mxp.toFixed(1) +
    '" y2="' +
    myp.toFixed(1) +
    '" stroke="#a8ecff" stroke-width="2.4" stroke-dasharray="9 6" marker-end="url(#arr-cyan)"/>' +
    '<line x1="' +
    ox.toFixed(1) +
    '" y1="' +
    oy.toFixed(1) +
    '" x2="' +
    rx.toFixed(1) +
    '" y2="' +
    ry.toFixed(1) +
    '" stroke="' +
    color +
    '" stroke-width="3.2" marker-end="url(#arr-' +
    mk +
    ')"/>' +
    '</g>'
  )
}

function draw() {
  renderSidebar()
  renderSubBar()
  drawOverlay()
}

function drawOverlay() {
  const mw = map.clientWidth || 1000
  const mh = map.clientHeight || 600
  pathsSvg.setAttribute('viewBox', '0 0 ' + mw + ' ' + mh)
  pathsSvg.removeAttribute('preserveAspectRatio')

  const mem = activeMember()
  const sq = selectedSquad >= 0 ? orders[selectedSquad] : null
  const activePos = mem
    ? mem.watch ?? mem.pos
    : sq?.tactic === 'Hold' && sq.via?.length
      ? sq.via.at(-1)
      : sq
  const activeRole = mem ? mem.role : selectedSquad
  const activeGun = mem ? mem.gun : undefined
  survey(inspecting, activePos, Math.max(0, activeRole), activeGun, !!drag?.moved)

  // Map header status text
  map.classList.toggle('editing', selectedSquad >= 0)
  map.classList.toggle('tool-follow', tool === 'follow')
  map.classList.toggle('tool-heal', tool === 'heal')
  map.classList.toggle('tool-attack', tool === 'attack')
  map.classList.toggle('tool-suppress', tool === 'suppress')
  map.classList.toggle('tool-retreat', tool === 'retreat')
  map.classList.toggle('tool-watch', tool === 'watch')
  map.classList.toggle('plotting', !!tool)

  if (tool === 'follow') {
    $('#sector').textContent = 'SELECT FRIENDLY SOLDIER'
    $('.location h2').textContent = 'SET FOLLOW TARGET'
  } else if (tool === 'move') {
    const cnt = mem ? mem.order?.via?.length ?? 0 : sq?.via?.length ?? 0
    const max = mem ? maxSoldierWaypoints : 2
    $('#sector').textContent = 'TAP MAP OR FLAG  ·  ' + cnt + ' / ' + max
    $('.location h2').textContent = 'PLOT MOVE ROUTE'
  } else if (tool === 'attack') {
    $('#sector').textContent = 'TAP FLAG, ENEMY OR GROUND'
    $('.location h2').textContent = 'SET ATTACK TARGET'
  } else if (tool === 'suppress') {
    $('#sector').textContent = 'TAP FLAG, ENEMY OR LANE'
    $('.location h2').textContent = 'SUPPRESSING FIRE'
  } else if (tool === 'defend') {
    $('#sector').textContent = 'TAP COVER POSITION'
    $('.location h2').textContent = 'DEFEND POSITION'
  } else if (tool === 'heal') {
    $('#sector').textContent = 'TAP ALLY, FLAG OR GROUND'
    $('.location h2').textContent = 'HEAL / MEDIC SUPPORT'
  } else if (tool === 'retreat') {
    $('#sector').textContent = 'TAP FALLBACK RALLY POINT'
    $('.location h2').textContent = 'SET RETREAT LINE'
  } else if (tool === 'watch') {
    $('#sector').textContent = 'TAP POST · DRAG CONE TO AIM'
    $('.location h2').textContent = 'OVERWATCH SECTOR'
  } else if (inspecting) {
    $('#sector').textContent = activePos
      ? 'FOG · ' + Math.round(recognition(Math.max(0, activeRole), 0, { walking: true })) + ' M'
      : 'BINOCULARS'
    $('.location h2').textContent = activePos ? 'RANGE · ' + roles[Math.max(0, activeRole)].range + ' M' : 'TERRAIN'
  } else {
    $('#sector').textContent = 'SECTOR 07'
    $('.location h2').textContent = 'BLACK RIDGE'
  }

  // Highlight active command bar button
  const activeBar = mem ? (tool ?? mem.order?.action ?? (mem.watch ? 'defend' : null)) : tool
  for (const b of document.querySelectorAll('#command-bar [data-order]')) {
    b.setAttribute('aria-pressed', String(b.dataset.order === activeBar))
  }

  // Position fixed objectives & enemy badges
  updateZoneLines()
  for (const [el, p] of fixedMarkers) place(el, p)
  const targetFlagName = mem
    ? mem.order?.flag ?? (mem.order?.action === 'defend' || mem.watch ? null : route(orders[mem.squad]).name)
    : sq && sq.tactic !== 'Hold'
      ? route(sq).name
      : null
  for (const el of document.querySelectorAll('[data-flag]')) {
    el.disabled = false
    el.classList.toggle('assigned', !!targetFlagName && el.dataset.flag === targetFlagName)
  }

  // Gather all soldiers & compute previews
  const everyone = allMembers()
  const squadPreviews = orders.map((o, k) => preview(o, roles[k].hold))
  const lines = [arrowDefs()]

  // Draw squad anchor diamond when whole squad is selected
  const dynNodes = []
  if (selectedSquad >= 0 && scope === 'squad' && !tool) {
    const anchor = document.createElement('button')
    anchor.className = 'squad-anchor'
    anchor.title = 'Drag to reposition whole squad'
    anchor.innerHTML = icon('people')
    place(anchor, orders[selectedSquad])
    anchor.onpointerdown = (e) => startDrag(e, { kind: 'squad', squad: selectedSquad })
    dynNodes.push(anchor)
  }

  // Keep track of which follow targets are referenced so we can visually clarify links
  const activeFollowTarget = mem?.order?.follow ? followTargetMember(mem.order.follow) : null
  const blockedFollow = new Set()
  if (tool === 'follow' && mem) {
    for (const cand of everyone) {
      if (isFollowBlocked(mem, cand)) blockedFollow.add(followKey(cand))
    }
  }

  // Draw squad-level routes (only for squads that have at least 1 soldier following the squad order)
  if (overview || selectedSquad >= 0) {
    orders.forEach((o, k) => {
      const list = members(k)
      const isFocusedSquad = selectedSquad === k
      if (!overview && !isFocusedSquad) return
      const followersOfSquad = list.filter((m) => !hasCustomOrder(m))
      if (!followersOfSquad.length) return
      const rep = followersOfSquad[0]
      const desc = describeOrder(rep, o, k)
      const active = isFocusedSquad && scope === 'squad'
      const dim = selectedSquad >= 0 && !isFocusedSquad ? 0.34 : 0.88
      const pts = squadPreviews[k]
      if (pts.length > 1) {
        lines.push(
          polylineSVG(pts, active ? '#ffd97d' : desc.tone, mw, mh, {
            opacity: active ? 1 : dim,
            width: active ? 4.4 : 3.4,
            dashed: o.tactic === 'Flank' || k === 2,
            flow: active,
            arrow: true,
          }),
        )
      }
    })
  }

  // Draw individual soldier figurines + individual custom routes/cones/tethers
  const smartCalloutCount = zoomLevel >= 2 ? 22 : 10
  const calloutCandidates = []

  for (const m of everyone) {
    const isSel = scope === 'soldier' && selectedSquad === m.squad && selectedMember === m.key
    const isHov = hovered?.squad === m.squad && hovered?.key === m.key
    const inSelSquad = selectedSquad === m.squad
    const isCustom = hasCustomOrder(m)
    const isSquadLead = m.idx === 0
    const desc = describeOrder(m, orders[m.squad], m.squad, (spec) => {
      const t = followTargetMember(spec)
      return t ? memberCallsign(t, true) : 'ALLY'
    })

    // Draw individual paths / cones / tethers
    if (isSel || isHov || overview || (inSelSquad && scope === 'squad')) {
      const pv = previewSoldierPath(
        m.pos,
        m,
        orders[m.squad],
        m.squad,
        squadPreviews[m.squad],
        (spec) => followTargetMember(spec)?.pos,
      )
      const alpha = isSel || isHov ? 1 : selectedSquad >= 0 && !inSelSquad ? 0.35 : 0.94

      if (pv.style === 'follow' && pv.points.length > 1) {
        lines.push(
          polylineSVG(pv.points, isSel ? '#ffd97d' : desc.tone, mw, mh, {
            opacity: alpha,
            width: isSel ? 3.8 : 2.9,
            dashed: true,
            dash: '8 6',
            flow: true,
            arrow: true,
          }),
        )
      } else if (pv.style === 'watch' && pv.watch) {
        const range = roles[m.role].range
        const coneColor = m.role === 3 || m.order?.action === 'defend' ? '#4bb8ff' : '#ffaf46'
        if (pv.points.length > 1) {
          lines.push(
            polylineSVG(pv.points, isSel ? '#ffd97d' : desc.tone, mw, mh, {
              opacity: alpha,
              width: 3.1,
              dashed: true,
              arrow: true,
            }),
          )
        }
        lines.push(watchConeSVG(pv.watch, pv.watch, range, isSel || isHov, mw, mh, isSel ? '#58c9ff' : coneColor))
        if (isSel && !tool) {
          const handleDist = clamp(roles[m.role].range * 0.56, 16, 30)
          const hp = {
            x: pv.watch.x + Math.sin(pv.watch.yaw) * handleDist,
            z: pv.watch.z - Math.cos(pv.watch.yaw) * handleDist,
          }
          const hbtn = document.createElement('button')
          hbtn.className = 'aim-handle'
          hbtn.title = 'Drag to rotate overwatch cone'
          hbtn.innerHTML = icon('scope')
          place(hbtn, hp)
          hbtn.onpointerdown = (e) => startDrag(e, { kind: 'aim', squad: m.squad, key: m.key, origin: pv.watch })
          dynNodes.push(hbtn)
        }
      } else if (pv.style === 'custom' && (pv.points.length > 1 || pv.suppressLine)) {
        if (pv.points.length > 1) {
          lines.push(
            polylineSVG(pv.points, isSel ? '#ffd97d' : desc.tone, mw, mh, {
              opacity: alpha,
              width: isSel ? 4.6 : 3.6,
              dashed: pv.kind === 'flank' || pv.kind === 'suppress' || pv.kind === 'retreat',
              flow: isSel || pv.kind === 'attack',
              arrow: pv.kind !== 'suppress',
            }),
          )
        }
        if (pv.kind === 'suppress') {
          const aimDest =
            m.order?.target ??
            route({ ...orders[m.squad], x: m.pos.x, z: m.pos.z, flag: m.order?.flag ?? orders[m.squad].flag })
          const from = pv.points.at(-1) ?? m.pos
          lines.push(
            polylineSVG([from, aimDest], isSel ? '#ffd97d' : '#ff9b3d', mw, mh, {
              opacity: alpha,
              width: isSel ? 4.1 : 3.1,
              dashed: true,
              dash: '10 7',
              flow: true,
              arrow: true,
            }),
          )
        }
      }

      // Heal radius preview ring for selected/hovered medic/heal unit
      if ((isSel || isHov) && (m.role === 4 || m.order?.action === 'heal')) {
        const end = pv.points.at(-1) ?? m.pos
        const [ex, ey] = pxCoord(end, mw, mh)
        const [ex2] = pxCoord({ x: end.x + 5, z: end.z }, mw, mh)
        const [, ey2] = pxCoord({ x: end.x, z: end.z + 5 }, mw, mh)
        lines.push(
          '<ellipse cx="' +
            ex.toFixed(1) +
            '" cy="' +
            ey.toFixed(1) +
            '" rx="' +
            Math.abs(ex2 - ex).toFixed(1) +
            '" ry="' +
            Math.abs(ey2 - ey).toFixed(1) +
            '" fill="#49d68722" stroke="#49d687c0" stroke-width="1.8" stroke-dasharray="7 5"/>',
        )
      }
      // Defend / retreat hold ring
      if ((isSel || isHov) && (m.order?.action === 'defend' || m.order?.action === 'retreat')) {
        const end = pv.points.at(-1) ?? m.pos
        const [ex, ey] = pxCoord(end, mw, mh)
        const [ex2] = pxCoord({ x: end.x + 3.2, z: end.z }, mw, mh)
        const [, ey2] = pxCoord({ x: end.x, z: end.z + 3.2 }, mw, mh)
        lines.push(
          '<ellipse cx="' +
            ex.toFixed(1) +
            '" cy="' +
            ey.toFixed(1) +
            '" rx="' +
            Math.abs(ex2 - ex).toFixed(1) +
            '" ry="' +
            Math.abs(ey2 - ey).toFixed(1) +
            '" fill="' +
            desc.tone +
            '1e" stroke="' +
            desc.tone +
            'b8" stroke-width="1.8"/>',
        )
      }
    }

    // Create interactive figurine button
    const btn = document.createElement('button')
    const major = isSel || isHov || isCustom || isSquadLead || activeFollowTarget === m
    btn.className =
      's-token' +
      (major ? '' : ' minor') +
      (isSel ? ' selected' : '') +
      (inSelSquad && scope === 'squad' ? ' in-squad' : '') +
      (campaign && campaign.lead === m.key ? ' lead-unit' : '')
    if (tool === 'follow' || tool === 'heal') {
      const blocked = tool === 'follow' && blockedFollow.has(followKey(m))
      btn.classList.add(blocked ? 'pick-blocked' : 'pick-valid')
    }
    btn.style.setProperty('--tone', desc.tone)
    btn.setAttribute('aria-label', memberCallsign(m) + ' — ' + desc.text)
    btn.title = memberCallsign(m) + ' · ' + desc.text
    btn.innerHTML =
      '<span class="ring"></span><span class="fig">' +
      figurine(m.role) +
      '</span>' +
      (m.order?.follow || m.watch || m.order?.action === 'heal'
        ? '<span class="pip">' + icon(desc.icon) + '</span>'
        : '')
    place(btn, m.pos)
    btn.onpointerdown = (e) => {
      e.stopPropagation()
      if (tryPickLink(m)) return
      startDrag(e, { kind: 'soldier', squad: m.squad, key: m.key })
    }
    btn.onmouseenter = () => {
      hovered = { squad: m.squad, key: m.key }
      if (!drag) drawOverlay()
    }
    btn.onmouseleave = () => {
      if (hovered?.squad === m.squad && hovered?.key === m.key) hovered = null
      if (!drag) drawOverlay()
    }
    dynNodes.push(btn)

    // Prioritize callout cards so the overview looks sharp & crisp like the mockup!
    if (labelMode !== 'off') {
      const priority = isSel ? 100 : isHov ? 95 : isCustom ? 60 + (m.watch ? 10 : 0) : isSquadLead ? 40 : 10
      if (labelMode === 'all' || isSel || isHov || isCustom || isSquadLead || (inSelSquad && zoomLevel >= 2.1)) {
        calloutCandidates.push({ m, desc, isSel, isHov, priority })
      }
    }
  }

  // Draggable waypoint nodes & destination pin for selected soldier or squad
  if (mem) {
    ;(mem.order?.via ?? []).forEach((wp, i) => {
      const n = document.createElement('button')
      n.className = 'wp-node'
      n.textContent = String(i + 1)
      n.title = 'Drag waypoint ' + (i + 1) + ' · Right-click or double-tap to remove'
      n.style.setProperty('--tone', '#ffd97d')
      place(n, wp)
      n.onpointerdown = (e) => startDrag(e, { kind: 'wp', squad: mem.squad, key: mem.key, index: i })
      n.oncontextmenu = (e) => {
        e.preventDefault()
        updateDirective(mem.squad, mem.key, (st) => {
          st.order.via?.splice(i, 1)
          if (!st.order.via?.length) delete st.order.via
        })
        draw()
      }
      n.ondblclick = () => {
        updateDirective(mem.squad, mem.key, (st) => {
          st.order.via?.splice(i, 1)
          if (!st.order.via?.length) delete st.order.via
        })
        draw()
      }
      dynNodes.push(n)
    })
    if (mem.order?.target) {
      const pin = document.createElement('button')
      pin.className = 'dest-pin'
      const d = describeOrder(mem, orders[mem.squad], mem.squad)
      pin.style.setProperty('--tone', d.tone)
      pin.title = 'Drag destination target'
      pin.innerHTML = icon(d.icon)
      place(pin, mem.order.target)
      pin.onpointerdown = (e) => startDrag(e, { kind: 'target', squad: mem.squad, key: mem.key })
      dynNodes.push(pin)
    }
  } else if (sq && scope === 'squad' && sq.via?.length) {
    sq.via.forEach((wp, i) => {
      const n = document.createElement('button')
      n.className = 'wp-node'
      n.textContent = String(i + 1)
      n.style.setProperty('--tone', '#ffaf46')
      place(n, wp)
      n.onpointerdown = (e) => startDrag(e, { kind: 'sqwp', squad: selectedSquad, index: i })
      n.oncontextmenu = (e) => {
        e.preventDefault()
        sq.via.splice(i, 1)
        if (!sq.via.length) delete sq.via
        draw()
      }
      dynNodes.push(n)
    })
  }

  // Render Callouts with exact-rect collision avoidance & minimum-overlap fallback
  const chosenCallouts =
    labelMode === 'all'
      ? calloutCandidates
      : calloutCandidates.sort((a, b) => b.priority - a.priority).slice(0, smartCalloutCount)
  const rectOf = (cx, cy, bw, bh) => ({ left: cx - bw * 0.5, right: cx + bw * 0.5, top: cy - bh, bottom: cy })
  const overlapArea = (a, b) => {
    const ox = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
    const oy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
    return ox * oy
  }
  const placedRects = []
  // Protect objective diamonds + site captions, ENEMY LINE, DEPLOYMENT ZONE, header, and toolbar
  for (const f of objectives) {
    const [fx, fy] = pxCoord(f, mw, mh)
    placedRects.push({ left: fx - 48, right: fx + 48, top: fy - 34, bottom: fy + 52 })
  }
  const enemyY = pixel(boardView, { x: boardView.x, z: -field.front })[1] * mh
  const homeY = pixel(boardView, { x: boardView.x, z: field.front })[1] * mh
  placedRects.push({ left: mw * 0.5 - 64, right: mw * 0.5 + 64, top: enemyY - 16, bottom: enemyY + 16 })
  placedRects.push({ left: mw * 0.095 - 68, right: mw * 0.095 + 68, top: homeY - 14, bottom: homeY + 14 })
  const maxBottom = selectedSquad >= 0 ? mh - 118 : mh - 68

  const calloutNodes = []
  const offsets = [
    [0, -40],
    [82, -40],
    [-82, -40],
    [0, -86],
    [98, -86],
    [-98, -86],
    [156, -40],
    [-156, -40],
    [0, -132],
    [116, -132],
    [-116, -132],
    [164, -86],
    [-164, -86],
    [0, 34],
    [110, 6],
    [-110, 6],
    [0, -176],
    [180, 6],
    [-180, 6],
  ]
  for (const item of chosenCallouts) {
    const [sx, sy] = pxCoord(item.m.pos, mw, mh)
    if (sx < 14 || sx > mw - 14 || sy < 28 || sy > maxBottom + 42) continue
    const nameStr = memberCallsign(item.m)
    const subStr = '→ ' + item.desc.text
    const bw = clamp(Math.max(nameStr.length, subStr.length) * 6.4 + 44, 118, 186)
    const bh = 38
    let cx = clamp(sx, bw * 0.5 + 8, mw - bw * 0.5 - 8)
    let cy = clamp(sy - 40, bh + 62, maxBottom)
    let bestScore = Infinity
    for (const [ox, oy] of offsets) {
      const tx = clamp(sx + ox, bw * 0.5 + 8, mw - bw * 0.5 - 8)
      const ty = clamp(sy + oy, bh + 62, maxBottom)
      const cand = rectOf(tx, ty, bw + 6, bh + 6)
      let area = 0
      for (const b of placedRects) area += overlapArea(cand, b)
      const distPen = Math.hypot(tx - sx, ty - (sy - 40)) * 0.08
      const score = area * 10 + distPen
      if (area === 0) {
        cx = tx
        cy = ty
        bestScore = 0
        break
      }
      if (score < bestScore) {
        bestScore = score
        cx = tx
        cy = ty
      }
    }
    placedRects.push(rectOf(cx, cy, bw + 6, bh + 6))
    // Crisp hairline leader linking callout card to its figurine
    if (Math.hypot(cx - sx, cy - (sy - 26)) > 20) {
      lines.push(
        '<line x1="' +
          sx.toFixed(1) +
          '" y1="' +
          (sy - 16).toFixed(1) +
          '" x2="' +
          cx.toFixed(1) +
          '" y2="' +
          (cy - 6).toFixed(1) +
          '" stroke="' +
          (item.isSel ? '#ffaf46dd' : item.desc.tone + 'b0') +
          '" stroke-width="1.35" stroke-dasharray="3.5 3.5"/>',
      )
    }
    const card = document.createElement('button')
    card.className = 'callout' + (item.isSel ? ' selected' : '')
    card.style.left = (cx / mw) * 100 + '%'
    card.style.top = (cy / mh) * 100 + '%'
    card.style.setProperty('--tone', item.desc.tone)
    card.innerHTML =
      '<span class="c-ico">' +
      icon(item.desc.icon) +
      '</span><span class="c-txt"><strong>' +
      esc(nameStr) +
      '</strong><small>' +
      esc(subStr) +
      '</small></span>'
    card.onclick = (e) => {
      e.stopPropagation()
      if (tryPickLink(item.m)) return
      selectSoldier(item.m.squad, item.m.key)
    }
    calloutNodes.push(card)
  }

  pathsSvg.innerHTML = lines.join('')
  dynamicLayer.replaceChildren(...dynNodes)
  calloutsLayer.replaceChildren(...calloutNodes)
  if (campaign) lottery()
}

// ---------------------------------------------------------------------------
// Unified Dragging & Map Tap Handler
// ---------------------------------------------------------------------------
function startDrag(e, info) {
  e.stopPropagation()
  if (drag) return
  if (info.kind === 'soldier') {
    selectSoldier(info.squad, info.key)
  }
  drag = {
    ...info,
    id: e.pointerId,
    sx: e.clientX,
    sy: e.clientY,
    startView: { x: boardView.x, z: boardView.z },
    moved: false,
  }
  map.setPointerCapture(e.pointerId)
}

map.onpointerdown = (e) => {
  if (e.target.closest('button') || e.target.closest('#sub-bar') || e.target.closest('#form-pop') || e.target.closest('footer') || e.target.closest('.tools') || e.target.closest('.zoom-bar'))
    return
  if (e.button === 1 || e.button === 2) {
    startDrag(e, { kind: 'pan' })
    return
  }
  // If a tool is armed, tapping empty ground applies the active tactical order!
  if (tool && ensureActiveSelection()) {
    const pt = mapPoint(e)
    move(pt, 0, 0)
    if (scope === 'soldier' && selectedMember !== null) {
      if (tool === 'move') {
        updateDirective(selectedSquad, selectedMember, (st) => {
          delete st.order.follow
          delete st.watch
          st.order.action = st.order.action === 'flank' ? 'flank' : 'move'
          const via = (st.order.via ??= [])
          if (via.length < maxSoldierWaypoints) via.push(pt)
          else via[via.length - 1] = pt
          if (via.length >= maxSoldierWaypoints) tool = null
        })
      } else if (tool === 'attack') {
        updateDirective(selectedSquad, selectedMember, (st) => {
          delete st.order.follow
          delete st.watch
          st.order.action = 'attack'
          st.order.target = pt
          delete st.order.flag
        })
        tool = null
      } else if (tool === 'suppress') {
        updateDirective(selectedSquad, selectedMember, (st) => {
          delete st.order.follow
          st.order.action = 'suppress'
          st.order.target = pt
        })
        tool = null
      } else if (tool === 'defend') {
        updateDirective(selectedSquad, selectedMember, (st) => {
          delete st.order.follow
          delete st.watch
          st.order.action = 'defend'
          st.order.target = pt
          st.order.low = true
        })
        tool = null
      } else if (tool === 'heal') {
        updateDirective(selectedSquad, selectedMember, (st) => {
          delete st.order.follow
          delete st.watch
          st.order.action = 'heal'
          st.order.target = pt
        })
        tool = null
      } else if (tool === 'retreat') {
        updateDirective(selectedSquad, selectedMember, (st) => {
          delete st.order.follow
          delete st.watch
          st.order.action = 'retreat'
          st.order.target = pt
          st.order.low = true
        })
        tool = null
      } else if (tool === 'watch') {
        updateDirective(selectedSquad, selectedMember, (st, m) => {
          delete st.order.follow
          const cur = st.watch ?? m.pos
          if (!st.watch) st.watch = watchAt(pt, 0, true)
          else if (distance(cur, pt) > 0.6) st.watch = watchAt(pt, st.watch.yaw, !!st.watch.low)
        })
        tool = null
      }
      draw()
      return
    }
    // Squad scope map tap
    if (tool === 'move') {
      const sq = orders[selectedSquad]
      sq.tactic = 'Advance'
      const via = (sq.via ??= [])
      if (via.length < 2) via.push(pt)
      if (via.length >= 2) tool = null
    } else {
      applySquadAction(tool, { point: pt })
      tool = null
    }
    draw()
    return
  }
  // No tool armed -> drag to pan if zoomed, otherwise deselect on clean click
  startDrag(e, { kind: 'pan' })
}
map.oncontextmenu = (e) => e.preventDefault()

map.onpointermove = (e) => {
  if (!drag || drag.id !== e.pointerId) return
  const dx = e.clientX - drag.sx
  const dy = e.clientY - drag.sy
  if (!drag.moved && Math.hypot(dx, dy) > 4) drag.moved = true
  if (!drag.moved) return

  if (drag.kind === 'pan') {
    if (zoomLevel <= 1) return
    const shiftX = (dx * boardView.w) / map.clientWidth
    const shiftZ = (dy * boardView.h) / map.clientHeight
    boardView.x = drag.startView.x - shiftX
    boardView.z = drag.startView.z - shiftZ
    boundView()
    const apply = 'translate(' + (dx * 0.6) + 'px,' + (dy * 0.6) + 'px)'
    $('#model').style.transform = apply
    updateZoneLines()
    drawOverlay()
    return
  }
  if (drag.kind === 'soldier') {
    const pt = mapPoint(e, field.front)
    move(pt, 0, 0)
    pt.z = clamp(pt.z, field.front, field.rear)
    const sq = orders[drag.squad]
    const off = settle(sq, pt.x - sq.x, pt.z - sq.z)
    const m = findMember(drag.squad, drag.key)
    const followBoots = m.watch && distance(m.pos, m.watch) < 0.25
    const nextWatch = followBoots
      ? watchAt({ x: sq.x + off.dx, z: sq.z + off.dz }, m.watch.yaw, m.watch.low)
      : m.watch
    setMember(drag.squad, drag.key, off.dx, off.dz, nextWatch, m.order)
    drawOverlay()
  } else if (drag.kind === 'squad') {
    const pt = mapPoint(e, field.front)
    move(pt, 0, 0)
    pt.z = clamp(pt.z, field.front, field.rear)
    orders[drag.squad].x = pt.x
    orders[drag.squad].z = pt.z
    hold(drag.squad)
    drawOverlay()
  } else if (drag.kind === 'wp') {
    const pt = mapPoint(e)
    move(pt, 0, 0)
    updateDirective(drag.squad, drag.key, (st) => {
      if (st.order.via?.[drag.index]) st.order.via[drag.index] = pt
    })
    drawOverlay()
  } else if (drag.kind === 'sqwp') {
    const pt = mapPoint(e)
    move(pt, 0, 0)
    if (orders[drag.squad].via?.[drag.index]) orders[drag.squad].via[drag.index] = pt
    drawOverlay()
  } else if (drag.kind === 'target') {
    const pt = mapPoint(e)
    move(pt, 0, 0)
    updateDirective(drag.squad, drag.key, (st) => {
      st.order.target = pt
    })
    drawOverlay()
  } else if (drag.kind === 'aim') {
    const pt = mapPoint(e)
    if (distance(drag.origin, pt) > 0.5) {
      const yaw = Math.atan2(pt.x - drag.origin.x, drag.origin.z - pt.z)
      updateDirective(drag.squad, drag.key, (st) => {
        st.watch = watchAt(drag.origin, yaw, !!st.watch?.low)
      })
      drawOverlay()
    }
  }
}

map.onlostpointercapture = () => {
  if (!drag) return
  const finished = drag
  drag = null
  $('#model').style.transform = ''
  if (finished.kind === 'pan') {
    if (!finished.moved) {
      if (!tool && selectedSquad >= 0) selectSquad(-1)
    } else if (zoomLevel > 1) {
      renderBoard(true)
    }
  } else {
    draw()
  }
}

// ---------------------------------------------------------------------------
// Close-up 3D cover plate modal (kept intact for millimeter inspection!)
// ---------------------------------------------------------------------------
const tones = ['#79d7ff', '#ffcf7a', '#ff9a7a', '#b9f08a', '#e9f1f5']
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
      detail: fullDetail(m),
    }))
  const others = []
  orders.forEach((_, j) => {
    if (j !== k) for (const m of members(j)) others.push(m.pos)
  })
  if (!table) renderBoard(true)
  if (!table) return
  const opts = {
    table,
    title: (campaign ? sections[k] : roles[k].name).toUpperCase() + '   /   COVER TABLE',
    anchor: orders[k],
    members: list(),
    others,
    set: (key, dx, dz, watch) => {
      const existing = findMember(k, key)
      setMember(k, key, dx, dz, watch, existing?.order)
    },
  }
  arrange(modal, opts)
  modal.addEventListener('close', () => renderBoard(true), { once: true })
}

// ---------------------------------------------------------------------------
// Battle Plans Modal (saves & loads full individual soldier directives!)
// ---------------------------------------------------------------------------
function adopt(next) {
  orders.splice(0, orders.length, ...next)
}
$('#plans').onclick = () => {
  modal.innerHTML =
    '<label>BLACK RIDGE / 144 × 132 M</label><h2>BATTLE PLANS</h2><p>' +
    'Pick a ready-made opening plan, or save your current layout along with each soldier’s routes and watch arcs.</p>'
  for (const f of formations) {
    const b = document.createElement('button')
    b.className = 'formation'
    b.innerHTML = '<strong>' + f.name + '</strong><span>' + f.detail + '</span>'
    b.onclick = () => {
      const fresh = f.orders(perSide)
      if (campaign) {
        // Apply squad orders & copy slot positions/orders by index onto fit deployed soldiers
        orders.forEach((o, k) => {
          const src = fresh[k]
          Object.assign(o, { x: src.x, z: src.z, flag: src.flag, tactic: src.tactic, via: src.via })
          members(k).forEach((m, i) => {
            const sl = src.slots?.[i]
            if (sl) {
              const ord = sl.order && !sl.order.follow ? sl.order : undefined
              setMember(k, m.key, sl.dx ?? m.dx, sl.dz ?? m.dz, sl.watch, ord)
            } else {
              setMember(k, m.key, m.dx, m.dz, undefined, undefined)
            }
          })
          hold(k)
        })
        hub.save()
      } else {
        adopt(fresh)
        for (let k = 0; k < orders.length; k++) hold(k)
      }
      overview = true
      $('#routes').setAttribute('aria-pressed', 'true')
      selectSquad(-1)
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
      esc(saved.name) +
      '</strong><span>' +
      saved.orders
        .map((o) => (o.tactic === 'Hold' ? 'Hold' : (o.tactic ?? 'Advance') + (o.flag ? ' ' + o.flag : '')))
        .join(' · ') +
      '</span>'
    b.onclick = () => {
      adopt(JSON.parse(JSON.stringify(saved.orders)))
      orders.forEach((_, k) => {
        const shape = saved.shapes?.[k] ?? []
        members(k).forEach((m, i) => {
          if (shape[i]) {
            const ord = campaign && shape[i].order?.follow?.squad !== undefined ? undefined : shape[i].order
            setMember(k, m.key, shape[i].dx, shape[i].dz, shape[i].watch, ord)
          }
        })
        hold(k)
      })
      selectSquad(-1)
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
      orders.map((_, k) =>
        members(k).map(({ dx, dz, watch, order }) => ({
          dx,
          dz,
          ...(watch ? { watch } : {}),
          ...(order ? { order } : {}),
        })),
      ),
    )
    $('#plans').onclick()
  }
  $('#cancel').onclick = () => modal.close()
  if (!modal.open) modal.showModal()
}

// ---------------------------------------------------------------------------
// Campaign Hub & Mode Switching
// ---------------------------------------------------------------------------
const hub = campaignHub({
  modal,
  onDeploy(c) {
    if (!campaign) skirmish = orders
    campaign = c
    orders = currentPlan(c).orders
    showScreen('plan')
    mode()
  },
  onLeave: leaveCampaign,
  onHome() {
    showScreen('front')
  },
})
function leaveCampaign() {
  if (campaign) orders = skirmish ?? defaultSkirmishPlan(perSide)
  campaign = null
  showScreen('plan')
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
  sidebarView = 'squads'
  selectSquad(-1)
}
function lottery() {
  const lead = campaign && leader()
  $('.lottery').lastChild.textContent = !campaign
    ? 'Starts as a random soldier on the line'
    : lead
      ? 'Leading ' + ranks[lead.rank].short + ' ' + lead.name
      : 'No fit soldiers assigned'
}
function leader() {
  const ready = deployed(campaign)
  return ready.find((v) => v.id === campaign.lead) ?? [...ready].sort((a, b) => b.rank - a.rank || b.xp - a.xp)[0]
}
for (const b of document.querySelectorAll('[data-mode]')) {
  b.onclick = () => {
    if (b.dataset.mode === 'campaign') hub.open()
    else leaveCampaign()
  }
}
$('#company').onclick = () => hub.open()

// ---------------------------------------------------------------------------
// AAA Front Landing Screen (Classical / Zombie) & Screen Router
// ---------------------------------------------------------------------------
const stageEl = $('#stage'),
  frontEl = $('#front'),
  zombieEl = $('#zombie'),
  planEl = $('#plan')
const backdrop = createMenuBackdrop($('#front-fx'))

let activeScreen = 'front' // 'front' | 'zombie' | 'plan'
let frontSelection = 'classical' // 'classical' | 'zombie'

function setFrontMode(next) {
  frontSelection = next === 'zombie' ? 'zombie' : 'classical'
  frontEl.classList.toggle('is-zombie', frontSelection === 'zombie')
  for (const btn of document.querySelectorAll('[data-front-mode]')) {
    btn.setAttribute('aria-current', String(btn.dataset.frontMode === frontSelection))
  }
  $('#front-enter-label').textContent = frontSelection === 'zombie' ? 'OPEN ZOMBIE' : 'ENTER CLASSICAL'
  $('#front-cue b').textContent =
    frontSelection === 'zombie' ? 'MILL CELLAR · LIGHTS FAILING' : 'BLACK RIDGE · ARTILLERY ACTIVE'
  backdrop.setMode(frontSelection, activeScreen === 'zombie')
}

function showScreen(next) {
  activeScreen = next
  const onStage = next === 'front' || next === 'zombie'
  stageEl.hidden = !onStage
  frontEl.hidden = next !== 'front'
  zombieEl.hidden = next !== 'zombie'
  planEl.hidden = next !== 'plan'
  if (next !== 'plan') $('#hub').hidden = true

  if (onStage) {
    backdrop.setMode(next === 'zombie' ? 'zombie' : frontSelection, next === 'zombie')
    backdrop.start()
  } else {
    backdrop.stop()
    applyZoomView()
    draw()
    requestAnimationFrame(() => {
      if (!$('#plan').hidden) renderBoard(true)
    })
  }
}

function openSelectedFrontMode() {
  showScreen(frontSelection === 'zombie' ? 'zombie' : 'plan')
}

for (const btn of document.querySelectorAll('[data-front-mode]')) {
  btn.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'mouse' || e.pointerType === 'pen') {
      setFrontMode(btn.dataset.frontMode)
    }
  })
  btn.addEventListener('focus', () => {
    setFrontMode(btn.dataset.frontMode)
  })
  btn.addEventListener('click', (e) => {
    const target = btn.dataset.frontMode
    const coarse = e.pointerType === 'touch' || (e.detail > 0 && matchMedia('(pointer:coarse)').matches)
    if (coarse && target !== frontSelection) {
      // On touch screens, first tap previews the live background scene; second tap (or CTA) enters
      setFrontMode(target)
      return
    }
    setFrontMode(target)
    openSelectedFrontMode()
  })
}

$('#front-enter').onclick = openSelectedFrontMode
$('#plan-back').onclick = () => {
  selectSquad(-1)
  setFrontMode('classical')
  showScreen('front')
}
$('#zombie-back').onclick = () => {
  setFrontMode('zombie')
  showScreen('front')
}
$('#zombie-return').onclick = () => {
  setFrontMode('zombie')
  showScreen('front')
}
$('#zombie-to-classical').onclick = () => {
  setFrontMode('classical')
  showScreen('plan')
}
$('#zombie-breaker').onclick = () => {
  backdrop.surgeLights()
}

function openBenchmark() {
  const origin = activeScreen
  benchmark({
    onStart() {
      stageEl.hidden = true
      frontEl.hidden = true
      zombieEl.hidden = true
      planEl.hidden = true
      backdrop.stop()
    },
    onRestore() {
      showScreen(origin)
    },
  })
}
$('#benchmark').onclick = openBenchmark
$('#front-benchmark').onclick = openBenchmark

window.addEventListener('keydown', (e) => {
  if (modal.open || !$('#live').hidden || !$('#hub').hidden) return
  if (activeScreen === 'front') {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 's' || e.key === 'W' || e.key === 'S') {
      e.preventDefault()
      setFrontMode(frontSelection === 'classical' ? 'zombie' : 'classical')
    } else if (e.key === 'Enter' || e.key === ' ') {
      if (document.activeElement?.closest('.front-utils')) return
      e.preventDefault()
      openSelectedFrontMode()
    }
  } else if (activeScreen === 'zombie' && e.key === 'Escape') {
    e.preventDefault()
    setFrontMode('zombie')
    showScreen('front')
  }
})

// Initial boot onto the Classical / Zombie front screen
setFrontMode('classical')
showScreen('front')
window.addEventListener('resize', () => {
  if (!$('#plan').hidden) {
    applyZoomView()
    renderBoard()
  }
})

$('#start').onclick = () => {
  selectSquad(-1)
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

// ---------------------------------------------------------------------------
// LAN Co-op support (preserved intact)
// ---------------------------------------------------------------------------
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
