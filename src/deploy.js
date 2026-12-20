// Close-up deployment: place every soldier of a squad by hand on a terrain
// plate of the ground around them, or lay them out in a drill formation.
// Offsets are metres from the squad's marker; the enemy is up the page.
import { field, cover, move } from './navigation.js'
import { height } from './ground.js'
import { clamp } from './battle.js'
import { icon } from './icons.js'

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
  list.unshift({ name, orders: JSON.parse(JSON.stringify(clean)), shapes })
  localStorage.setItem(key, JSON.stringify(list.slice(0, 12)))
}
export function deletePlan(name) {
  localStorage.setItem(key, JSON.stringify(savedPlans().filter((p) => p.name !== name)))
}

// The plate shows the ground under a squad: hill shading, trench cuts, and
// every sandbag, wall and timber revetment that can stop a round.
// Three plate sizes: a section in a trench bay, a company front, a flank.
export const zooms = [
  { name: 'Close', x: 24 },
  { name: 'Section', x: 36 },
  { name: 'Wide', x: 56 },
]
let span = { x: 36, z: 22 },
  scale = 11
let plate = null
function relief(x0, z0) {
  scale = Math.round(440 / span.x)
  const canvas = (plate ??= document.createElement('canvas'))
  canvas.width = span.x * scale
  canvas.height = span.z * scale
  const g = canvas.getContext('2d'),
    image = g.createImageData(canvas.width, canvas.height)
  for (let row = 0; row < canvas.height; row++)
    for (let col = 0; col < canvas.width; col++) {
      const x = x0 + col / scale,
        z = z0 + row / scale,
        h = height(x, z)
      const rise = height(x + 0.3, z + 0.3) - h
      const contour = Math.abs(h * 4 - Math.round(h * 4)) < 0.04 ? 14 : 0
      const deep = h < -0.6 ? 18 : 0
      const shade = clamp(52 + h * 16 + rise * 120 + contour - deep, 14, 120)
      const i = 4 * (row * canvas.width + col)
      image.data[i] = shade * 0.82
      image.data[i + 1] = shade * 0.95 + 6
      image.data[i + 2] = shade + 10
      image.data[i + 3] = 255
    }
  g.putImageData(image, 0, 0)
  const tones = { bags: '#b39b6c', stone: '#9ea3a3', timber: '#7b5a3c' }
  for (const c of cover) {
    if (c.x + c.w / 2 < x0 || c.x - c.w / 2 > x0 + span.x || c.z + c.d / 2 < z0 || c.z - c.d / 2 > z0 + span.z)
      continue
    g.fillStyle = tones[c.kind] ?? '#888'
    g.fillRect((c.x - c.w / 2 - x0) * scale, (c.z - c.d / 2 - z0) * scale, c.w * scale, c.d * scale)
    g.strokeStyle = '#0008'
    g.strokeRect((c.x - c.w / 2 - x0) * scale, (c.z - c.d / 2 - z0) * scale, c.w * scale, c.d * scale)
  }
  // Shade the ground outside the deployment zone.
  g.fillStyle = '#0a0f13a8'
  const front = (field.front - z0) * scale,
    rear = (field.rear - z0) * scale
  if (front > 0) g.fillRect(0, 0, canvas.width, front)
  if (rear < canvas.height) g.fillRect(0, rear, canvas.width, canvas.height - rear)
  for (const edge of [-field.deployX, field.deployX]) {
    const x = (edge - x0) * scale
    if (edge < 0 && x > 0) g.fillRect(0, 0, x, canvas.height)
    if (edge > 0 && x < canvas.width) g.fillRect(x, 0, canvas.width - x, canvas.height)
  }
  return canvas.toDataURL()
}

// opts = { title, anchor, members: [{ key, dx, dz, label, detail, tone }],
// others: [{ x, z }], set(key, dx, dz), extra?(key, footer, refresh) }
let zoom = 1
export function arrange(modal, opts) {
  const { anchor } = opts
  let x0, z0
  function frame() {
    span = { x: zooms[zoom].x, z: Math.round(zooms[zoom].x * 0.62) }
    x0 = clamp(anchor.x - span.x / 2, -field.width / 2, field.width / 2 - span.x)
    z0 = clamp(anchor.z - span.z * 0.6, -field.depth / 2, field.depth / 2 - span.z)
    modal.querySelector('img').src = relief(x0, z0)
    modal.querySelector('.plate').style.setProperty('--metre', 100 / span.x + '%')
  }
  let gap = spacings[1].gap,
    chosen = opts.members[0]?.key,
    drag = null
  modal.classList.add('arrange')
  modal.innerHTML =
    '<div class="plate"><img alt=""><div class="north">ENEMY ' +
    icon('next') +
    '</div><div class="tokens"></div></div><div class="controls"><label>' +
    opts.title +
    '</label><p class="who"></p><div class="extra"></div><h3>Formation</h3><div class="shapes"></div><div class="spacing"></div><h3>View</h3><div class="zoom"></div><button class="primary">DONE</button></div>'
  const board = modal.querySelector('.plate'),
    tokens = modal.querySelector('.tokens')
  frame()
  const at = (x, z) => [((x - x0) / span.x) * 100 + '%', ((z - z0) / span.z) * 100 + '%']
  function draw() {
    tokens.innerHTML = ''
    for (const o of opts.others ?? []) {
      const d = document.createElement('i')
      ;[d.style.left, d.style.top] = at(o.x, o.z)
      tokens.append(d)
    }
    const flag = document.createElement('b')
    flag.className = 'anchor'
    ;[flag.style.left, flag.style.top] = at(anchor.x, anchor.z)
    tokens.append(flag)
    for (const m of opts.members) {
      const t = document.createElement('button')
      t.className = 'token' + (m.key === chosen ? ' chosen' : '')
      t.style.setProperty('--tone', m.tone ?? '#79d7ff')
      t.textContent = m.label
      ;[t.style.left, t.style.top] = at(anchor.x + m.dx, anchor.z + m.dz)
      t.onpointerdown = (e) => {
        e.stopPropagation()
        chosen = m.key
        drag = { id: e.pointerId, m, x: e.clientX, y: e.clientY, moved: false }
        t.setPointerCapture(e.pointerId)
        describe()
        for (const el of tokens.querySelectorAll('.token')) el.classList.toggle('chosen', el === t)
      }
      t.onpointermove = (e) => {
        if (drag?.id !== e.pointerId) return
        if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return
        drag.moved = true
        place(drag.m, e)
        ;[t.style.left, t.style.top] = at(anchor.x + drag.m.dx, anchor.z + drag.m.dz)
      }
      t.onlostpointercapture = () => (drag = null)
      tokens.append(t)
    }
  }
  function place(m, e) {
    const r = board.getBoundingClientRect()
    const x = x0 + ((e.clientX - r.left) / r.width) * span.x,
      z = z0 + ((e.clientY - r.top) / r.height) * span.z
    const o = settle(anchor, x - anchor.x, z - anchor.z)
    m.dx = o.dx
    m.dz = o.dz
    opts.set(m.key, o.dx, o.dz)
  }
  // Tap the ground to send the chosen soldier there.
  board.onpointerdown = (e) => {
    const m = opts.members.find((v) => v.key === chosen)
    if (!m || drag) return
    place(m, e)
    draw()
  }
  function describe() {
    const m = opts.members.find((v) => v.key === chosen)
    modal.querySelector('.who').innerHTML = m ? m.detail : 'No soldiers in this squad.'
    const extra = modal.querySelector('.extra')
    extra.innerHTML = ''
    if (m && opts.extra) opts.extra(m.key, extra, refresh)
  }
  function refresh() {
    if (!opts.members.some((m) => m.key === chosen)) chosen = opts.members[0]?.key
    draw()
    describe()
  }
  const row = modal.querySelector('.shapes')
  for (const name of Object.keys(shapes)) {
    const b = document.createElement('button')
    b.textContent = name
    b.onclick = () => {
      formation(name, anchor, opts.members.length, gap).forEach((o, i) => {
        const m = opts.members[i]
        m.dx = o.dx
        m.dz = o.dz
        opts.set(m.key, o.dx, o.dz)
      })
      draw()
    }
    row.append(b)
  }
  const spacing = modal.querySelector('.spacing')
  spacings.forEach((s, i) => {
    const b = document.createElement('button')
    b.textContent = s.name
    b.setAttribute('aria-pressed', String(i === 1))
    b.onclick = () => {
      gap = s.gap
      for (const el of spacing.children) el.setAttribute('aria-pressed', String(el === b))
    }
    spacing.append(b)
  })
  const zoomRow = modal.querySelector('.zoom')
  zooms.forEach((z, i) => {
    const b = document.createElement('button')
    b.textContent = z.name + ' ' + z.x + ' m'
    b.setAttribute('aria-pressed', String(i === zoom))
    b.onclick = () => {
      zoom = i
      for (const el of zoomRow.children) el.setAttribute('aria-pressed', String(el === b))
      frame()
      draw()
    }
    zoomRow.append(b)
  })
  modal.querySelector('.primary').onclick = () => modal.close()
  modal.addEventListener('close', () => modal.classList.remove('arrange'), { once: true })
  refresh()
  modal.showModal()
}
