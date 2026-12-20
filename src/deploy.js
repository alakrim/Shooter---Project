// Close-up deployment: place every soldier of a squad by hand on a terrain
// plate of the ground around them, or lay them out in a drill formation.
// Offsets are metres from the squad's marker; the enemy is up the page.
import { field, objectives, move, pathTo, distance } from './navigation.js'
import { pixel, groundPoint, shade, mapTilt } from './recon.js'
import { clamp } from './battle.js'
import { watchAt } from './watch.js'

export const spacings = [
  { name: 'Tight', gap: 1.3 },
  { name: 'Normal', gap: 2 },
  { name: 'Wide', gap: 3.4 },
]
const centred = (i, n) => i - (n - 1) / 2
export const shapes = {
  Line: (i, n, g) => ({ dx: centred(i, n) * g, dz: 0 }),
  Skirmish: (i, n, g) => ({ dx: centred(i, n) * g * 1.7, dz: (i % 2) * g * 0.9 }),
  Wedge: (i, n, g) => {
    const k = Math.ceil(i / 2)
    return { dx: (i % 2 ? -1 : 1) * k * g * 0.9, dz: k * g * 0.75 }
  },
  Column: (i, n, g) => ({ dx: ((i % 2) - 0.5) * g * 0.8, dz: Math.floor(i / 2) * g }),
  Echelon: (i, n, g) => ({ dx: centred(i, n) * g, dz: centred(i, n) * g * 0.6 }),
  Pairs: (i, n, g) => {
    const pairs = Math.ceil(n / 2)
    return { dx: centred(Math.floor(i / 2), pairs) * g * 2.6 + (i % 2) * g * 0.6, dz: (i % 2) * g * 0.45 }
  },
  Ring: (i, n, g) => {
    if (n === 1) return { dx: 0, dz: 0 }
    const r = Math.max(g, (n * g) / (2 * Math.PI)),
      a = (i / n) * Math.PI * 2
    return { dx: Math.sin(a) * r, dz: -Math.cos(a) * r }
  },
}
// Keep every soldier inside the deployment zone and out of solid cover.
export function settle(anchor, dx, dz) {
  const p = {
    x: clamp(anchor.x + dx, -field.deployX, field.deployX),
    z: clamp(anchor.z + dz, field.front, field.rear),
  }
  move(p, 0, 0)
  p.x = clamp(p.x, -field.deployX, field.deployX)
  p.z = clamp(p.z, field.front, field.rear)
  return { dx: round(p.x - anchor.x), dz: round(p.z - anchor.z) }
}
const round = (v) => Math.round(v * 100) / 100
export function formation(name, anchor, count, gap) {
  return Array.from({ length: count }, (_, i) => {
    const o = shapes[name](i, count, gap)
    return settle(anchor, o.dx, o.dz)
  })
}

// Saved battle plans, stored on the device.
const key = 'ashline.plans.v1'
export function savedPlans() {
  try {
    const list = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(list) ? list.filter((p) => p?.name && Array.isArray(p.orders)) : []
  } catch {
    return []
  }
}
export function savePlan(name, orders, shapes) {
  const list = savedPlans().filter((p) => p.name !== name)
  const clean = orders.map(({ x, z, tactic, flag, via }) => ({ x, z, tactic, flag, via }))
  const cleanShapes = shapes?.map((sq) =>
    sq.map(({ dx, dz, watch, order }) => ({
      dx,
      dz,
      ...(watch ? { watch } : {}),
      ...(order ? { order } : {}),
    })),
  )
  list.unshift({ name, orders: JSON.parse(JSON.stringify(clean)), shapes: cleanShapes })
  localStorage.setItem(key, JSON.stringify(list.slice(0, 12)))
}
export function deletePlan(name) {
  localStorage.setItem(key, JSON.stringify(savedPlans().filter((p) => p.name !== name)))
}

// Orthographic planning table. A post is a world position, independent of
// the squad marker. A post on the soldier's boots follows edits to his spawn.
export const zooms = [
  ['Detail', 15],
  ['Squad', 31],
  ['Front', 80],
  ['Field', 158],
]
const hints = {
  Place: 'Tap to deploy  ·  Drag a soldier to adjust',
  Post: 'Tap to set a guard post  ·  Overrides squad route',
  Face: 'Tap a direction to watch  ·  Holds this post',
}
export function arrange(modal, opts) {
  const { anchor } = opts
  let chosen = opts.members[0],
    mode = 'Place',
    zoom = 1,
    gap = 2,
    vision = true
  let drag,
    frame,
    view,
    tilesDirty = true
  const spawn = (m) => ({ x: anchor.x + m.dx, z: anchor.z + m.dz })
  const vantage = (m) => m.watch ?? spawn(m)
  modal.classList.add('arrange')
  modal.innerHTML = `
 <div class="plate">
   <div class="relief"><canvas class="ground"></canvas><canvas class="lanes"></canvas><div class="tokens"></div></div>
   <div class="scale"></div><div class="north">▲ NORTH</div>
   <div class="key"><b>Clear</b><b>Fog</b><b>Blind</b></div>
   <div class="prompt"></div>
 </div>
 <div class="controls">
   <div class="confirm"><label></label><button class="primary">DONE</button></div>
   <div class="roster-pick"></div>
   <p class="who"></p>
   <div class="action"></div>
   <div class="stance"><button class="low">Crouch</button><button class="rejoin">Rejoin squad</button></div>
   <div class="brief"></div>
   <div class="optics"><button class="vision">Sight lines</button><button class="pitch">3D</button><button class="centre">Centre</button></div>
   <div class="zoom"></div>
   <div class="extra"></div>
   <h3>Formation</h3><div class="spacing"></div><div class="shapes"></div>
 </div>`
  const find = (s) => modal.querySelector(s)
  const board = find('.plate'),
    relief = find('.relief'),
    base = find('.ground'),
    overlay = find('.lanes'),
    ctx = overlay.getContext('2d')
  const pressed = (el, state) => el.setAttribute('aria-pressed', String(state))
  find('label').textContent = opts.title
  function button(row, label, click) {
    const b = document.createElement('button')
    b.textContent = label
    b.onclick = click
    find(row).append(b)
    return b
  }
  function rowState(selector, current) {
    Array.from(find(selector).children).forEach((el, i) => pressed(el, current === i))
  }
  function focus() {
    const tilt = view?.tilt ?? mapTilt
    const aspect = base.width / (base.height * Math.hypot(1, tilt))
    const site = chosen ? (mode === 'Place' ? spawn(chosen) : vantage(chosen)) : anchor
    const w = Math.min(
      168,
      Math.max(zooms[zoom][1], zoom === 3 ? 137 * aspect : zoom === 2 ? 65 * aspect : 0),
    )
    const h = Math.min(154, Math.max(w / aspect, zoom === 3 ? 142 : 0))
    view = { x: site.x, z: site.z - h * (mode === 'Place' ? 0.06 : 0.12), w, h, tilt }
    if (zoom === 3) {
      view.x = view.z = 0
    }
    if (zoom === 2) view.z = clamp(site.z - 15, -26, 19)
    bound()
    tilesDirty = true
  }
  function bound() {
    view.x = clamp(view.x, (view.w - field.width) * 0.5, (field.width - view.w) * 0.5)
    view.z = clamp(view.z, (view.h - field.depth) * 0.5, (field.depth - view.h) * 0.5)
  }
  function fit() {
    const ratio = Math.min(1.65, 1280 / board.clientWidth, 850 / board.clientHeight)
    base.width = overlay.width = Math.round(board.clientWidth * ratio)
    base.height = overlay.height = Math.round(board.clientHeight * ratio)
    focus()
    paint()
  }
  const at = (p) => {
    const [u, v] = pixel(view, p)
    return [u * base.width, v * base.height]
  }
  function poly(points, color, dash = []) {
    ctx.beginPath()
    ctx.strokeStyle = color
    ctx.setLineDash(dash)
    ctx.lineWidth = 2.2
    for (const p of points) ctx.lineTo(...at(p))
    ctx.stroke()
    ctx.setLineDash([])
  }
  function border() {
    const front = [],
      rear = []
    for (let x = -field.deployX; x <= field.deployX; x += 1) {
      front.push({ x, z: field.front })
      rear.push({ x, z: field.rear })
    }
    const edge = [...front, ...rear.reverse(), front[0]]
    poly(edge, '#8bd6ffb5', [10, 9])
    if (mode === 'Place') {
      ctx.rect(0, 0, base.width, base.height)
      ctx.fillStyle = '#030d1859'
      ctx.fill('evenodd')
    }
  }
  function update() {
    const order = chosen?.watch
    rowState('.action', Object.keys(hints).indexOf(mode))
    rowState('.zoom', zoom)
    pressed(find('.low'), !!order?.low)
    pressed(find('.vision'), vision)
    pressed(find('.pitch'), !!view.tilt)
    find('.low').textContent = order?.low ? 'Crouched' : 'Crouch'
    find('.low').disabled = !chosen
    find('.rejoin').disabled = !order
    find('.key').hidden = !vision || !chosen
    find('.low').title = order ? 'Toggle guard stance' : 'Assign a crouched guard at this position'
    find('.prompt').textContent = chosen ? hints[mode] + '   /   Drag ground to pan' : 'Empty squad'
    find('.brief').textContent = !chosen
      ? ''
      : order
        ? 'Guard  ·  ' +
          Math.round(distance(spawn(chosen), order)) +
          ' m  /  ' +
          String(Math.round((order.yaw * 180) / Math.PI + 360) % 360).padStart(3, '0') +
          '°  /  ' +
          (order.low ? 'low' : 'standing')
        : 'Following squad  /  ' + (anchor.tactic || 'Advance')
    find('.tokens').classList.toggle('editable', mode === 'Place')
  }
  function position(el, point) {
    const [u, v] = pixel(view, point)
    el.style.left = u * 100 + '%'
    el.style.top = v * 100 + '%'
  }
  function token(m) {
    const b = document.createElement('button')
    b.className = 'token' + (m === chosen ? ' chosen' : '')
    b.dataset.member = opts.members.indexOf(m)
    b.setAttribute('aria-label', 'Select soldier ' + m.label)
    b.style.setProperty('--tone', m.tone)
    b.textContent = m.label
    position(b, spawn(m))
    return b
  }
  function paint() {
    if (!modal.open) return
    const w = base.width,
      h = base.height
    if (tilesDirty && !drag) {
      const minis = opts.members.map((m) => ({
        ...m,
        ...spawn(m),
        yaw: m.watch?.yaw,
        low: m.watch?.low && distance(spawn(m), m.watch) < 0.55,
      }))
      for (const m of opts.members)
        if (m.watch && distance(spawn(m), m.watch) > 0.55) minis.push({ ...m, ...m.watch })
      opts.table(base, view, minis)
      tilesDirty = false
    }
    ctx.clearRect(0, 0, w, h)
    if (vision && chosen) {
      const result = shade(ctx, view, vantage(chosen), chosen.role, chosen.gun, !!drag)
      find('.key b').textContent = 'Clear · ' + Math.round(result.mist) + ' m'
      find('.key b:nth-child(2)').textContent = 'Fog · ' + result.range + ' m'
    }
    border()
    const scale = w / board.clientWidth
    const bar = zoom === 0 ? 2 : zoom === 1 ? 5 : zoom === 2 ? 10 : 20
    find('.scale').style.width = (100 * bar) / view.w + '%'
    find('.scale').textContent = bar + ' m'
    ctx.font = 'bold ' + Math.round(13 * scale) + 'px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const f of objectives) {
      const [x, y] = at(f)
      ctx.strokeStyle = '#e7e4cda1'
      ctx.beginPath()
      ctx.arc(x, y, Math.max(13 * scale, (5 * w) / view.w), 0, Math.PI * 2)
      ctx.stroke()
      ctx.fillStyle = '#0a1119c9'
      ctx.fillRect(x - 11 * scale, y - 11 * scale, 22 * scale, 22 * scale)
      ctx.fillStyle = '#ffeccc'
      ctx.fillText(f.name, x, y)
    }
    for (const p of opts.others) {
      ctx.fillStyle = '#abe0ff9c'
      ctx.beginPath()
      ctx.arc(...at(p), 3.3 * scale, 0, Math.PI * 2)
      ctx.fill()
    }
    for (const m of opts.members) {
      const site = m.watch
      if (!site) continue
      const active = m === chosen
      const color = active ? '#ffbf57' : '#b7cbdf'
      const start = spawn(m)
      if (distance(start, site) > 0.2) {
        const path = active && !drag ? pathTo(start, site) : [site]
        poly([start, ...path], color, [8, 6])
      }
      ctx.save()
      ctx.translate(...at(site))
      ctx.rotate(site.yaw)
      ctx.scale(scale, scale)
      ctx.beginPath()
      ctx.arc(0, 0, active ? 12 : 6, 0, Math.PI * 2)
      ctx.lineWidth = active ? 2 : 1.5
      ctx.strokeStyle = color
      ctx.stroke()
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.moveTo(-6, -17)
      ctx.lineTo(0, -29)
      ctx.lineTo(6, -17)
      ctx.lineTo(0, -20)
      ctx.fill()
      ctx.restore()
    }
    const tokens = find('.tokens')
    tokens.style.setProperty('--metre', 100 / view.w + '%')
    tokens.classList.toggle('close', view.w < 34)
    tokens.replaceChildren(...opts.members.map(token))
    update()
  }
  function redraw() {
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0
        paint()
      })
  }
  function describe() {
    find('.who').innerHTML = chosen?.detail ?? 'No soldiers in this squad.'
    find('.extra').replaceChildren()
    find('.roster-pick').replaceChildren()
    for (const m of opts.members) {
      const b = button('.roster-pick', m.label, () => {
        chosen = m
        focus()
        refresh()
      })
      b.classList.toggle('guard', !!m.watch)
      pressed(b, m === chosen)
    }
    if (chosen)
      opts.extra?.(chosen.key, find('.extra'), () => {
        chosen = opts.members.find((m) => m.key === chosen.key) ?? opts.members[0]
        tilesDirty = true
        refresh()
      })
  }
  function refresh() {
    describe()
    redraw()
  }
  function commit(m) {
    opts.set(m.key, m.dx, m.dz, m.watch)
    if (view.w < 65) tilesDirty = true
  }
  function edit(p) {
    if (!chosen) return
    const m = chosen
    if (mode === 'Place') {
      const follow = m.watch && distance(m.watch, spawn(m)) < 0.15
      Object.assign(m, settle(anchor, p.x - anchor.x, p.z - anchor.z))
      if (follow) m.watch = watchAt(spawn(m), m.watch.yaw, m.watch.low)
    } else if (mode === 'Post') {
      m.watch = watchAt(p, m.watch?.yaw ?? 0, m.watch?.low ?? false)
    } else {
      const o = vantage(m)
      if (distance(o, p) > 0.15) m.watch = watchAt(o, Math.atan2(p.x - o.x, o.z - p.z), !!m.watch?.low)
    }
  }
  board.onpointerdown = (e) => {
    if (drag || !e.isPrimary) return
    const member = e.target.closest('.token')
    if (member) {
      chosen = opts.members[+member.dataset.member]
      describe()
    }
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      member,
      offset: member ? offset(e) : null,
      pan: false,
      moved: false,
    }
    board.setPointerCapture(e.pointerId)
    if (member) redraw()
  }
  function offset(e) {
    const rect = board.getBoundingClientRect()
    const [u, v] = pixel(view, spawn(chosen))
    return { x: e.clientX - rect.left - rect.width * u, y: e.clientY - rect.top - rect.height * v }
  }
  function tap(e, shift) {
    const rect = board.getBoundingClientRect()
    return groundPoint(
      view,
      (e.clientX - rect.left - (shift?.x ?? 0)) / rect.width,
      (e.clientY - rect.top - (shift?.y ?? 0)) / rect.height,
    )
  }
  board.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y
    if (!drag.moved && Math.hypot(dx, dy) < 6) return
    drag.moved = true
    if (drag.member && mode === 'Place') {
      edit(tap(e, drag.offset))
      redraw()
    } else {
      drag.pan = true
      relief.style.transform = 'translate(' + dx + 'px,' + dy + 'px)'
    }
  }
  board.onpointerup = (e) => {
    if (drag?.id !== e.pointerId) return
    const { pan, member, moved, x, y, offset } = drag
    drag = null
    if (pan) {
      view.x -= ((e.clientX - x) * view.w) / board.clientWidth
      view.z -= ((e.clientY - y) * view.h) / board.clientHeight
      bound()
      relief.style.transform = ''
      tilesDirty = true
    } else if (chosen && (!member || moved)) {
      edit(tap(e, offset))
      commit(chosen)
    }
    refresh()
  }
  board.onlostpointercapture = () => {
    if (!drag) return
    if (drag.moved && drag.member && !drag.pan) commit(chosen)
    relief.style.transform = ''
    drag = null
    refresh()
  }
  for (const name of Object.keys(hints))
    button('.action', name, () => {
      mode = name
      if (mode === 'Post' && zoom < 2) zoom = 2
      if (mode === 'Place' && zoom > 1) zoom = 1
      if (mode !== 'Face') focus()
      redraw()
    })
  find('.low').onclick = () => {
    chosen.watch = watchAt(vantage(chosen), chosen.watch?.yaw ?? 0, !chosen.watch?.low)
    commit(chosen)
    refresh()
  }
  find('.rejoin').onclick = () => {
    delete chosen.watch
    commit(chosen)
    mode = 'Place'
    zoom = 1
    focus()
    refresh()
  }
  find('.vision').onclick = () => {
    vision = !vision
    redraw()
  }
  find('.pitch').onclick = () => {
    view.tilt = view.tilt ? 0 : mapTilt
    focus()
    redraw()
  }
  find('.centre').onclick = () => {
    focus()
    redraw()
  }
  zooms.forEach(([name], i) =>
    button('.zoom', name, () => {
      zoom = i
      focus()
      redraw()
    }),
  )
  for (const name of Object.keys(shapes))
    button('.shapes', name, () => {
      formation(name, anchor, opts.members.length, gap).forEach((slot, i) => {
        const m = opts.members[i]
        const follow = m.watch && distance(spawn(m), m.watch) < 0.15
        Object.assign(m, slot)
        if (follow) m.watch = watchAt(spawn(m), m.watch.yaw, m.watch.low)
        commit(m)
      })
      mode = 'Place'
      zoom = 1
      focus()
      refresh()
    })
  spacings.forEach((s, i) =>
    button('.spacing', s.name, () => {
      gap = s.gap
      rowState('.spacing', i)
    }),
  )
  rowState('.spacing', 1)
  find('.primary').onclick = () => modal.close()
  modal.addEventListener(
    'close',
    () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', fit)
      modal.classList.remove('arrange')
      relief.replaceChildren()
    },
    { once: true },
  )
  modal.showModal()
  window.addEventListener('resize', fit)
  describe()
  fit()
}
