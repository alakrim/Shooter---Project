import { cage, call, each, engine, holes, machine, map, spots, ways } from './plan.js'
import { ahead, cell, cellOf, cols, doorOf, flow, limit, ray, reached, roomAt, rows, sees, shut, walkable } from './ground.js'
import { bearing, distance, lampAt, lit, seen, step, tell, upright } from './senses.js'
import { clamp, wrap } from '../sums.js'

// What the house does to you while nobody is trying to kill you. Small sounds
// all the time; now and then something that can be seen. None of it hurts.
// All of it comes out of the seed, like everything else in the rules.
// With two of them down there it is meant for one at a time. What walks, what
// breathes and what leaves wet feet is there for him alone.
const { PI, abs, cos, floor, hypot, max, min, sin } = Math

export const calm = () => ({ man: 0, next: 13, omen: 7, last: '', heard: '', used: {}, act: null, search: null })

let doorways
each(() => (doorways = ways.map((w, id) => ({ ...w, id }))))
const awake = (s, within) => s.dead.some((u) => u.hp > 0 && !['sleep', 'dig', 'tear'].includes(u.state) && distance(u, s.p) < within)
const alight = (s) => (map.current ? s.lift === 'dead' : s.power) && s.out <= 0
// The lamp fails, and the lamps on the wall with it.
export function fail(s, seconds) {
  s.p.dark = max(s.p.dark, seconds)
  s.out = max(s.out, seconds)
}

// --- number nine ---------------------------------------------------------------
// He is not in his bed. He hurts nobody and nobody down there touches him. He
// goes to where something is missing, and he does not wait.
function wanted(s) {
  if (s.power) return s.lift !== 'dead' ? cage : s.tone && machine ? machine : call
  if (s.fuses >= 3) return engine
  // The nearest fuse, through doors you have not opened yet as well.
  const from = flow(new Uint16Array(cols * rows), s.p.x, s.p.z, s.doors.map(ajar))
  let best = null
  spots.forEach((v, i) => {
    if (s.spots[i].item !== 'fuse') return
    const d = lowest(from, v)
    if (!best || d < best.d) best = { x: v.x, z: v.z, d }
  })
  return best
}
const ajar = (d) => ({ ...d, barred: 0, locked: false })
function lowest(field, v) {
  let best = limit
  const i = cellOf(v.x, v.z)
  for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) best = min(best, field[i + a + b * cols] ?? limit)
  return best
}
// Room for a man to stand without a table in his hip.
const roomy = (x, z) => [-1.6, 0, 1.6].every((a) => [-1.6, 0, 1.6].every((b) => walkable(x + a * cell, z + b * cell)))

// Looking for a place takes a few steps, so that no single one is long.
function lookFor(s) {
  const f = s.fear,
    p = s.p
  if (!f.search) {
    const to = wanted(s)
    if (!to) return false
    f.search = { way: flow(new Uint16Array(cols * rows), to.x, to.z, s.doors.map(ajar)), left: 46, best: null, to }
  }
  const q = f.search
  for (let n = 0; n < 4 && q.left > 0; n++, q.left--) {
    const a = s.rng() * 2 * PI,
      d = 4.5 + 8.5 * s.rng(),
      x = p.x + sin(a) * d,
      z = p.z - cos(a) * d
    const i = cellOf(x, z)
    if (!(q.way[i] < limit) || doorOf[i] >= 0 || !roomy(x, z)) continue
    const v = scene(s, q.way, x, z)
    if (v && (!q.best || v.worth > q.best.worth)) q.best = v
  }
  if (q.left > 0) return null
  f.search = null
  if (!q.best) return false
  s.nine = { kind: 'nine', id: -9, hp: 1, gone: 0, high: 0, look: 0, seed: 0.37, y: 0, pace: 0, t: 0, seen: 0, lost: 0, way: q.way, to: q.to, told: false, ...q.best.start }
  return true
}
// What you would see if he set out from here.
function scene(s, way, x, z) {
  const p = s.p,
    at = { x, z },
    view = (v) => sees(p.x, p.z, v.x, v.z, s.doors)
  const d = distance(at, p),
    off = abs(wrap(bearing(p, at) - p.yaw)),
    first = view(at)
  // Nobody appears before your eyes.
  if (first && (d < 5.5 || (off < 0.85 && (d < 10.5 || lit(s, at))))) return null
  let v = at,
    shown = 0,
    hidden = 0,
    near = 99,
    after = false
  for (let i = 0; i < 18; i++) {
    const next = ahead(way, v.x, v.z, 2)
    if (!next || (next.x === v.x && next.z === v.z)) break
    v = next
    const door = doorOf[cellOf(v.x, v.z)]
    if (door >= 0 && (s.doors[door].barred || s.doors[door].locked)) break
    if (view(v)) {
      if (after) break
      shown++
      near = min(near, distance(v, p))
    } else if (shown) after = true
    else if (++hidden > 5) return null
  }
  if (shown < 3 || near < 4.2) return null
  const cross = !first
  // Best: across the end of what you can see, once, and gone.
  const worth = (after ? 2 : 0) + (cross ? 1.4 : off > 0.85 && off < 2.1 ? 1 : 0) - abs(near - 7.5) * 0.12 + s.rng() * 1.2
  const to = ahead(way, x, z, 4) ?? at
  return { worth, start: { x, z, yaw: bearing(at, to), state: cross ? 'lead' : 'stand' } }
}

function nine(s) {
  const u = s.nine,
    p = s.p
  u.t += step
  const d = distance(u, p),
    look = seen(s, u),
    clear = look && (lit(s, u, 0.45) || alight(s))
  // Shot at, he is not there. He remembers it.
  if (s.events.some((e) => e.kind === 'shot') && look && abs(wrap(bearing(p, u) - p.yaw)) < 0.05 + 0.3 / max(1, d)) {
    s.fear.used.nine = (s.fear.used.nine ?? 0) + 2
    return leave(s)
  }
  if (clear && !u.told) {
    u.told = true
    tell(s, 'nine', { how: 'seen', x: u.x, z: u.z, d })
  }
  if (d < 2.5 && !['point', 'peer', 'back'].includes(u.state)) return leave(s)
  const turn = (yaw, rate) => (u.yaw = wrap(u.yaw + clamp(wrap(yaw - u.yaw), -rate * step, rate * step)))
  switch (u.state) {
    case 'stand':
      u.pace = 0
      u.seen += clear ? step : 0
      // He lets you know, once.
      if (u.t > 2.2 && !u.told && !u.called) {
        u.called = true
        tell(s, 'nine', { how: 'here', x: u.x, z: u.z })
      }
      if (u.seen > 0.8 || u.t > 11) u.state = 'lead'
      return
    case 'lead': {
      // A nailed door does not stop him, but he will not show you how.
      const next = ahead(u.way, u.x, u.z, 5),
        id = next ? doorOf[cellOf(next.x, next.z)] : -1,
        door = s.doors[id]
      const there = !next || lowest(u.way, u) < 8
      u.lost = look ? 0 : u.lost + step
      if (there || (door && shut(door) && (door.barred || door.locked) && look)) {
        u.pace = 0
        turn(there ? bearing(u, u.to) : bearing(u, ways[id]), 3)
        u.rest = (u.rest ?? 0) + step
        if (clear) u.seen += step
        if (u.rest > 26 || (u.told && clear && u.rest > 3.2)) return leave(s)
        return
      }
      if (door && shut(door) && !door.barred && !door.locked && distance(ways[id], u) < 1.1) {
        door.open = true
        door.slow = 0.35
        tell(s, 'door', { id, x: ways[id].x, z: ways[id].z, how: 'creep' })
      }
      // Slow where he turns, or he would circle what he is after.
      const to = bearing(u, next)
      u.pace += (1.22 * max(0.12, cos(wrap(to - u.yaw))) - u.pace) * 0.08
      turn(to, 3.2)
      u.x += sin(u.yaw) * u.pace * step
      u.z -= cos(u.yaw) * u.pace * step
      // The feet, bare and wet.
      u.trod = (u.trod ?? 0) + u.pace * step
      if (u.trod > 0.66) {
        u.trod = 0
        u.left = !u.left
        tell(s, 'tread', { x: u.x, z: u.z, yaw: u.yaw, left: u.left, d })
      }
      // Nobody followed.
      if (u.lost > 9) s.nine = null
      return
    }
    case 'point':
      u.pace = 0
      if (u.t > 1.05) return leave(s)
      return
    case 'peer':
      u.seen += clear ? step : 0
      if (u.seen > 0.85 || d < 1.7 || u.t > 15) u.state = 'back'
      return
    case 'back': {
      const h = holes[u.hole]
      u.pace = 1.4
      u.x -= h.nx * 1.4 * step
      u.z -= h.nz * 1.4 * step
      if ((u.x - h.x) * -h.nx + (u.z - h.z) * -h.nz > 2.3) s.nine = null
    }
  }
}
function leave(s) {
  const u = s.nine
  tell(s, 'nine', { how: 'gone', x: u.x, z: u.z })
  fail(s, 0.42)
  s.nine = null
}

// --- turns ------------------------------------------------------------------------
// Each answers false when this is not the place for it, null when it needs
// another moment to find out.
const about = (s, list, lo, hi) => list.filter((v) => distance(v, s.p) > lo && distance(v, s.p) < hi)
const pick = (s, list) => list[floor(s.rng() * list.length)]
const turns = {
  // Somebody walks where nobody should be.
  nine: { odds: 5, go: lookFor },
  // The lamp goes out. When it comes back he stands before you and points.
  dark: {
    odds: 1.1,
    most: 2,
    go(s) {
      const p = s.p
      if (s.round < 1 || !lampAt(s) || p.hp < 35 || p.cell < 0.1 || p.act || !wanted(s)) return false
      if (ray(p.x, 1, p.z, sin(p.yaw), 0, -cos(p.yaw), 4, s.doors) < 3.1) return false
      tell(s, 'nine', { how: 'dark', x: p.x, z: p.z })
      fail(s, 1.7)
      s.fear.act = { kind: 'dark', t: 0 }
      return true
    },
    run(s, a) {
      if (a.t < 1.62) return true
      const p = s.p,
        d = 2.45,
        x = p.x + sin(p.yaw) * d,
        z = p.z - cos(p.yaw) * d
      if (ray(p.x, 1, p.z, sin(p.yaw), 0, -cos(p.yaw), 4, s.doors) < d + 0.35 || !roomAt(x, z)) return false
      const to = wanted(s),
        way = flow(new Uint16Array(cols * rows), to.x, to.z, s.doors.map(ajar)),
        next = ahead(way, p.x, p.z, 14) ?? to
      s.nine = { kind: 'nine', id: -9, hp: 1, gone: 0, high: 0, look: 0, seed: 0.37, x, y: 0, z, yaw: wrap(p.yaw + PI), pace: 0, t: 0, seen: 0, told: true, state: 'point', aim: { x: next.x, z: next.z }, way, to }
      tell(s, 'nine', { how: 'face', x, z })
      return false
    },
  },
  // A face behind the boards.
  peer: {
    odds: 2,
    go(s) {
      const h = pick(s, about(s, holes, 2.6, 9).filter((v) => s.holes[v.id].boards > 1 && !s.holes[v.id].busy && !s.dead.some((u) => u.hole === v.id) && sees(s.p.x, s.p.z, v.x + v.nx * 0.3, v.z + v.nz * 0.3, s.doors) && !lit(s, { x: v.x + v.nx * 0.2, z: v.z + v.nz * 0.2 }, 0.6)))
      if (!h) return false
      s.nine = { kind: 'nine', id: -9, hp: 1, gone: 0, high: 0, look: 0, seed: 0.37, x: h.x - h.nx * 0.5, y: 0, z: h.z - h.nz * 0.5, yaw: bearing({ x: 0, z: 0 }, { x: h.nx, z: h.nz }), pace: 0, t: 0, seen: 0, told: false, state: 'peer', hole: h.id }
      tell(s, 'nine', { how: 'here', x: h.x, z: h.z })
      return true
    },
  },
  // One of those who only lie there sits up.
  sit: {
    odds: 3,
    go(s) {
      const u = pick(s, about(s, s.dead, 2.2, 7.5).filter((v) => v.state === 'sleep' && v.bed && !v.prone && !v.sits && sees(s.p.x, s.p.z, v.x, v.z, s.doors) && !lit(s, v, 0.5)))
      if (!u) return false
      u.sits = { q: 0, t: 0, lit: 0, down: false }
      tell(s, 'sit', { id: u.id, x: u.x, z: u.z })
      return true
    },
  },
  // A wheelchair comes out of the dark, slowly.
  roll: {
    odds: 2,
    go(s) {
      const list = about(s, s.chairs, 2.6, 9).flatMap((c) =>
        [1, -1].flatMap((k) => {
          const x = sin(c.turn) * k,
            z = cos(c.turn) * k,
            free = ray(c.x, 0.5, c.z, x, 0, z, 4, s.doors)
          return free > 1.9 && sees(s.p.x, s.p.z, c.x, c.z, s.doors) ? [{ c, x, z, free }] : []
        }),
      )
      const v = pick(s, list)
      if (!v) return false
      const go = min(1.15, 0.45 + v.free * 0.16)
      v.c.vx = v.x * go
      v.c.vz = v.z * go
      v.c.spin = (s.rng() - 0.5) * 0.5
      return true
    },
  },
  // A door falls shut, or opens on nothing.
  slam: {
    odds: 2,
    go(s) {
      const w = pick(s, about(s, doorways, 2.4, 11).filter((v) => ['door', 'double'].includes(v.kind) && s.doors[v.id].open && !s.doors[v.id].broken && !nobody(s, v) && reached(s.field, v.x, v.z)))
      if (!w) return false
      const d = s.doors[w.id]
      d.open = false
      d.slow = 4
      tell(s, 'door', { id: w.id, x: w.x, z: w.z, how: 'slam' })
      return true
    },
  },
  creep: {
    odds: 2.4,
    go(s) {
      const w = pick(s, about(s, doorways, 2.6, 9).filter((v) => ['door', 'double'].includes(v.kind) && shut(s.doors[v.id]) && !s.doors[v.id].barred && !s.doors[v.id].locked && sees(s.p.x, s.p.z, v.x - (v.axis === 'x' ? Math.sign(v.x - s.p.x) * 0.4 : 0), v.z - (v.axis === 'z' ? Math.sign(v.z - s.p.z) * 0.4 : 0), s.doors)))
      if (!w) return false
      const d = s.doors[w.id]
      d.open = true
      d.slow = 0.16
      tell(s, 'door', { id: w.id, x: w.x, z: w.z, how: 'creep' })
      return true
    },
  },
  // Whoever is locked in there has heard you.
  cell: {
    odds: 6,
    go(s) {
      const w = about(s, doorways, 0, 4.2).find((v) => v.cell && shut(s.doors[v.id]) && roomAt(s.p.x, s.p.z)?.id === v.b)
      if (!w) return false
      s.fear.act = { kind: 'cell', t: 0, id: w.id, left: 3 + floor(s.rng() * 3), at: 0 }
      return true
    },
    run(s, a) {
      if (a.t < a.at) return true
      const w = ways[a.id]
      if (!shut(s.doors[a.id])) return false
      tell(s, 'bang', { x: w.x, z: w.z, id: a.id })
      a.at = a.t + 0.32 + s.rng() * 0.5
      return --a.left > 0
    },
  },
  // Wet feet come to you across the floor. Only the feet.
  prints: {
    odds: 1.6,
    most: 2,
    go(s) {
      const p = s.p
      if (!lampAt(s) || p.moving > 0.5) return false
      for (let i = 0; i < 12; i++) {
        const a = p.yaw + (s.rng() - 0.5) * 0.7,
          d = 4.6 + s.rng() * 2.6,
          x = p.x + sin(a) * d,
          z = p.z - cos(a) * d
        if (!walkable(x, z) || !reached(s.field, x, z) || !sees(p.x, p.z, x, z, s.doors, 1.6, 0.2)) continue
        s.fear.act = { kind: 'prints', t: 0, x, z, at: 0.3, left: false }
        return true
      }
      return false
    },
    run(s, a) {
      if (a.t < a.at) return true
      const p = s.p,
        d = hypot(p.x - a.x, p.z - a.z)
      if (d < 1.25 || a.t > 14) {
        // They stop. Then nothing at all, and then a breath.
        if (!a.end) {
          a.end = true
          a.at = a.t + 1.5
          return true
        }
        tell(s, 'omen', { what: 'breath', x: a.x, z: a.z })
        return false
      }
      const to = ahead(s.field, a.x, a.z, 3) ?? p,
        yaw = bearing(a, d < 2 ? p : to)
      a.left = !a.left
      a.x += sin(yaw) * 0.56
      a.z -= cos(yaw) * 0.56
      const k = a.left ? -0.09 : 0.09
      tell(s, 'print', { x: a.x + cos(yaw) * k, z: a.z + sin(yaw) * k, yaw, left: a.left })
      a.at = a.t + 0.52
      return true
    },
  },
  // Something goes over you, on the other side of the ceiling.
  above: {
    odds: 2.4,
    go(s) {
      const a = s.rng() * 2 * PI
      s.fear.act = { kind: 'above', t: 0, x: s.p.x - sin(a) * 6, z: s.p.z + cos(a) * 6, dx: sin(a), dz: -cos(a), at: 0, n: 0 }
      return true
    },
    run(s, a) {
      if (a.t < a.at) return true
      // It stops over your head for a moment. Then it goes on.
      const near = a.n === 11
      tell(s, 'above', { x: a.x, z: a.z, n: a.n })
      a.x += a.dx * 0.52
      a.z += a.dz * 0.52
      a.at = a.t + (near ? 1.9 : 0.13 + s.rng() * 0.12)
      return ++a.n < 25
    },
  },
}
const nobody = (s, w) => s.men.some((p) => hypot(p.x - w.x, p.z - w.z) < 1.3) || s.dead.some((u) => u.hp > 0 && distance(u, w) < 1.3) || s.chairs.some((c) => distance(c, w) < 1)
export const kinds = Object.keys(turns)

// Small things that are not there when you look again.
function omens(s) {
  const f = s.fear
  if (s.time < f.omen) return
  f.omen = s.time + 14 + s.rng() * 22
  if (!s.tone || awake(s, 14)) return
  const list = ['knock', 'steps', 'breath', 'drag', 'flicker', 'door', 'hum'].filter((k) => k !== f.heard)
  const what = (f.heard = pick(s, list))
  const a = s.p.yaw + PI + (s.rng() - 0.5) * 2
  if (what === 'flicker') s.p.dark = max(s.p.dark, 0.12)
  tell(s, 'omen', { what, x: s.p.x + sin(a) * 7, z: s.p.z - cos(a) * 7 })
}

// Whose turn it is to be frightened.
export function victim(s) {
  const f = s.fear
  if (s.men.length > 1 && !s.nine && !f.act && !f.search && (s.time >= f.next || !upright(s.men[f.man]))) {
    const list = s.men.filter(upright)
    if (list.length) f.man = pick(s, list).id
  }
  return s.men[f.man]
}
// `force` makes one happen now, for the tests and for whoever takes pictures.
export function haunt(s, force) {
  const f = s.fear
  s.out = max(0, s.out - step)
  if (s.nine) nine(s)
  if (f.act) {
    const a = f.act
    a.t += step
    if (!turns[a.kind].run(s, a)) f.act = null
  }
  omens(s)
  if (force) {
    const done = turns[force].go(s)
    if (done) f.used[force] = (f.used[force] ?? 0) + 1
    return done
  }
  if (f.search) return done(s, 'nine', lookFor(s))
  if (s.time < f.next || s.nine || f.act) return
  f.next = s.time + 1.5
  if (awake(s, 10) || s.p.act || s.phase === 'silence') return
  // What has been seen before comes less often.
  const list = Object.entries(turns)
    .filter(([k, v]) => k !== f.last && (f.used[k] ?? 0) < (v.most ?? 9))
    .map(([k, v]) => ({ k, w: v.odds / (1 + 1.6 * (f.used[k] ?? 0)) }))
  // He is always the first.
  if (!f.last) return done(s, 'nine', turns.nine.go(s))
  for (let n = 0; n < 4 && list.length; n++) {
    let roll = s.rng() * list.reduce((a, v) => a + v.w, 0)
    const i = max(0, list.findIndex((v) => (roll -= v.w) < 0)),
      { k } = list.splice(i, 1)[0]
    if (done(s, k, turns[k].go(s)) !== false) return
  }
}
function done(s, k, answer) {
  const f = s.fear
  if (answer) {
    f.last = k
    f.used[k] = (f.used[k] ?? 0) + 1
    f.next = s.time + (s.phase === 'quiet' ? 17 : 26) + s.rng() * 22
  } else if (answer === false && k === 'nine' && !f.last && s.time > 40) f.last = 'none'
  return answer
}

// A sleeper who sits up, looks at you, and lies down again.
export function sitting(s, u) {
  const v = u.sits
  if (!v) return
  v.t += step
  if (seen(s, u) && (lit(s, u, 0.45) || alight(s))) v.lit += step
  v.down ||= v.lit > 1.9 || v.t > 24
  v.q = clamp(v.q + (v.down ? -step / 1.7 : step / 1.3), 0, 1)
  if (v.down && v.q <= 0) u.sits = null
}
