import { clamp, distance, field, objectives, raidPost } from './navigation.js'
import { arrowOf, arrowOfMan, drills, inRing, manArrow, muster, sentence, setArrow, stand, waits } from './orders.js'
import { curve } from './relief.js'
import { button, el, esc } from './ui.js'

const blue = 0x1550a8,
  gold = 0xc98a12,
  red = 0xb5281c
const far = { span: 116, size: 3.7, spread: 2.25 },
  near = { span: 33, size: 1.95, spread: 1 }
const colours = ['Rifle', 'Raider', 'Gunner', 'Marksman', 'Bearer']

// Hands on the relief map. Drag men to place them, drag an arrow to send
// them. The model behind it is a skirmish, a campaign or a running battle:
//   squads()  [{ k, name, order, x, z, men: [{ key, name, note, role, weapon,
//              helmet, x, z, slot, down }] }]
//   commander(), seen(), changed(), sheet(el, planner)
//   live      a battle: men cannot be placed, arrows go through send(k, order)
export class Planner {
  constructor(relief, root) {
    this.relief = relief
    this.root = root
    root.innerHTML = '<div class="touch"></div><div class="tags"></div><aside class="sheet"></aside>'
    this.touch = root.querySelector('.touch')
    this.tags = root.querySelector('.tags')
    this.sheet = root.querySelector('.sheet')
    this.labels = new Map()
    relief.onDraw = () => this.pin()
    const t = this.touch
    t.onpointerdown = (e) => this.down(e)
    t.onpointermove = (e) => this.moved(e)
    t.onpointerup = t.onpointercancel = (e) => this.up(e)
    t.oncontextmenu = (e) => e.preventDefault()
  }
  open(model) {
    this.model = model
    this.relief.setRaid(!!model.raid)
    this.squad = -1
    this.man = null
    this.own = null
    this.drag = null
    this.root.hidden = false
    this.root.classList.toggle('live', !!model.live)
    this.relief.figures.clear()
    this.enter()
    this.home(true)
  }
  enter() {
    this.relief.resize(this.sheet.offsetWidth || 270)
  }
  resize() {
    this.enter()
    this.refresh()
  }
  step(dt) {
    return this.relief.step(dt)
  }
  draw(renderer) {
    this.relief.draw(renderer)
  }
  set dirty(v) {
    this.relief.dirty = v
  }
  get dirty() {
    return this.relief.dirty
  }
  leave() {
    this.root.hidden = true
  }

  // --- three places to be: the whole table, one squad, one man's own order
  home(instant) {
    this.squad = -1
    this.man = null
    this.own = null
    this.relief.look(0, this.model.raid ? -3 : this.model.live ? 0 : 3, far.span, instant)
    this.refresh()
    this.write()
  }
  visit(k, key = null) {
    this.squad = k
    this.man = key
    this.own = null
    const q = this.find(k)
    this.relief.look(q.x, q.z - 1.5, near.span)
    this.refresh()
    this.write()
  }
  solo(k, key) {
    this.squad = -1
    this.man = null
    this.own = { k, key }
    this.relief.look(0, 3, far.span)
    this.refresh()
    this.write()
  }
  find(k) {
    return this.squads.find((q) => q.k === k)
  }
  manOf(k, key) {
    return this.find(k)?.men.find((m) => m.key === key)
  }

  // --- everything standing on the table
  refresh() {
    const { model, relief } = this,
      close = this.squad >= 0,
      view = close ? near : far
    const squads = (this.squads = model.squads())
    const chief = model.commander()
    const list = [],
      arrows = [],
      tags = []
    this.tips = []
    for (const q of squads) {
      const held = this.drag?.squad === q.k && this.drag.kind === 'squad'
      for (const m of q.men) {
        if (m.down) continue
        const apart = Math.hypot(m.x - q.x, m.z - q.z)
        const k = close || model.live || apart > 9 ? 1 : view.spread
        m.sx = q.x + (m.x - q.x) * k
        m.sz = q.z + (m.z - q.z) * k
        const mine = this.own?.key === m.key || (close && this.man === m.key)
        list.push({
          id: 'b' + m.key,
          side: 0,
          x: m.sx,
          z: m.sz,
          yaw: model.live ? (m.yaw ?? 0) : 0,
          size: view.size * (mine ? 1.12 : 1) * (model.live ? 0.86 : 1),
          held: held || this.drag?.man === m.key,
          lift: held || this.drag?.man === m.key ? view.size * 0.35 : 0,
          commander: m.key === chief,
          ring: mine ? 'gold' : held ? 'white' : '',
          cast: { lod: close ? 1 : 2, role: m.role, officer: m.key === chief, helmet: m.helmet !== false, weapon: m.weapon, id: m.id ?? 0 },
        })
        const own = arrowOfMan(m.slot?.order, m)
        if (own) {
          arrows.push(this.shaft({ x: m.sx, z: m.sz }, own, { tone: this.own?.key === m.key ? gold : blue, width: 0.8, faint: !!this.own && this.own.key !== m.key }))
          this.tips.push({ k: q.k, man: m.key, arrow: own, from: m })
        } else if (this.own?.key === m.key) this.tips.push({ k: q.k, man: m.key, arrow: null, from: { x: m.sx, z: m.sz } })
      }
      if (!q.men.some((m) => !m.down)) continue
      const arrow = arrowOf(q.order)
      if (arrow) arrows.push(this.shaft(q, arrow, { tone: q.late ? 0x7f93ad : blue, width: 1.7, faint: !!this.own || (close && this.squad !== q.k) }))
      this.tips.push({ k: q.k, arrow, from: q })
      if (!close && !this.own) {
        tags.push({ id: 'n' + q.k, x: q.x, z: Math.max(...q.men.filter((m) => !m.down).map((m) => m.sz)) + 4.2, text: q.name, tone: 'ours' })
        if (!arrow) tags.push({ id: 'p' + q.k, x: q.x, z: q.z - 6.5, text: '', tone: 'pull' })
      }
      if (close && this.squad === q.k)
        for (const m of q.men) if (!m.down) tags.push({ id: 'm' + m.key, x: m.sx, z: m.sz + 1.7, text: m.short ?? m.name, tone: 'man' + (m.key === chief ? ' chief' : '') })
    }
    if (this.own) {
      const m = this.manOf(this.own.k, this.own.key)
      if (m && !arrowOfMan(m.slot?.order, m)) tags.push({ id: 'own', x: m.sx, z: m.sz - 6, text: '', tone: 'pull gold' })
    }
    for (const [i, g] of (model.seen?.() ?? []).entries()) {
      for (const u of g.men)
        list.push({ id: 'r' + u.id, side: 1, x: g.x + (u.x - g.x) * (model.live ? 1 : 2), z: g.z + (u.z - g.z) * (model.live ? 1 : 2), yaw: Math.PI, size: far.size * (model.live ? 0.86 : 1), cast: { lod: close ? 1 : 2, role: u.role, weapon: u.weapon, id: u.id % 3 } })
      if (g.label && !close) tags.push({ id: 'e' + i, x: g.x, z: Math.min(...g.men.map((u) => g.z + (u.z - g.z) * 2)) - 8.5, text: g.label, tone: 'theirs' })
    }
    relief.place(list)
    relief.arrows(arrows)
    for (const f of model.raid ? [raidPost] : objectives) {
      const wanted = this.drag?.to && distance(this.drag.to, f) < 7
      relief.flag(f.name, { owner: model.owner?.(f.name) ?? (model.raid ? 1 : -1), wanted })
      if (!close) tags.push({ id: 's' + f.name, x: f.x + (f.name === 'C' ? -13.5 : 13.5), z: f.z + 1, text: 'The ' + f.site, tone: 'site' })
      if (wanted) tags.push({ id: 'w', x: f.x, z: f.z + 9, text: 'Take the ' + f.site, tone: 'aim' })
    }
    this.tag(tags)
  }
  shaft(from, arrow, look) {
    const lead = arrow.bend ?? arrow.to,
      d = Math.max(0.1, distance(from, lead)),
      off = Math.min(d * 0.3, look.width > 1 ? 4.2 : 2.6)
    const start = { x: from.x + ((lead.x - from.x) * off) / d, z: from.z + ((lead.z - from.z) * off) / d }
    let end = arrow.to
    if (arrow.flag) {
      const back = arrow.bend ?? start,
        l = Math.max(0.1, distance(back, end))
      end = { x: end.x + ((back.x - end.x) * 2.4) / l, z: end.z + ((back.z - end.z) * 2.4) / l }
    }
    return { from: start, bend: arrow.bend, to: end, stop: !arrow.flag, ...look }
  }
  // Names are plain HTML so they stay sharp; they follow the table.
  tag(list) {
    const seen = new Set()
    for (const t of list) {
      seen.add(t.id)
      let node = this.labels.get(t.id)
      if (!node) {
        node = el('b')
        this.tags.append(node)
        this.labels.set(t.id, node)
      }
      node.at = t
      node.className = t.tone
      if (node.textContent !== t.text) node.textContent = t.text
    }
    for (const [id, node] of this.labels)
      if (!seen.has(id)) {
        node.remove()
        this.labels.delete(id)
      }
  }
  pin() {
    for (const node of this.labels.values()) {
      const [x, y] = this.relief.project(node.at.x, node.at.z)
      node.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) translate(-50%,-50%)'
    }
  }

  // --- the sheet of paper beside it
  write() {
    const { sheet, model } = this
    sheet.innerHTML = ''
    if (this.own) return this.writeOwn()
    if (this.squad < 0) return model.sheet(sheet, this)
    const q = this.find(this.squad)
    if (this.man !== null) return this.writeMan(q)
    sheet.append(el('h2', q.name), el('p', sentence(arrowOf(q.order)) + '.'))
    if (!model.live) {
      sheet.append(el('h3', 'They go'))
      const when = el('div', '', 'pick')
      for (const w of waits)
        when.append(
          button(w ? '+' + w + ' s' : 'At the whistle', () => {
            if (w) q.order.wait = w
            else delete q.order.wait
            this.commit()
          }, { on: (q.order.wait ?? 0) === w }),
        )
      sheet.append(when, el('h3', 'Line them up'))
      const shapes = el('div', '', 'pick shapes')
      for (const name of Object.keys(drills)) {
        const b = button('', () => {
          const slots = muster(q.order, q.men.length, name)
          q.men.forEach((m, i) => Object.assign(m.slot, slots[i]))
          this.commit()
        })
        b.setAttribute('aria-label', name)
        b.title = name
        b.innerHTML = dots(name)
        shapes.append(b)
      }
      sheet.append(shapes, el('p', 'Drag a man to place him by hand. Tap him for his own orders.', 'soft'))
    }
    sheet.append(el('span', '', 'fill'), button('Back to the map', () => this.home(), { kind: 'plain' }))
  }
  writeMan(q) {
    const { sheet, model } = this,
      m = q.men.find((v) => v.key === this.man),
      chief = model.commander() === m.key
    sheet.append(el('h2', m.name), el('p', m.note))
    if (chief) sheet.append(el('p', 'He carries the whistle. You begin the battle as this man, and those near him keep their nerve.', 'brass'))
    else
      sheet.append(
        button('Give him the whistle', () => {
          model.setCommander(m.key)
          this.commit()
        }),
      )
    const own = m.slot.order || m.slot.watch
    sheet.append(button(own ? 'Change his own orders' : 'Send him somewhere else', () => this.solo(q.k, m.key)))
    if (own)
      sheet.append(
        button('Put him back with the squad', () => {
          delete m.slot.order
          delete m.slot.watch
          this.commit()
        }),
      )
    if (model.sections) {
      sheet.append(el('h3', 'Section'))
      const row = el('div', '', 'pick')
      model.sections.forEach((name, i) =>
        row.append(
          button(String(i + 1), () => {
            model.assign(m.key, i)
            this.refresh()
            this.visit(i, m.key)
            model.changed()
          }, { on: i === q.k }),
        ),
      )
      sheet.append(row)
    }
    sheet.append(
      el('span', '', 'fill'),
      button('Done', () => {
        this.man = null
        this.refresh()
        this.write()
      }, { kind: 'plain' }),
    )
  }
  writeOwn() {
    const { k, key } = this.own,
      m = this.manOf(k, key)
    const arrow = arrowOfMan(m.slot.order, m)
    this.sheet.append(
      el('h2', m.name),
      el('p', arrow ? sentence(arrow) + ', alone.' : 'Pull his arrow to where you want him. Leave it and he goes with his squad.'),
      el('span', '', 'fill'),
      button('Done', () => this.visit(k, key), { kind: 'plain' }),
    )
  }
  commit() {
    this.model.changed()
    this.refresh()
    this.write()
  }

  // --- fingers
  at(e) {
    const box = this.touch.getBoundingClientRect()
    return [e.clientX - box.left, e.clientY - box.top]
  }
  hit(px, py) {
    const { relief } = this
    const gap = (p) => {
      const [x, y] = relief.project(p.x, p.z)
      return Math.hypot(x - px, y - py)
    }
    const best = (list, reach) => list.reduce((a, b) => (b.d < (a?.d ?? reach) ? b : a), null)
    const close = this.squad >= 0
    if (!close) {
      const tips = this.tips.filter((t) => (this.own ? t.man === this.own.key : true))
      const heads = best(
        tips.map((t) => ({ kind: 'tip', ...t, d: gap(t.arrow ? t.arrow.to : { x: t.from.x, z: t.from.z - 6.3 }) })),
        30,
      )
      const men = best(
        this.squads.flatMap((q) => q.men.filter((m) => !m.down).map((m) => ({ kind: 'squad', k: q.k, man: m.key, d: Math.min(gap({ x: m.sx, z: m.sz }), gap({ x: m.sx, z: m.sz - 3.2 })) }))),
        26,
      )
      if (heads && (!men || heads.d < men.d + 6)) return heads
      if (men && !this.own) return men
      const shafts = best(
        tips
          .filter((t) => t.arrow)
          .map((t) => ({ kind: 'bend', ...t, d: Math.min(...curve({ from: t.from, bend: t.arrow.bend, to: t.arrow.to }, 18).slice(3).map(gap)) })),
        20,
      )
      return shafts
    }
    return best(
      this.find(this.squad).men.filter((m) => !m.down).map((m) => ({ kind: 'man', k: this.squad, man: m.key, d: Math.min(gap(m), gap({ x: m.x, z: m.z - 1.5 })) })),
      38,
    )
  }
  down(e) {
    if (this.drag) return
    const [x, y] = this.at(e),
      hit = this.hit(x, y)
    this.touch.setPointerCapture?.(e.pointerId)
    this.start = { x, y, hit, id: e.pointerId, moved: false, ground: this.relief.ground(x, y) }
  }
  moved(e) {
    const s = this.start
    if (!s || e.pointerId !== s.id) return
    const [x, y] = this.at(e)
    if (!s.moved && Math.hypot(x - s.x, y - s.y) < 7) return
    const first = !s.moved
    s.moved = true
    const { hit } = s
    if (!hit) return
    const p = this.relief.ground(x, y),
      { live } = this.model
    if (hit.kind === 'tip' || hit.kind === 'bend') {
      if (first) this.drag = { kind: hit.kind, k: hit.k }
      const d = this.drag
      const old = hit.arrow
      if (hit.kind === 'tip') {
        const to = distance(p, hit.from) < 5 ? null : p
        d.to = to
        this.put(hit, to, to && old?.bend ? this.follow(hit.from, old, to) : null)
      } else this.put(hit, old.to, this.bow(hit.from, old.to, p))
    } else if (!live) {
      const q = this.find(hit.k)
      if (hit.kind === 'squad') {
        if (first) this.drag = { kind: 'squad', squad: hit.k, dx: q.x - s.ground.x, dz: q.z - s.ground.z }
        this.shift(q, p.x + this.drag.dx, p.z + this.drag.dz)
      } else {
        const m = q.men.find((v) => v.key === hit.man)
        if (first) this.drag = { kind: 'man', man: hit.man, dx: m.x - s.ground.x, dz: m.z - s.ground.z }
        Object.assign(m.slot, stand(q.order, p.x + this.drag.dx - q.order.x, p.z + this.drag.dz - q.order.z))
      }
    }
    this.refresh()
    if (this.own) this.write()
  }
  // Keep the bow of an arrow when its point moves.
  follow(from, old, to) {
    const mid = (a, b) => ({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 })
    const a = mid(from, old.to),
      b = mid(from, to)
    return { x: old.bend.x + b.x - a.x, z: old.bend.z + b.z - a.z }
  }
  // Straightens by itself when you let the shaft go near the middle.
  bow(from, to, p) {
    const l = Math.max(0.1, distance(from, to)),
      off = Math.abs((p.x - from.x) * (to.z - from.z) - (p.z - from.z) * (to.x - from.x)) / l
    return off < 2.2 ? null : p
  }
  put(hit, to, bend) {
    const raid = !!this.model.raid
    if (raid && to && distance(to, raidPost) < 7) to = raidPost
    if (hit.man !== undefined && hit.man !== null) {
      const m = this.manOf(hit.k, hit.man)
      if (to) m.slot.order = manArrow(to, bend, raid)
      else delete m.slot.order
      delete m.slot.watch
    } else {
      const q = this.find(hit.k)
      setArrow(q.order, to, bend, raid)
    }
    hit.arrow = to ? { to, bend, flag: raid ? null : inRing(to)?.name ?? null } : null
  }
  shift(q, x, z) {
    const { order } = q
    const nx = clamp(x, -field.deployX + 2, field.deployX - 2),
      nz = clamp(z, field.front + 1.5, field.rear - 1.5)
    order.x = Math.round(nx * 100) / 100
    order.z = Math.round(nz * 100) / 100
    // Everyone keeps his place in the squad where the ground lets him.
    for (const m of q.men) {
      m.slot.wish ??= { dx: m.slot.dx, dz: m.slot.dz }
      Object.assign(m.slot, stand(order, m.slot.wish.dx, m.slot.wish.dz))
    }
  }
  up(e) {
    const s = this.start
    if (!s || e.pointerId !== s.id) return
    this.start = null
    const { hit } = s,
      dragged = this.drag
    this.drag = null
    if (dragged) {
      for (const q of this.squads) for (const m of q.men) if (m.slot) delete m.slot.wish
      if (this.model.live && (dragged.kind === 'tip' || dragged.kind === 'bend')) this.model.send(dragged.k)
      this.commit()
      return
    }
    if (s.moved || e.type === 'pointercancel') return
    if (this.own) return
    if (hit?.kind === 'squad') {
      if (this.model.live) this.model.pick?.(hit.man)
      else this.visit(hit.k)
    } else if (hit?.kind === 'man') this.visit(this.squad, this.man === hit.man ? null : hit.man)
    else if (!hit && this.squad >= 0) this.home()
    this.write()
  }
}
function dots(name) {
  const p = Array.from({ length: 5 }, (_, i) => drills[name](i, 5))
  const xs = p.map((v) => v[0]),
    zs = p.map((v) => v[1])
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2,
    cz = (Math.min(...zs) + Math.max(...zs)) / 2
  return '<svg viewBox="-7 -4 14 8" aria-hidden="true">' + p.map((v) => '<circle cx="' + (v[0] - cx) * 1.15 + '" cy="' + (v[1] - cz) * 1.15 + '" r=".95"/>').join('') + '</svg>'
}
export const trade = (role) => colours[role]
void esc
void red
