import { advance, create, player, step } from './sim.js'
import { clamp, wrap } from './senses.js'

// Two devices, one night. The host runs the rules for both. The guest has the
// same state in front of him: what the host says has changed is written into
// it thirty times a second. His own man he moves himself, at once, and goes
// over his last steps again whenever the host has the final word on an earlier
// one. Everybody else he sees a moment late, but walking evenly.
//
// The link is any pair of { send(text) } and text that arrives in order.
const { abs, exp, min, round } = Math
const fine = (v) => round(v * 1e4) / 1e4
// His own steps have to come out the same on both sides.
const exact = (v) => round(v * 1e7) / 1e7

// --- the state as plain data ------------------------------------------------------
const plainly = ['round', 'phase', 'killed', 'shots', 'hits', 'over', 'by', 'gone', 'fuses', 'power', 'tone', 'lift', 'liftAt', 'notes', 'out']
// What only the rules need, or what both sides can work out for themselves.
const own = { doors: new Set(['swing']), dead: new Set(['limb', 'calm', 'clear', 'grudge', 'of', 'by', 'cd']), nine: new Set(['way']), men: new Set(['offer']) }
function copy(v, without, cut = fine) {
  if (typeof v === 'number') return cut(v)
  if (v === null || typeof v !== 'object') return v
  if (Array.isArray(v)) return v.map((w) => copy(w, without, cut))
  const o = {}
  for (const k in v) if (v[k] !== undefined && !without?.has(k)) o[k] = copy(v[k], null, cut)
  return o
}
export function pack(s) {
  const o = { fear: s.fear.man, men: s.men.map((m, i) => copy(m, own.men, i ? exact : fine)), doors: copy(s.doors, own.doors), holes: copy(s.holes), spots: copy(s.spots), chairs: copy(s.chairs), shop: copy(s.shop), nine: copy(s.nine, own.nine), dead: {}, order: s.dead.map((u) => u.id) }
  for (const k of plainly) o[k] = copy(s[k] ?? null)
  for (const u of s.dead) o.dead[u.id] = copy(u, own.dead)
  return o
}
// Only what is different. { '=': v } puts something new in its place, '-'
// names what is gone, everything else goes one level deeper.
const deep = (v) => v !== null && typeof v === 'object'
const whole = (v) => (deep(v) ? { '=': v } : v)
export function diff(a, b) {
  if (a === b) return
  if (!deep(a) || !deep(b) || Array.isArray(a) !== Array.isArray(b) || (Array.isArray(a) && a.length !== b.length)) return whole(b)
  let o
  for (const k in b) {
    const d = k in a ? diff(a[k], b[k]) : whole(b[k])
    if (d !== undefined) (o ??= {})[k] = d
  }
  for (const k in a) if (!(k in b)) ((o ??= {})['-'] ??= []).push(k)
  return o
}
export function patch(a, d) {
  if (!deep(d)) return d
  if ('=' in d) return d['=']
  for (const k in d) {
    if (k === '-') for (const n of d[k]) delete a[n]
    else a[k] = patch(a[k], d[k])
  }
  return a
}

// --- what a man does in one step -----------------------------------------------------
const taps = ['fire', 'aim', 'run', 'act', 'reload', 'lamp', 'dress', 'other']
const write = (i) => {
  const o = [i.n, i.x, i.z, i.yaw, i.pitch, taps.reduce((n, k, b) => (i[k] ? n | (1 << b) : n), 0)]
  if (i.struck?.length) o.push(i.struck.map((v) => [v.id, v.name, fine(v.damage), v.d.map(fine), v.at.map(fine)]))
  return o
}
const limbs = ['head', 'chest', 'armL', 'armR', 'legL', 'legR']
const number = (v, a, b) => (Number.isFinite(v) ? clamp(v, a, b) : 0)
function read(o) {
  if (!Array.isArray(o) || !Number.isInteger(o[0])) return null
  const i = { n: o[0], x: number(o[1], -1, 1), z: number(o[2], -1, 1), yaw: wrap(number(o[3], -1e4, 1e4)), pitch: number(o[4], -1.25, 1.1) }
  taps.forEach((k, b) => (i[k] = !!(o[5] & (1 << b))))
  // Always there, so that nobody works out his shots a second time.
  i.struck = (Array.isArray(o[6]) ? o[6].slice(0, 60) : []).flatMap((v) => (limbs.includes(v?.[1]) ? [{ id: v[0], name: v[1], damage: number(v[2], 0, 4000), d: [0, 1, 2].map((k) => number(v[3]?.[k], -1, 1)), at: [0, 1, 2].map((k) => number(v[4]?.[k], -200, 200)) }] : []))
  return i
}
// What the guest has already seen himself do.
const felt = new Set(['step', 'shot', 'spark', 'swing', 'raise', 'load', 'loaded', 'click', 'swap', 'lamp', 'dress', 'cell', 'work'])
const known = (e) => e.man === 1 && (felt.has(e.kind) || (e.kind === 'flesh' && e.how === 'shot'))

// --- the one who has the house -----------------------------------------------------------
export function hosting(s, send) {
  let last = pack(s),
    done = 0,
    still = 0,
    n = 0,
    news = []
  const waiting = []
  const h = {
    s,
    // What came from the other side.
    hear(list) {
      if (!Array.isArray(list)) return
      for (const o of list.slice(0, 240)) {
        const i = read(o)
        if (i && i.n > (waiting.at(-1)?.n ?? done)) waiting.push(i)
      }
      still = 0
    },
    // His next step, or two or three if he is behind. Nothing at all while it
    // is still on its way; then he stops where he is.
    orders() {
      if (!waiting.length) return ++still > 20 ? [{ yaw: s.men[1].yaw, pitch: s.men[1].pitch }] : []
      const list = waiting.splice(0, waiting.length > 14 ? 3 : waiting.length > 4 ? 2 : 1)
      done = list.at(-1).n
      return list
    },
    step(input) {
      advance(s, [input, h.orders()])
      for (const e of s.events) if (!known(e)) news.push(e)
      if (++n % 2 && !s.over) return
      h.tell()
    },
    tell() {
      const now = pack(s)
      send({ k: 'now', t: fine(s.time), a: done, d: diff(last, now) ?? {}, e: copy(news) })
      last = now
      news = []
    },
  }
  return h
}

// --- the one who has come along ------------------------------------------------------------
const places = ['x', 'z', 'y', 'yaw', 'high', 'turn', 'pitch', 'bob']
const place = (v) => {
  const o = {}
  for (const k of places) if (typeof v[k] === 'number') o[k] = v[k]
  return o
}
export function visiting(seed, send) {
  const s = create(seed, 2)
  s.me = 1
  s.guest = true
  s.p = s.men[1]
  s.field = s.fields[1]
  let truth = pack(s),
    n = 0,
    sending = [],
    arrived = [],
    // How far behind he looks at the others, and how much was to spare.
    late = 0.07,
    spare = 1,
    since = 0
  s.doors.forEach((d, i) => (truth.doors[i].swing = d.swing))
  const steps = [],
    film = [],
    bodies = new Map()
  // Where he stood on the screen before the host corrected him.
  const slip = { x: 0, z: 0 }
  for (const u of s.dead) bodies.set(u.id, u)

  function settle() {
    for (const k of plainly) s[k] = truth[k]
    s.fear.man = truth.fear
    Object.assign(s, { doors: truth.doors, holes: truth.holes, spots: truth.spots, shop: truth.shop })
    // His own man: as the host says, and then everything he has done since.
    const me = s.men[1],
      was = { x: me.x, z: me.z }
    into(me, truth.men[1])
    const events = s.events
    s.events = []
    s.again = true
    for (const i of steps) if (!me.out) player(s, i)
    s.again = false
    s.events = events
    slip.x += was.x - me.x
    slip.z += was.z - me.z
    if (Math.hypot(slip.x, slip.z) > 1.2) slip.x = slip.z = 0
    // The others: what they are doing now, where they are a moment later.
    into(s.men[0], truth.men[0], true)
    truth.chairs.forEach((c, i) => into(s.chairs[i], c, true))
    s.dead = truth.order.flatMap((id) => {
      const t = truth.dead[id]
      if (!t) return []
      let u = bodies.get(id)
      if (!u) bodies.set(id, (u = { limb: {}, ...copy(t) }))
      else {
        const age = u.t
        into(u, t, true)
        // His own clock runs on between two messages.
        if (u.state === t.state && abs(age - t.t) < 0.12) u.t = age
      }
      return [u]
    })
    for (const id of bodies.keys()) if (!truth.dead[id]) bodies.delete(id)
    if (!truth.nine) s.nine = null
    else if (!s.nine) s.nine = copy(truth.nine)
    else into(s.nine, truth.nine, true)
  }
  function into(o, t, walks) {
    for (const k in t) if (!walks || !places.includes(k) || typeof t[k] !== 'number') o[k] = deep(t[k]) ? structuredClone(t[k]) : t[k]
    for (const k in o) if (!(k in t) && k !== 'limb' && k !== 'offer') delete o[k]
  }
  // Somebody who was somewhere else a moment ago has not walked there.
  function show(o, a, b, k) {
    if (!b) return
    if (!a || Math.hypot(a.x - b.x, a.z - b.z) > 1.6) return Object.assign(o, b)
    for (const n in b) o[n] = n === 'yaw' || n === 'turn' ? wrap(a[n] + wrap(b[n] - a[n]) * k) : (a[n] ?? b[n]) + (b[n] - (a[n] ?? b[n])) * k
  }
  function others() {
    const at = s.time - late
    while (film.length > 2 && film[1].t <= at) film.shift()
    const [a, b = a] = film
    if (!a) return
    const k = b.t > a.t ? clamp((at - a.t) / (b.t - a.t), 0, 1) : 1
    show(s.men[0], a.mate, b.mate, k)
    s.chairs.forEach((c, i) => show(c, a.chairs[i], b.chairs[i], k))
    for (const u of s.dead) show(u, a.dead[u.id], b.dead[u.id], k)
    if (s.nine) show(s.nine, a.nine, b.nine, k)
  }

  return {
    s, slip,
    get late() { return late },
    hear(m) {
      truth = patch(truth, m.d)
      while (steps.length && steps[0].n <= m.a) steps.shift()
      // Two clocks that drift apart a little.
      const off = m.t - s.time
      s.time = abs(off) > 0.3 ? m.t : s.time + off * 0.08
      spare = min(spare, m.t - (s.time - late))
      const f = { t: m.t, mate: place(truth.men[0]), chairs: truth.chairs.map(place), dead: {}, nine: truth.nine && place(truth.nine) }
      for (const id of truth.order) f.dead[id] = place(truth.dead[id])
      film.push(f)
      if (film.length > 40) film.shift()
      settle()
      arrived.push(...m.e)
    },
    step(input) {
      s.events.length = 0
      s.tick++
      s.time += step
      const i = { ...input, n: ++n, x: fine(clamp(input.x ?? 0, -1, 1)), z: fine(clamp(input.z ?? 0, -1, 1)), yaw: fine(wrap(input.yaw ?? s.p.yaw)), pitch: fine(clamp(input.pitch ?? s.p.pitch, -1.25, 1.1)) }
      if (!s.over && !s.p.out) player(s, i)
      steps.push(i)
      if (steps.length > 300) steps.shift()
      sending.push(write(i))
      if (n % 2 === 0) {
        send({ k: 'do', l: sending })
        sending = []
      }
      for (const u of s.dead) u.t += step
      if (s.nine) s.nine.t += step
      for (const d of s.doors) {
        const k = d.slow ?? 1
        d.swing = (d.swing ?? 0) + clamp((d.open || d.broken ? 1 : 0) - (d.swing ?? 0), -step * 3.4 * k, step * 2.4 * k)
      }
      others()
      // As close to now as the link allows, and no closer.
      if (++since > 90) {
        late = clamp(late + clamp(0.012 - spare, -0.004, 0.03), 0.035, 0.3)
        since = 0
        spare = 1
      }
      const less = exp(-step * 13)
      slip.x *= less
      slip.z *= less
      s.events.push(...arrived)
      arrived = []
    },
  }
}
