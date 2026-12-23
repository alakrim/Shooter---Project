import { cage, call, engine, gaps, holes, machine, map, props, rooms, spots, start, ways } from './plan.js'
import { ahead, body, cellOf, cols, doorOf, flow, limit, move, open, ray, reached, roomAt, rows, sees, shut, walkable } from './ground.js'
import { club, stats } from './arms.js'
import { notes as papers } from './notes.js'
import { anyone, as, clamp, distance, eye, inside, lampAt, lit, seen, step, tell, upright, wrap } from './senses.js'
import { calm, haunt, sitting, victim } from './dread.js'
import { deal, earn, fresh, pay, purse, trade, wares } from './trade.js'
import { standing, wheels } from './wheels.js'

// Everything that happens in the cellar, sixty times a second and without a
// screen. The view reads this state; it never changes it. One man goes down,
// or two: `s.men`, and `s.p` is the one the rules are about just now.
const { PI, abs, atan2, cos, exp, floor, hypot, max, min, round, sin, sqrt } = Math
export { as, distance, eye, lampAt, lit, step, upright }
const far = { x: -200, z: -200 }

function random(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// --- the dead ----------------------------------------------------------------
// Speeds in metres a second. `wind` is the warning before a blow lands.
export const kinds = {
  walker: { hp: (n) => 88 + 14 * n, speed: [0.72, 1.15], reach: 1.05, hurt: 24, wind: 0.5, rest: 0.8, turn: 2.8, bang: 12 },
  runner: { hp: (n) => 58 + 9 * n, speed: [3.7, 4.3], reach: 1.1, hurt: 16, wind: 0.3, rest: 0.5, turn: 5.5, bang: 9 },
  dodger: { hp: (n) => 74 + 10 * n, speed: [2.3, 2.7], reach: 1.1, hurt: 20, wind: 0.34, rest: 0.6, turn: 6, bang: 0 },
  crawler: { hp: (n) => 42 + 7 * n, speed: [2.9, 3.4], reach: 0.95, hurt: 14, wind: 0.24, rest: 0.55, turn: 9, bang: 6 },
  stoker: { hp: (n) => 620 + 130 * n, speed: [1.25, 1.35], reach: 1.5, hurt: 48, wind: 0.75, rest: 1.1, turn: 1.9, bang: 400 },
  matron: { hp: () => 320, speed: [2.5, 2.7], reach: 1.15, hurt: 42, wind: 0.05, rest: 0.4, turn: 12, bang: 400 },
}
// Parts of a body, as bits in `gone`.
export const part = { head: 1, armL: 2, armR: 4, legL: 8, legR: 16 }
const limbs = ['head', 'armL', 'armR', 'legL', 'legR']

// Who comes in a round, in order. The first ones teach you the new one.
export function wave(n, rng = () => 0.5, men = 1) {
  const count = {
    walker: min(18, 3 + round(n * 1.7)),
    crawler: n < 2 ? 0 : min(9, 1 + floor((n - 2) * 0.9)),
    runner: n < 3 ? 0 : min(10, 1 + floor((n - 3) * 1.1)),
    dodger: n < 4 ? 0 : min(8, 1 + floor((n - 4) * 0.8)),
    stoker: n >= 5 && n % 3 === 2 ? 1 + floor(n / 9) : 0,
  }
  const rest = []
  // For two men more of them, but not twice as many.
  for (const [k, c] of Object.entries(count)) for (let i = 0; i < (men > 1 && k !== 'stoker' ? round(c * 1.6) : c); i++) rest.push(k)
  for (let i = rest.length - 1; i > 0; i--) {
    const j = floor(rng() * (i + 1))
    ;[rest[i], rest[j]] = [rest[j], rest[i]]
  }
  // Two slow ones open every round.
  for (let i = 0; i < 2; i++) {
    const k = rest.indexOf('walker', i)
    if (k > i) [rest[i], rest[k]] = [rest[k], rest[i]]
  }
  return rest
}
// How long it takes to get up.
export const rising = 2.5
export const together = (n, men = 1) => (men > 1 ? min(13, 5 + round(n * 1.2)) : min(10, 3 + n))

// How somebody lies on a bed or a floor. On his back he looks at his own feet,
// on his face the way his head points.
export function lying(b) {
  const h = sin(b.id * 419.3) * 43758.5
  return { yaw: wrap(PI - (b.turn * PI) / 180), y: b.dead ? 0.6 : 0, prone: !b.dead && h - floor(h) < 0.4 }
}
let serial = 0
export function rise(s, kind, x, z, state, more = {}) {
  const k = kinds[kind],
    hp = k.hp(s.round)
  const u = {
    id: ++serial, kind, x, z, y: 0, yaw: 0, hp, full: hp, state, t: 0, gone: 0, low: false, high: 0,
    speed: k.speed[0] + (k.speed[1] - k.speed[0]) * s.rng(), pace: 0, seed: s.rng(), look: s.rng() * 4 | 0, cd: 0, calm: 0, wait: 0, vx: 0, vz: 0,
    limb: { head: hp * 0.55, armL: hp * 0.42, armR: hp * 0.42, legL: hp * 0.6, legR: hp * 0.6 },
    ...more,
  }
  u.yaw = more.yaw ?? s.rng() * 2 * PI
  s.dead.push(u)
  return u
}

// --- the game ----------------------------------------------------------------
const newcomer = (id, at) => ({
  id, ...at, pitch: 0, vx: 0, vz: 0, hp: 100, breath: 1, spent: false, lamp: true, cell: 1, cells: 0, dressings: 1, slot: 0, cd: 0, load: 0, swing: 0, swap: 0,
  full: 100, money: pay.start, earned: 0, paid: 0, tonics: {}, guns: [{ ...fresh('revolver'), spare: 24 }], moving: 0, running: false, bob: 0, hurt: -9, spared: -9, by: null, dark: 0, act: null,
  // Seconds left on the floor; the time he was lost; who is bent over him.
  down: 0, out: 0, helped: -9, killed: 0, shots: 0, hits: 0, offer: null,
})
// The second one stands next to the first.
function arrival(id) {
  if (!id) return start
  for (const d of [0.9, 1.2, 1.5, 0.7]) for (const a of [PI / 2, -PI / 2, PI, 2.4, -2.4, 0.8, -0.8, 0]) {
    const x = start.x + sin(start.yaw + a) * d,
      z = start.z - cos(start.yaw + a) * d
    if (open(x, z) && ray(start.x, 0.5, start.z, x - start.x, 0, z - start.z, 1) >= 1) return { ...start, x, z }
  }
  return start
}
export function create(seed = floor(Math.random() * 2 ** 32), men = 1) {
  const rng = random(seed)
  serial = 0
  const s = {
    seed, rng, tick: 0, time: 0, round: 0, phase: 'quiet', until: 46, queue: [], next: 0, killed: 0, shots: 0, hits: 0, over: null,
    p: null, men: Array.from({ length: men }, (_, id) => newcomer(id, arrival(id))),
    doors: ways.map((d) => ({ open: d.kind === 'arch', broken: d.kind === 'arch', barred: d.barred ?? 0, locked: !!(d.power || d.cell || d.price), price: d.price ?? 0, hp: { iron: 320, gate: 240, double: 130, heap: 1 }[d.kind] ?? 100, swing: d.kind === 'arch' ? 1 : 0 })),
    holes: holes.map((h, i) => ({ boards: i < 3 ? 3 : 1 + floor(rng() * 4), busy: 0 })),
    spots: spots.map(() => ({ open: false, item: null, at: 0 })),
    dead: [], events: [], fuses: 0, power: false, tone: true, lift: 'dead', liftAt: 0, notes: 0, field: null, fields: [], sister: { next: 0 }, noise: 0, chairs: standing(), fear: calm(), nine: null, out: 0, cells: [], shop: purse(),
  }
  s.p = s.men[0]
  s.fields = s.men.map(() => new Uint16Array(cols * rows))
  s.field = s.fields[0]
  // Three fuses in three rooms. One of them is always behind something that
  // has to be paid for first.
  for (const from of map.fuses) {
    const away = spots.filter((v) => from.includes(v.room))
    s.spots[away[floor(rng() * away.length)].id].item = 'fuse'
  }
  s.shop.hatch.at = map.first[floor(rng() * map.first.length)]
  // Some of those who lie about are only lying about.
  for (const b of props) {
    if ((b.dead || b.kind === 'body') && rng() < (b.room === 'chapel' ? 0.75 : 0.45)) {
      const l = lying(b)
      rise(s, 'walker', b.x, b.z, 'sleep', { yaw: l.yaw, prone: l.prone, bed: l.y, y: l.y, prop: b.id })
    }
  }
  for (const m of s.men) flow(s.fields[m.id], m.x, m.z, s.doors)
  return s
}

function loud(s, x, z, r) {
  if (s.guest) return
  s.noise = max(s.noise, r)
  for (const u of s.dead) if (u.state === 'sleep' && hypot(u.x - x, u.z - z) < r * 0.45 && comes(s, u)) wake(s, u)
}
// Is there a way from him to you? Not from behind a locked gate. A bed or the
// floor under a table is no place to walk, so look around it as well.
function comes(s, u) {
  if (['dig', 'tear', 'climb', 'drop'].includes(u.state)) return true
  for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) if (inside(s, u.x + i * 0.25, u.z + j * 0.25)) return true
  return false
}
function wake(s, u) {
  u.state = 'rise'
  u.t = 0
  u.start = { x: u.x, z: u.z, yaw: u.yaw, y: u.y }
  u.stand = null
  if (u.bed) {
    // He gets out on your side if there is room.
    const spots = [-0.98, 0.98].map((k) => ({ x: u.x + cos(u.yaw) * k, z: u.z + sin(u.yaw) * k })).sort((a, b) => distance(a, s.p) - distance(b, s.p))
    const at = spots.find((v) => walkable(v.x, v.z)) ?? spots[0]
    u.stand = { ...at, yaw: atan2(at.x - u.x, u.z - at.z) }
  } else {
    // Up from the floor he ends where his feet are, or his hands.
    const k = u.prone ? -0.85 : 0.75
    const at = { x: u.x + sin(u.yaw) * k, z: u.z - cos(u.yaw) * k }
    u.slip = !walkable(at.x, at.z)
    if (!u.slip) Object.assign(u, at)
  }
  tell(s, 'rise', { id: u.id, x: u.x, z: u.z, bed: u.bed })
}

export function hurt(s, amount, from) {
  const p = s.p
  if (s.over || p.hp <= 0 || s.time < p.spared) return
  p.hp -= amount
  p.hurt = s.time
  p.by = from ? atan2(from.x - p.x, p.z - from.z) : null
  p.act = null
  tell(s, 'hurt', { amount, x: p.x, z: p.z, kind2: from?.kind })
  if (p.hp <= 0 && p.tonics.ration) {
    // Not yet. Whoever stands around you did not expect it either.
    delete p.tonics.ration
    p.hp = 60
    p.spared = s.time + 2.4
    for (const u of s.dead)
      if (u.hp > 0 && distance(u, p) < 4.5 && ['hunt', 'attack', 'leap', 'dodge', 'howl', 'charge'].includes(u.state) && u.kind !== 'matron') {
        const a = atan2(u.x - p.x, p.z - u.z)
        Object.assign(u, { state: 'reel', t: -0.7, y: 0, kx: sin(a) * 16, kz: -cos(a) * 16 })
      }
    tell(s, 'again', { x: p.x, z: p.z })
  }
  if (p.hp <= 0) {
    p.hp = 0
    p.slain = from?.kind ?? null
    if (s.men.some((m) => m !== p && upright(m))) return fall(s, p)
    s.over = 'dead'
    s.by = p.slain
    tell(s, 'over', { how: 'dead' })
  }
}

// --- the other one -----------------------------------------------------------
// Whoever goes down while the other still stands is not dead yet. He lies
// there with his lamp and his pistol until somebody kneels next to him.
export const bleeds = 45
const mends = 3.4
function fall(s, p) {
  Object.assign(p, { down: bleeds, load: 0, swing: 0, vx: 0, vz: 0, running: false, moving: 0, helped: -9 })
  const side = p.guns.findIndex((g) => stats(g).side)
  if (side >= 0) p.slot = side
  tell(s, 'down', { x: p.x, z: p.z, who: p.slain })
}
function lift(s, man) {
  Object.assign(man, { down: 0, hp: 45, hurt: s.time, by: null, spared: s.time + 2, swap: 0.6 })
  tell(s, 'up', { x: man.x, z: man.z, man: man.id, by: s.p.id })
}
// The Bureau pays for every tag. It does not ask whose.
function lose(s, p) {
  Object.assign(p, { down: 0, out: s.time, act: null, offer: null })
  tell(s, 'lost', { x: p.x, z: p.z })
  for (const m of s.men) if (upright(m)) as(s, m, () => earn(s, pay.kill, 'tag'))
}
// He wakes up where he came in. Nobody has told him how he got there.
function wakes(s, p) {
  const { id, money, earned, paid, killed, shots, hits } = p
  Object.assign(p, newcomer(id, arrival(id)), { money: round(money / 100) * 50, earned, paid, killed, shots, hits, spared: s.time + 3 })
  flow(s.fields[id], p.x, p.z, s.doors)
  tell(s, 'back', { x: p.x, z: p.z })
}

// --- what a hand can reach ---------------------------------------------------
// The thing in front of you, what it would do and how long it takes to hold.
export function reachable(s) {
  const p = s.p,
    best = { score: 0.62, it: null }
  const offer = (x, z, it, reach = 1.5, wide = 0.95, weight = 1) => {
    const d = hypot(x - p.x, z - p.z)
    if (d > reach) return
    const off = d < 0.35 ? 0 : abs(wrap(atan2(x - p.x, p.z - z) - p.yaw))
    if (off > wide) return
    const score = (d * 0.32 + off * 0.3) * weight
    if (score < best.score) Object.assign(best, { score, it })
  }
  ways.forEach((w, id) => {
    const d = s.doors[id]
    if (w.kind === 'arch' || d.broken || abs(w.x - p.x) > 2.4 || abs(w.z - p.z) > 2.4) return
    // Aim at the nearest part of the leaf, not its middle.
    const x = w.axis === 'z' ? clamp(p.x, w.x0 + 0.2, w.x1 - 0.2) : w.x,
      z = w.axis === 'x' ? clamp(p.z, w.z0 + 0.2, w.z1 - 0.2) : w.z
    if (d.barred > 0) offer(x, z, { kind: 'pry', id, need: d.barred, text: w.kind === 'heap' ? 'Clear the way' : 'Break it open' })
    else if (d.price) return
    else if (d.locked) offer(x, z, { kind: 'none', id, need: 0, text: w.power ? 'No power' : 'Locked. Something is in there' })
    else if (!d.open) offer(x, z, { kind: 'open', id, need: 0, text: 'Open' })
    else if (w.kind !== 'heap' && hypot(p.x - w.x, p.z - w.z) > 0.62) offer(w.x, w.z, { kind: 'shut', id, need: 0, text: 'Shut the door' }, 1.5, 0.8)
  })
  spots.forEach((v, id) => {
    if (!s.spots[id].open) offer(v.x, v.z, { kind: 'search', id, need: 0.8, text: 'Search' })
  })
  wares(s, offer)
  holes.forEach((h, id) => {
    const at = s.holes[id]
    if (at.boards < 5 && !s.dead.some((u) => u.hole === id && u.state === 'climb')) offer(h.x, h.z, { kind: 'nail', id, need: 0.85, text: 'Nail it shut' }, 1.45, 0.7)
  })
  if (!s.power) offer(engine.x, engine.z, s.fuses < 3 ? { kind: 'none', need: 0, text: map.goal.lacks[s.fuses] } : { kind: 'start', need: 4, text: map.goal.start }, 1.8)
  else if (s.tone) offer(machine.x, machine.z, { kind: 'stop', need: 5, text: map.goal.stop }, 1.8)
  for (const m of s.men) if (m !== p && m.down) offer(m.x, m.z, { kind: 'help', id: m.id, need: mends * (p.tonics.steady ? 0.62 : 1), text: 'Help your comrade up' }, 1.7, 1.3, 0.3)
  if (s.power && s.lift === 'here') {
    const others = s.men.filter((m) => m !== p)
    if (others.some((m) => upright(m) && distance(m, cage) > 2.8)) offer(cage.x, cage.z, { kind: 'none', need: 0, text: 'Not without your comrade' }, 2)
    else offer(cage.x, cage.z, others.some((m) => !upright(m)) ? { kind: 'leave', need: 4, text: 'Go without your comrade' } : { kind: 'leave', need: 1.6, text: map.goal.go }, 2)
  }
  if (s.power && s.lift === 'dead') offer(call.x, call.z, { kind: 'call', need: map.call ? 0.6 : 0, text: map.goal.call }, 2)
  return best.it
}
function loot(s, id) {
  const p = s.p,
    at = s.spots[id]
  let item = at.item
  at.item = null
  if (!item) {
    const g = p.guns.reduce((a, b) => (a.spare / stats(a).spare < b.spare / stats(b).spare ? a : b))
    const thin = 1 - g.spare / stats(g).spare
    const odds = { rounds: 34 + 50 * thin, dressing: p.dressings ? 7 : p.hp < 60 ? 30 : 16, cell: p.cells ? 5 : p.cell < 0.4 ? 40 : 15, note: s.notes < papers[map.id].length ? 13 : 0, coins: 12, rat: 5, nothing: 9 }
    let roll = s.rng() * Object.values(odds).reduce((a, b) => a + b)
    item = Object.keys(odds).find((k) => (roll -= odds[k]) < 0) ?? 'nothing'
  }
  const v = spots[id]
  if (item === 'fuse') s.fuses++
  if (item === 'dressing') p.dressings = min(3, p.dressings + 1)
  if (item === 'cell') p.cells = min(3, p.cells + 1)
  let gun
  if (item === 'rounds') {
    // Whatever you are shortest of.
    const g = p.guns.reduce((a, b) => (a.spare / stats(a).spare < b.spare / stats(b).spare ? a : b))
    g.spare = min(stats(g).spare, g.spare + stats(g).found)
    gun = g.id
  }
  if (item === 'coins') earn(s, pay.find, 'find')
  tell(s, 'loot', { item, gun, x: v.x, z: v.z, spot: id, note: item === 'note' ? s.notes++ : undefined })
}
function perform(s, it) {
  const p = s.p,
    d = s.doors[it.id]
  // Whose hands are somewhere else only sees them move; see pair.js.
  if (s.guest) return
  if (deal(s, it)) return
  if (it.kind === 'help') return lift(s, s.men[it.id])
  if (it.kind === 'pry') {
    d.barred = 0
    d.open = true
    if (ways[it.id].kind === 'heap') d.broken = true
    tell(s, 'door', { id: it.id, x: ways[it.id].x, z: ways[it.id].z, how: 'pry' })
    loud(s, p.x, p.z, 14)
  }
  if (it.kind === 'open' || it.kind === 'shut') {
    if (it.kind === 'shut' && s.dead.some((u) => u.hp > 0 && distance(u, ways[it.id]) < 0.75)) return
    d.open = it.kind === 'open'
    tell(s, 'door', { id: it.id, x: ways[it.id].x, z: ways[it.id].z, how: it.kind })
  }
  if (it.kind === 'search') {
    Object.assign(s.spots[it.id], { open: true, at: s.round })
    loot(s, it.id)
  }
  if (it.kind === 'nail') {
    s.holes[it.id].boards++
    tell(s, 'nail', { x: holes[it.id].x, z: holes[it.id].z, id: it.id })
  }
  if (it.kind === 'start') {
    s.power = true
    ways.forEach((w, k) => {
      if (w.power) s.doors[k].locked = false
    })
    tell(s, 'power', { x: engine.x, z: engine.z })
    loud(s, p.x, p.z, 40)
    // It wakes the house.
    s.queue.push(...wave(max(3, s.round), s.rng, s.men.length).slice(0, s.men.length > 1 ? 11 : 7))
    s.phase = 'wave'
  }
  if (it.kind === 'stop') {
    s.tone = false
    s.queue.length = 0
    s.phase = 'silence'
    s.until = 9
    for (const u of s.dead) if (u.hp > 0 && u.kind !== 'matron' && u.state !== 'sleep') die(s, u, 0, 0, 'tone')
    tell(s, 'silence', { x: machine.x, z: machine.z })
  }
  if (it.kind === 'call') {
    s.lift = 'coming'
    s.liftAt = s.time + (s.tone ? 75 : 45)
    // However early you are, the way out is the worst of it.
    s.queue.push(...wave(max(5, s.round + 1), s.rng, s.men.length).slice(0, (9 + max(3, s.round)) * (s.men.length > 1 ? 1.5 : 1)))
    if (s.phase === 'quiet') s.phase = 'wave'
    const who = ['runner', 'dodger', 'crawler', 'runner']
    s.cells = ways.flatMap((w, id) => (w.cell && s.doors[id].locked ? [{ id, kind: who.splice(floor(s.rng() * who.length), 1)[0] }] : []))
    s.cells.forEach((c, i) => (c.at = s.time + 9 + i * 8))
    tell(s, 'lift', { x: cage.x, z: cage.z, how: 'called' })
  }
  if (it.kind === 'leave') {
    s.over = s.tone ? 'out' : 'done'
    s.gone = s.men.filter(upright).map((m) => m.id)
    tell(s, 'over', { how: s.over })
  }
}

// --- shooting ----------------------------------------------------------------
// Capsules of a body: name, from, to, radius. The view replaces this with the
// bones it actually draws.
export function anatomy(u) {
  const f = { x: sin(u.yaw), z: -cos(u.yaw) },
    r = { x: cos(u.yaw), z: sin(u.yaw) }
  const big = u.kind === 'stoker' ? 1.22 : u.kind === 'matron' ? 1.1 : 1
  const pt = (a, y, b = 0) => [u.x + f.x * a * big + r.x * b * big, u.y + y * big, u.z + f.z * a * big + r.z * b * big]
  const up = u.high > 0.5 ? -1 : 1
  if (u.kind === 'crawler' || u.low || u.state === 'sleep')
    return [
      ['head', pt(0.55, 0.36 * up), pt(0.62, 0.36 * up), 0.13], ['chest', pt(0.32, 0.34 * up), pt(-0.15, 0.32 * up), 0.17],
      ['armL', pt(0.4, 0.3 * up, -0.2), pt(0.75, 0.06 * up, -0.34), 0.06], ['armR', pt(0.4, 0.3 * up, 0.2), pt(0.75, 0.06 * up, 0.34), 0.06],
      ['legL', pt(-0.2, 0.3 * up, -0.12), pt(-0.7, 0.06 * up, -0.3), 0.08], ['legR', pt(-0.2, 0.3 * up, 0.12), pt(-0.7, 0.06 * up, 0.3), 0.08],
    ]
  const lean = u.kind === 'walker' ? 0.14 : u.kind === 'matron' ? 0 : 0.2,
    out = u.state === 'attack' ? 0.5 : 0.24
  return [
    ['head', pt(lean * 1.5, 1.6), pt(lean * 1.5, 1.68), 0.12], ['chest', pt(0, 0.98), pt(lean, 1.4), 0.18],
    ['armL', pt(lean, 1.38, -0.21), pt(out, 1.0, -0.26), 0.06], ['armR', pt(lean, 1.38, 0.21), pt(out, 1.0, 0.26), 0.06],
    ['legL', pt(0, 0.92, -0.1), pt(0, 0.1, -0.12), 0.085], ['legR', pt(0, 0.92, 0.1), pt(0, 0.1, 0.12), 0.085],
  ]
}
// Nearest approach of a ray and a segment: [distance along the ray, gap].
function approach(o, d, a, b) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2],
    wx = o[0] - a[0], wy = o[1] - a[1], wz = o[2] - a[2]
  const uu = ux * ux + uy * uy + uz * uz,
    ud = ux * d[0] + uy * d[1] + uz * d[2],
    wd = wx * d[0] + wy * d[1] + wz * d[2],
    wu = wx * ux + wy * uy + wz * uz
  const den = uu - ud * ud
  let q = den < 1e-9 ? 0 : (wu - wd * ud) / den
  q = clamp(q, 0, 1)
  const t = max(0, q * ud - wd)
  return [t, hypot(o[0] + d[0] * t - a[0] - ux * q, o[1] + d[1] * t - a[1] - uy * q, o[2] + d[2] * t - a[2] - uz * q)]
}
function trace(s, o, d, reach, magnet) {
  const stop = ray(o[0], o[1], o[2], d[0], d[1], d[2], reach, s.doors)
  const found = []
  for (const u of s.dead) {
    if (u.hp <= 0 || u.state === 'dig' || distance(u, { x: o[0], z: o[2] }) > stop + 1.5) continue
    let best = null
    for (const [name, a, b, r] of s.anatomy?.(u) ?? anatomy(u)) {
      if (u.gone & part[name]) continue
      const [t, gap] = approach(o, d, a, b)
      const slack = r + magnet * min(1, t / 6)
      if (t < stop + 0.1 && gap < slack && (!best || gap / slack < best.gap)) best = { u, name, t, gap: gap / slack }
    }
    if (best) found.push(best)
  }
  return { stop, found: found.sort((a, b) => a.t - b.t) }
}
const worth = { head: 3.1, chest: 1, armL: 0.6, armR: 0.6, legL: 0.7, legR: 0.7 }
export function wound(s, u, name, damage, d, how = 'shot', point = null) {
  if (u.hp <= 0) return
  if (s.guest) return
  u.by = s.p.id
  // Whoever hurts him has him.
  if (s.men.length > 1 && upright(s.p)) Object.assign(u, { of: s.p.id, grudge: s.time + 4 })
  const at = { id: u.id, x: u.x, z: u.z, part: name, dx: d[0], dy: d[1], dz: d[2], how, who: u.kind }
  if (point) Object.assign(at, { px: point[0], y: point[1], pz: point[2] })
  // Boiler plate, front and head. The back is only a man's back.
  if (u.kind === 'stoker' && (name === 'chest' || name === 'head')) {
    const back = d[0] * sin(u.yaw) - d[2] * cos(u.yaw) > 0.25
    if (!back) {
      damage *= name === 'head' ? 0.12 : 0.3
      at.plate = true
    } else damage *= 1.7
  }
  if (s.time < s.shop.brandy) damage *= 4
  const total = damage * (at.plate ? 1 : worth[name])
  u.last = name
  u.hp -= total
  u.limb[name] !== undefined && (u.limb[name] -= total)
  tell(s, 'flesh', at)
  if (u.kind === 'matron') {
    if (u.hp <= 0 && !s.tone) return die(s, u, d[0], d[2], how)
    if (u.hp <= 0) return vanish(s, u, 45)
    return
  }
  if (u.state === 'sleep') wake(s, u)
  if (name !== 'chest' && u.limb[name] <= 0 && !(u.gone & part[name]) && !at.plate) {
    u.gone |= part[name]
    tell(s, 'limb', at)
    if (name === 'head') {
      // Now and then the rest of him takes a while to notice.
      if (u.hp > 0 || (how !== 'club' && s.rng() < 0.16)) {
        u.hp = max(u.hp, 1)
        u.state = 'headless'
        u.t = 0
        u.wait = 1.4 + s.rng() * 2
        return
      }
    } else if (name.startsWith('leg') && !u.low && u.kind !== 'crawler' && u.hp > 0) {
      u.low = true
      u.state = 'fall'
      u.t = 0
    }
  }
  if (u.hp <= 0) return die(s, u, d[0], d[2], how)
  // A heavy blow staggers everything but the big one.
  if (total > u.full * 0.28 && u.kind !== 'stoker' && ['hunt', 'attack', 'dodge', 'leap', 'bang'].includes(u.state)) {
    u.state = 'reel'
    u.t = 0
    u.cd = max(u.cd, 0.25)
  }
}
function die(s, u, dx, dz, how) {
  u.hp = 0
  u.state = 'dead'
  u.t = 0
  u.dx = dx
  u.dz = dz
  if (u.hole !== undefined) s.holes[u.hole].busy = max(0, s.holes[u.hole].busy - 1)
  if (how !== 'tone') {
    s.killed++
    s.p.killed++
  }
  tell(s, 'kill', { id: u.id, x: u.x, z: u.z, how, who: u.kind, part: how === 'tone' ? null : u.last, side: !!stats(s.p.guns[s.p.slot]).side })
}
function fire(s, input) {
  const p = s.p,
    g = p.guns[p.slot],
    a = stats(g)
  g.ammo--
  s.shots++
  p.shots++
  p.cd = a.every
  // What has been fired once is not fired again when his steps are gone over.
  if (s.again) return
  const tight = p.down ? 1.5 : input.aim ? 0.35 : 1 + p.moving * 0.8
  const o = [p.x, p.down ? low : eye, p.z]
  tell(s, 'shot', { gun: g.id, x: p.x, z: p.z })
  loud(s, p.x, p.z, a.flame ? 9 : a.horn ? 40 : 22)
  if (s.guest && (a.flame || a.horn)) return
  if (a.flame) return burn(s, a)
  if (a.horn) return blow(s, a)
  const struck = new Map()
  let any = false
  for (let k = 0; k < (a.pellets ?? 1); k++) {
    const yaw = p.yaw + (s.rng() + s.rng() - 1) * a.spread * tight,
      pitch = p.pitch + (s.rng() + s.rng() - 1) * a.spread * tight
    const d = [sin(yaw) * cos(pitch), sin(pitch), -cos(yaw) * cos(pitch)]
    const { stop, found } = trace(s, o, d, 40, input.magnet ?? 0)
    let left = a.through
    for (const f of found) {
      any = true
      const fall = a.pellets ? clamp(1.25 - f.t / 11, 0.25, 1) : 1
      const key = f.u.id + f.name
      const v = struck.get(key) ?? { ...f, damage: 0, d }
      v.damage += a.damage * fall * (left === a.through ? 1 : 0.7)
      struck.set(key, v)
      if (--left <= 0) break
    }
    if (left > 0 && stop < 40) tell(s, 'spark', { x: o[0] + d[0] * stop, y: o[1] + d[1] * stop, z: o[2] + d[2] * stop, dx: d[0], dy: d[1], dz: d[2] })
  }
  let marks = [...struck.values()].map((v) => ({ ...v, at: [0, 1, 2].map((i) => o[i] + v.d[i] * max(0, v.t - 0.1)) }))
  // On his own screen he has hit them where he saw them. That is what counts.
  if (s.guest) {
    input.struck = marks.map(({ u, name, damage, d, at }) => ({ id: u.id, name, damage, d, at }))
    for (const { u, name, d, at } of marks) tell(s, 'flesh', { id: u.id, x: u.x, z: u.z, part: name, dx: d[0], dy: d[1], dz: d[2], how: 'shot', who: u.kind, px: at[0], y: at[1], pz: at[2], plate: u.kind === 'stoker' && ['chest', 'head'].includes(name) && d[0] * sin(u.yaw) - d[2] * cos(u.yaw) <= 0.25 })
    return
  }
  if (input.struck) {
    marks = input.struck.map((v) => ({ ...v, u: s.dead.find((u) => u.id === v.id) })).filter((v) => v.u)
    any = marks.length > 0
  }
  if (any) hits(s)
  for (const v of marks) wound(s, v.u, v.name, v.damage, v.d, 'shot', v.at)
  // Those who saw the flash and were not hit get out of the way.
  for (const u of s.dead) if (u.kind === 'dodger' && u.state === 'hunt' && u.calm <= 0 && distance(u, p) < 12 && s.rng() < 0.5) sidestep(s, u)
}
function hits(s) {
  s.hits++
  s.p.hits++
}
// Everybody in front of you as far as `reach`, and how far out of the middle.
function before(s, reach) {
  const p = s.p
  return s.dead
    .filter((u) => u.hp > 0 && !['dig', 'sleep'].includes(u.state))
    .map((u) => ({ u, d: distance(u, p), off: abs(wrap(atan2(u.x - p.x, p.z - u.z) - p.yaw)) }))
    .filter((v) => v.d < reach && (v.d < 0.7 || sees(p.x, p.z, v.u.x, v.u.z, s.doors)))
}
const from = (p, u, d) => [(u.x - p.x) / max(0.1, d), 0, (u.z - p.z) / max(0.1, d)]
// Burning oil. It sticks, and it goes on when you have let go.
function burn(s, a) {
  let any = false
  for (const { u, d, off } of before(s, a.flame)) {
    if (off > 0.15 + 0.45 / max(0.6, d)) continue
    any = true
    u.fire = s.time + 3.2
    wound(s, u, 'chest', a.damage * clamp(1.3 - d / a.flame, 0.35, 1), from(s.p, u, d), 'burn', [u.x, 1.2, u.z])
  }
  if (any) hits(s)
}
function smoulder(s, u) {
  if (!(u.fire > s.time) || s.tick % 15) return
  as(s, s.men[u.by ?? 0], () => wound(s, u, 'chest', 6 + u.full * 0.035, [0, 0, 0], 'burn', [u.x, 1.1, u.z]))
}
// The note, turned inside out. Whatever hears it from the front comes apart.
function blow(s, a) {
  let any = false
  for (const { u, d, off } of before(s, a.horn)) {
    if (off > 0.55 + 0.3 / max(0.6, d)) continue
    any = true
    const way = from(s.p, u, d)
    wound(s, u, 'chest', a.damage * clamp(1.4 - d / a.horn, 0.35, 1), way, 'horn', [u.x, 1.25, u.z])
    if (u.hp > 0 && u.kind !== 'matron') Object.assign(u, { state: 'reel', t: -0.5, y: 0, kx: way[0] * 20, kz: way[2] * 20 })
  }
  if (any) hits(s)
}
const beside = (s) =>
  s.dead.filter((u) => u.hp > 0 && !['dig', 'sleep'].includes(u.state) && u.high < 0.5 && distance(u, s.p) < club.reach && abs(wrap(atan2(u.x - s.p.x, s.p.z - u.z) - s.p.yaw)) < 0.8)
export const inReach = (s) => beside(s).length > 0

// --- one step ----------------------------------------------------------------
// With two men `input` is a list: what each of them does. The second may have
// done several things since the last step, or nothing yet.
export function advance(s, input = {}) {
  s.events.length = 0
  if (s.over) return
  s.tick++
  s.time += step
  s.noise *= 0.97
  const orders = Array.isArray(input) ? input : [input]
  for (const m of s.men) for (const one of [orders[m.id] ?? {}].flat()) if (!s.over) as(s, m, () => (m.out ? absent(s) : player(s, one)))
  if (s.over) return
  for (const m of s.men) if (!m.out && (s.tick + m.id * 6) % 12 === 0) flow(s.fields[m.id], m.x, m.z, s.doors)
  director(s)
  as(s, victim(s), () => haunt(s))
  for (const u of s.dead) {
    u.t += step
    u.cd = max(0, u.cd - step)
    u.calm = max(0, u.calm - step)
    if (u.hp > 0 && u.fire) smoulder(s, u)
    if (u.hp > 0) as(s, prey(s, u), () => think(s, u))
  }
  crowd(s)
  const rolled = wheels(s)
  if (rolled) loud(s, rolled.x, rolled.z, 8)
  for (const d of s.doors) {
    const to = d.open || d.broken ? 1 : 0,
      k = d.slow ?? 1
    d.swing += clamp(to - d.swing, -step * 3.4 * k, step * 2.4 * k)
    if (d.slow && d.swing === to) delete d.slow
  }
  trade(s)
  // Bodies stay a while, then only while somebody is looking.
  if (s.tick % 60 === 0) {
    const cold = s.dead.filter((u) => u.hp <= 0)
    s.dead = s.dead.filter((u) => u.hp > 0 || u.t < 3 || (cold.length < 12 && u.t < 60) || anyone(s, () => seen(s, u)))
  }
}
// Which of the two he wants: the one with the shorter way, and not the one who
// lies there already. He does not change his mind at every step.
function prey(s, u) {
  if (s.men.length === 1) return s.p
  const now = s.men[u.of]
  if (now && upright(now) && (u.grudge > s.time || (s.tick + u.id * 7) % 40 || !['hunt', 'sleep', 'dig', 'rise'].includes(u.state))) return now
  let best = null
  for (const m of s.men) {
    if (!upright(m)) continue
    const way = s.fields[m.id][cellOf(u.x, u.z)] ?? limit
    const d = (u.state === 'hunt' && way < limit ? way / 40 : distance(u, m)) * (m === now ? 0.75 : 1)
    if (!best || d < best.d) best = { m, d }
  }
  const m = best?.m ?? s.p
  u.of = m.id
  return m
}
// Somewhere else. It takes until the others have lain down, or a good minute.
function absent(s) {
  const p = s.p
  if (s.phase !== 'wave' ? s.time - p.out > 6 : s.time - p.out > 70) wakes(s, p)
}
const low = 0.42
export function player(s, input) {
  const p = s.p,
    flat = p.down > 0
  p.yaw = wrap(input.yaw ?? p.yaw)
  p.pitch = clamp(input.pitch ?? p.pitch, -1.25, 1.1)
  p.cd = max(0, p.cd - step)
  p.swap = max(0, p.swap - step)
  p.dark = max(0, p.dark - step)
  const g = p.guns[p.slot],
    a = stats(g),
    quick = p.tonics.steady ? 0.62 : 1,
    march = !!p.tonics.march

  // Hands first: whatever takes both of them stops the rest.
  const it = flat ? null : reachable(s)
  p.offer = it
  if (p === s.men[s.me ?? 0]) s.offer = it
  if (flat) {
    if (s.time - p.helped > 0.1) p.down -= step
    if (p.down <= 0 && !s.guest) return lose(s, p)
    p.down = max(0.01, p.down)
  }
  // Whoever has paid lets go before he pays again.
  if (!input.act) p.paying = false
  if (input.act && it && it.kind !== 'none' && p.swing <= 0 && !(it.price && p.paying)) {
    if (!it.need) {
      if (!p.held) perform(s, it)
    } else {
      if (!p.act || p.act.kind !== it.kind || p.act.id !== it.id) {
        p.act = { kind: it.kind, id: it.id, t: 0, need: it.need }
        tell(s, 'work', { what: it.kind, x: p.x, z: p.z })
      }
      p.act.t += step
      if (it.kind === 'help') s.men[it.id].helped = s.time
      if (it.kind === 'pry' && s.tick % 45 === 0) {
        tell(s, 'work', { what: 'pry', x: p.x, z: p.z })
        loud(s, p.x, p.z, 9)
      }
      // What has been broken stays broken.
      if (it.kind === 'pry' && !s.guest) s.doors[it.id].barred = max(0.01, s.doors[it.id].barred - step)
      if (s.guest) p.act.t = min(p.act.t, it.need)
      else if (it.kind === 'pry' ? s.doors[it.id].barred <= 0.02 : p.act.t >= it.need) {
        p.act = null
        p.paying = !!it.price
        perform(s, it)
      }
    }
  } else p.act = null
  p.held = !!input.act
  const busy = !!p.act

  // Legs.
  const mx = clamp(input.x ?? 0, -1, 1),
    mz = clamp(input.z ?? 0, -1, 1),
    m = hypot(mx, mz)
  const run = !!input.run && mz > 0.5 && !p.spent && !busy && !input.aim && !flat
  p.breath = clamp(p.breath + (run && m > 0.1 ? -step / (march ? 11 : 5.5) : step / (march ? 4.5 : 7)), 0, 1)
  if (p.breath <= 0) p.spent = true
  if (p.breath > 0.35) p.spent = false
  p.running = run && m > 0.1
  p.aiming = !!input.aim
  const speed = (flat ? 0.38 : p.running ? 3.95 : input.aim ? 1.35 : 2.35) * (march ? 1.08 : 1) * (a.heavy ?? 1) * (busy ? 0.15 : 1) * (s.time - p.hurt < 0.5 ? 0.72 : 1) / max(1, m)
  const wx = (mx * cos(p.yaw) + mz * sin(p.yaw)) * speed,
    wz = (mx * sin(p.yaw) - mz * cos(p.yaw)) * speed
  const k = 1 - exp(-step * (m > 0.05 ? 11 : 14))
  p.vx += (wx - p.vx) * k
  p.vz += (wz - p.vz) * k
  const x = p.x,
    z = p.z
  move(p, p.vx * step, p.vz * step, body, s.doors)
  // No squeezing in between bed and wall where nobody could follow.
  if (!open(p.x, p.z) && open(x, z)) {
    const to = [{ x: p.x, z }, { x, z: p.z }].find((v) => open(v.x, v.z) ) ?? { x, z }
    p.x = to.x
    p.z = to.z
    move(p, 0, 0, body, s.doors)
  }
  const gone = hypot(p.x - x, p.z - z)
  p.moving = gone / step / 4
  const before = floor(p.bob)
  p.bob += gone / (p.running ? 1.02 : 0.74)
  if (floor(p.bob) !== before) {
    tell(s, 'step', { x: p.x, z: p.z, loud: p.running })
    if (p.running) loud(s, p.x, p.z, 7)
  }

  // The lamp eats a battery in a little over four minutes.
  if (input.lamp) {
    p.lamp = !p.lamp
    tell(s, 'lamp', { on: p.lamp })
  }
  if (p.lamp) p.cell = max(0, p.cell - step / 260)
  if (p.cell < 0.06 && p.cells) {
    p.cells--
    p.cell = 1
    tell(s, 'cell', {})
  }
  if (input.dress && p.dressings && p.hp < p.full - 5 && !flat) {
    p.dressings--
    p.hp = min(p.full, p.hp + 55)
    p.swap = 0.9
    tell(s, 'dress', {})
  }
  // A scratch heals. Half a man does not.
  if (s.time - p.hurt > 7 && p.hp < p.full / 2 && !flat) p.hp = min(p.full / 2, p.hp + step * 4)

  // Arms.
  if (input.other && p.guns[1] && p.swap <= 0) {
    p.slot = 1 - p.slot
    p.load = 0
    p.swap = 0.45 * quick
    tell(s, 'swap', { gun: p.guns[p.slot].id })
    return
  }
  if (p.swing > 0) {
    p.swing -= step
    if (p.swing <= club.every - club.lands && !p.landed) {
      p.landed = true
      const near = beside(s).sort((u, v) => distance(u, p) - distance(v, p))[0]
      if (near && !s.guest) {
        const high = s.rng() < 0.4
        wound(s, near, high ? 'head' : 'chest', club.damage, [sin(p.yaw), 0, -cos(p.yaw)], 'club', [near.x - sin(p.yaw) * 0.13, near.low || near.kind === 'crawler' ? 0.4 : high ? 1.6 : 1.3, near.z + cos(p.yaw) * 0.13])
        if (near.kind !== 'stoker' && near.hp > 0) {
          near.state = 'reel'
          near.t = 0
          near.kx = sin(p.yaw) * 2.6
          near.kz = -cos(p.yaw) * 2.6
        }
      }
      tell(s, 'swing', { hit: !!near, x: p.x, z: p.z })
    }
  }
  if (p.load > 0) {
    p.load -= step
    if (p.load <= 0) {
      const n = a.shells ? 1 : min(a.magazine - g.ammo, g.spare)
      g.ammo += n
      g.spare -= n
      tell(s, 'loaded', { gun: g.id })
      if (a.shells && g.ammo < a.magazine && g.spare > 0 && !input.fire) p.load = a.reload * quick
    }
  }
  const free = p.swap <= 0 && p.swing <= 0 && !busy
  if (free && input.reload && p.load <= 0 && g.ammo < a.magazine && g.spare > 0) {
    p.load = a.reload * quick
    tell(s, 'load', { gun: g.id })
  }
  const pull = input.fire && (!a.single || !p.pulled)
  p.pulled = !!input.fire
  if (!pull || !free) return
  // Too close to aim: hit him with what you are holding.
  const close = beside(s).some((u) => distance(u, p) < 0.95 && u.kind !== 'matron')
  if (!flat && ((close && a.heavy) || (!g.ammo && !g.spare))) {
    p.swing = club.every
    p.landed = false
    p.load = 0
    tell(s, 'raise', {})
    return
  }
  if (p.load > 0 && (!a.shells || !g.ammo)) return
  if (p.cd > 0) return
  if (g.ammo > 0) {
    p.load = 0
    fire(s, input)
  } else if (g.spare > 0) {
    p.load = a.reload * quick
    tell(s, 'load', { gun: g.id })
  } else tell(s, 'click', {})
}

// --- who comes, and when ------------------------------------------------------
function director(s) {
  const men = s.men.length
  const living = s.dead.filter((u) => u.hp > 0 && u.state !== 'sleep' && u.kind !== 'matron')
  if (s.lift === 'coming' && s.time >= s.liftAt) {
    s.lift = 'here'
    tell(s, 'lift', { x: cage.x, z: cage.z, how: 'here' })
  }
  if (s.phase === 'quiet' || s.phase === 'silence') {
    s.until -= step
    if (s.until <= 0) {
      if (s.phase === 'silence') {
        // The note has stopped, and she is still walking.
        s.sister.next = 0
        s.until = 1e9
        sister(s)
        return
      }
      s.round++
      s.phase = 'wave'
      s.queue = wave(s.round, s.rng, men)
      s.next = 0
      tell(s, 'round', { n: s.round })
    }
  } else if (s.queue.length) {
    s.next -= step
    const level = s.lift === 'coming' ? max(5, s.round) : s.round
    if (s.next <= 0 && living.length < together(level, men)) {
      if (arrive(s, s.queue[0])) {
        s.queue.shift()
        s.next = max(0.9, 4.6 - level * 0.5) * (0.7 + 0.6 * s.rng()) * (men > 1 ? 0.7 : 1)
      } else s.next = 0.5
    }
  } else if (!living.some((u) => comes(s, u))) {
    s.phase = 'quiet'
    s.until = 24
    // Some of what was empty has something in it again. Nobody saw who.
    s.spots.forEach((v, i) => {
      if (v.open && s.round - v.at >= 2 && s.rng() < 0.55 && !anyone(s, () => seen(s, spots[i]))) v.open = false
    })
    tell(s, 'quiet', { n: s.round })
  }
  if (s.round >= 4 || !s.tone) sister(s)
  // The lift takes the locks off the cells as well.
  while (s.cells.length && s.time >= s.cells[0].at) {
    const { id, kind } = s.cells.shift(),
      w = ways[id]
    Object.assign(s.doors[id], { locked: false, open: true, slow: 3 })
    tell(s, 'door', { id, x: w.x, z: w.z, how: 'cell' })
    const u = rise(s, kind, w.x - 2.1, w.z, kind === 'runner' ? 'howl' : 'hunt', { yaw: PI / 2 })
    tell(s, 'scream', { id: u.id, x: u.x, z: u.z, who: kind })
  }
}
// How far they walk to a place: the one who is nearer to it.
const way = (s, x, z) => min(...s.fields.filter((f, i) => !s.men[i].out).map((f) => f[cellOf(x, z)])) / 40
function arrive(s, kind) {
  const doors = []
  const place = (x, z, it) => {
    if (!inside(s, x, z)) return
    const d = way(s, x, z)
    if (d < 5 || (it.gap !== undefined && d < 6)) return
    // Near enough to matter, out of sight if there is a choice.
    let w = 1 / (6 + d)
    if (anyone(s, () => seen(s, { x, z }))) w *= it.gap !== undefined ? 0.02 : 0.5
    if (it.hole !== undefined) w *= 1 / (1 + 1.6 * s.holes[it.hole].busy)
    doors.push({ ...it, w })
  }
  const climbs = kind === 'crawler'
  if (climbs || (kind !== 'stoker' && s.rng() < 0.16)) for (const g of gaps) place(g.x, g.z, { gap: g.id })
  if (!doors.length || !climbs || s.rng() < 0.35) for (const h of holes) place(h.x + h.nx * 0.7, h.z + h.nz * 0.7, { hole: h.id })
  const sum = doors.reduce((a, b) => a + b.w, 0)
  if (!sum) return null
  let roll = s.rng() * sum
  const it = doors.find((d) => (roll -= d.w) <= 0) ?? doors.at(-1)
  if (it.gap !== undefined) {
    const g = gaps[it.gap],
      h = rooms.find((r) => r.id === g.room).h
    tell(s, 'gap', { x: g.x, z: g.z })
    return rise(s, kind, g.x + s.rng() * 0.4 - 0.2, g.z + s.rng() * 0.4 - 0.2, 'drop', { y: h, from: h })
  }
  const h = holes[it.hole]
  s.holes[it.hole].busy++
  return rise(s, kind, h.x - h.nx * 2.3, h.z - h.nz * 2.3, 'dig', { hole: it.hole, yaw: atan2(h.nx, -h.nz), side: (s.rng() - 0.5) * 0.5 })
}
// Sister Agathe. She stands still for as long as somebody looks at her.
function sister(s) {
  const u = s.dead.find((v) => v.kind === 'matron' && v.hp > 0)
  if (u || s.time < s.sister.next) return
  if (!s.sister.next && s.tone) {
    s.sister.next = s.time + 18
    return
  }
  const far = rooms.filter((r) => {
    const x = (r.x0 + r.x1) / 2,
      z = (r.z0 + r.z1) / 2
    return inside(s, x, z) && !anyone(s, () => seen(s, { x, z })) && way(s, x, z) > 9
  })
  if (!far.length) {
    s.sister.next = s.time + 4
    return
  }
  const r = far[floor(s.rng() * far.length)]
  rise(s, 'matron', (r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, 'hunt', { watched: 0, stays: s.tone ? 70 : 1e9 })
  tell(s, 'sister', { x: r.x0, z: r.z0 })
}
function vanish(s, u, away) {
  tell(s, 'vanish', { x: u.x, z: u.z })
  s.p.dark = max(s.p.dark, 0.7)
  s.sister.next = s.time + away
  s.dead = s.dead.filter((v) => v !== u)
}
// --- how they move ------------------------------------------------------------
function turn(u, yaw, rate) {
  u.yaw = wrap(u.yaw + clamp(wrap(yaw - u.yaw), -rate * step, rate * step))
}
function walk(s, u, x, z, speed, rate) {
  const k = kinds[u.kind]
  const yaw = atan2(x - u.x, u.z - z)
  turn(u, yaw, rate ?? k.turn)
  // Slow through a sharp turn, so nobody slides sideways.
  const go = speed * max(0.25, cos(wrap(yaw - u.yaw)))
  u.pace += (go - u.pace) * (1 - exp(-step * 7))
  move(u, sin(u.yaw) * u.pace * step, -cos(u.yaw) * u.pace * step, u.kind === 'stoker' ? 0.3 : 0.23, s.doors)
}
function sidestep(s, u) {
  const p = s.p,
    b = atan2(u.x - p.x, p.z - u.z)
  // To whichever side there is room.
  const room = (k) => {
    const x = cos(b) * k,
      z = sin(b) * k
    return ray(u.x, 1, u.z, x, 0, z, 2, s.doors)
  }
  const l = room(-1),
    r = room(1)
  if (max(l, r) < 0.8) return
  u.way = abs(l - r) < 0.5 ? (s.rng() < 0.5 ? -1 : 1) : l > r ? -1 : 1
  u.bear = b
  u.state = 'dodge'
  u.t = 0
  u.calm = max(0.55, 1.5 - s.round * 0.06) * (0.8 + s.rng() * 0.5)
  tell(s, 'dodge', { id: u.id, x: u.x, z: u.z })
}
function strike(s, u, wind = 1) {
  u.state = 'attack'
  u.t = 0
  u.struck = false
  u.wind = kinds[u.kind].wind * wind
  tell(s, 'lunge', { id: u.id, x: u.x, z: u.z, who: u.kind })
}
function think(s, u) {
  const p = s.p,
    k = kinds[u.kind],
    d = distance(u, p),
    toward = atan2(p.x - u.x, u.z - p.z)
  const open = d < 12 && u.state !== 'dig' && sees(u.x, u.z, p.x, p.z, s.doors, u.low || u.kind === 'crawler' ? 0.5 : 1.5)
  // He sees you over a bed and through a gate, but he cannot walk there.
  if ((s.tick + u.id) % 8 === 0 || u.clear === undefined) u.clear = d < 0.6 || ray(u.x, 0.4, u.z, (p.x - u.x) / d, 0, (p.z - u.z) / d, d, s.doors) > d - 0.05
  const free = open && u.clear
  switch (u.state) {
    case 'sleep': {
      sitting(s, u)
      const close = d < 1.9 && u.t > 0
      u.wait = close ? u.wait + step : 0
      // Not always the first time you pass.
      if (u.wait > 0.35 + u.seed * 1.6) wake(s, u)
      return
    }
    case 'rise': {
      if (u.stand) {
        // Sits up, swings his legs over, stands.
        const q = clamp((u.t / rising - 0.4) / 0.32, 0, 1),
          e = q * q * (3 - 2 * q),
          a = u.start,
          b = u.stand
        u.x = a.x + (b.x - a.x) * e
        u.z = a.z + (b.z - a.z) * e
        u.y = a.y * (1 - e)
        u.yaw = wrap(a.yaw + wrap(b.yaw - a.yaw) * e)
      }
      if (u.t > rising) {
        u.bed = 0
        u.y = 0
        move(u, 0, 0, 0.23, s.doors)
        u.state = 'hunt'
        tell(s, 'scream', { id: u.id, x: u.x, z: u.z, who: u.kind })
      }
      return
    }
    case 'dig': {
      const h = holes[u.hole],
        a = s.holes[u.hole]
      const first = s.dead.find((v) => v.hole === u.hole && v.hp > 0 && ['dig', 'tear', 'climb'].includes(v.state)) === u
      const stop = first ? 0.62 : 1.5
      const out = (u.x - h.x) * -h.nx + (u.z - h.z) * -h.nz
      u.pace = out > stop ? min(1.1, u.speed) : 0
      const go = max(stop, out - u.pace * step)
      u.x = h.x - h.nx * go + abs(h.nz) * u.side
      u.z = h.z - h.nz * go + abs(h.nx) * u.side
      u.yaw = atan2(h.nx, -h.nz)
      if (first && out <= stop + 0.02) {
        u.state = a.boards ? 'tear' : 'climb'
        u.t = 0
        u.cd = 0.7
      }
      return
    }
    case 'tear': {
      const a = s.holes[u.hole],
        h = holes[u.hole]
      u.pace = 0
      if (!a.boards) {
        u.state = 'climb'
        u.t = 0
        return
      }
      if (u.cd <= 0) {
        // An arm through the gap for anyone who stands too close.
        if (a.boards < 5 && hypot(p.x - h.x, p.z - h.z) < 1.05) {
          hurt(s, 11, u)
          u.cd = 1.3
          return
        }
        a.boards--
        u.cd = u.kind === 'stoker' ? 0.25 : 1.25 + u.seed * 0.5
        tell(s, 'plank', { x: h.x, z: h.z, id: u.hole, left: a.boards })
      }
      return
    }
    case 'climb': {
      const h = holes[u.hole],
        t = min(1, u.t / (u.kind === 'crawler' ? 0.6 : u.kind === 'runner' ? 0.8 : 1.35))
      const q = -0.62 + 1.3 * t * t * (3 - 2 * t)
      u.x = h.x + h.nx * q + abs(h.nz) * u.side * (1 - t)
      u.z = h.z + h.nz * q + abs(h.nx) * u.side * (1 - t)
      u.y = h.sill * sin(PI * t)
      if (t >= 1) {
        u.y = 0
        s.holes[u.hole].busy--
        u.hole = undefined
        u.state = u.kind === 'runner' ? 'howl' : 'hunt'
        u.t = 0
        if (u.kind === 'runner') tell(s, 'scream', { id: u.id, x: u.x, z: u.z, who: u.kind })
      }
      return
    }
    case 'drop': {
      u.fall = (u.fall ?? 0) + 9.8 * step
      u.y = max(0, u.y - u.fall * step)
      if (u.y <= 0) {
        tell(s, 'land', { id: u.id, x: u.x, z: u.z })
        u.state = u.kind === 'crawler' ? 'hunt' : 'fall'
        u.fall = 0
        u.t = 0
        move(u, 0, 0, 0.23, s.doors)
        if (u.kind === 'crawler' && d < 1.1) hurt(s, k.hurt, u)
      }
      return
    }
    case 'fall':
      u.pace = 0
      if (u.t > (u.low ? 0.8 : 1.5)) u.state = 'hunt'
      return
    case 'howl':
      u.pace = 0
      turn(u, toward, k.turn)
      if (u.t > 0.75) u.state = 'hunt'
      return
    case 'reel': {
      if (u.kx) {
        move(u, u.kx * step, u.kz * step, 0.23, s.doors)
        const less = exp(-7 * step)
        u.kx *= less
        u.kz *= less
      }
      u.pace = 0
      if (u.t > 0.42) {
        u.state = 'hunt'
        u.kx = u.kz = 0
      }
      return
    }
    case 'headless':
      turn(u, u.yaw + sin(u.t * 3 + u.seed * 9) * 2, 2)
      u.pace = 0.7
      move(u, sin(u.yaw) * 0.7 * step, -cos(u.yaw) * 0.7 * step, 0.23, s.doors)
      if (u.t > u.wait) as(s, s.men[u.by ?? 0], () => die(s, u, 0, 0, 'late'))
      return
    case 'dodge': {
      const v = 6.6 * max(0, 1 - u.t / 0.3)
      move(u, cos(u.bear) * u.way * v * step, sin(u.bear) * u.way * v * step, 0.23, s.doors)
      turn(u, toward, k.turn)
      if (u.t > 0.3) {
        u.state = 'hunt'
        // Straight at you while you are still looking at where he was.
        if (d < 4.2 && free && s.rng() < 0.55) {
          u.state = 'leap'
          u.t = 0
          u.struck = false
        }
      }
      return
    }
    case 'leap': {
      const v = u.kind === 'crawler' ? 6.2 : 5.4,
        long = u.kind === 'crawler' ? 0.5 : 0.55
      if (u.t < 0.06) turn(u, toward, 40)
      move(u, sin(u.yaw) * v * step, -cos(u.yaw) * v * step, 0.23, s.doors)
      u.y = sin((PI * min(u.t, long)) / long) * (u.kind === 'crawler' ? 0.85 : 0.25)
      u.pace = v
      if (!u.struck && d < 0.85) {
        u.struck = true
        hurt(s, k.hurt * (u.kind === 'crawler' ? 1.15 : 1), u)
      }
      if (u.t > long) {
        u.y = 0
        u.state = 'hunt'
        u.cd = k.rest
        u.calm = max(u.calm, 0.5)
      }
      return
    }
    case 'attack': {
      u.pace *= 0.9
      if (u.t < u.wind) turn(u, toward, k.turn * 0.8)
      if (!u.struck && u.t >= u.wind) {
        u.struck = true
        const reach = k.reach + 0.18 - (u.gone & part.armL && u.gone & part.armR ? 0.25 : 0)
        const weak = u.gone & part.armL && u.gone & part.armR ? 0.6 : u.gone & (part.armL | part.armR) ? 0.75 : 1
        if (d < reach && abs(wrap(toward - u.yaw)) < 0.95 && open) hurt(s, k.hurt * weak * (1 + s.round * 0.02) * (u.low ? 0.6 : 1), u)
        else tell(s, 'miss', { id: u.id, x: u.x, z: u.z })
        if (u.kind === 'matron') {
          s.p.dark = 2.6
          vanish(s, u, 40)
          return
        }
      }
      if (u.t > u.wind + k.rest) u.state = 'hunt'
      return
    }
    case 'bang': {
      const door = s.doors[u.door]
      u.pace = 0
      if (!shut(door)) {
        u.state = 'hunt'
        return
      }
      if (u.t > (u.kind === 'runner' ? 0.55 : 0.95)) {
        u.t = 0
        const w = ways[u.door]
        door.hp -= k.bang
        tell(s, 'bang', { x: w.x, z: w.z, id: u.door })
        if (door.hp <= 0) {
          door.broken = true
          tell(s, 'door', { x: w.x, z: w.z, id: u.door, how: 'break' })
        }
      }
      return
    }
    case 'charge': {
      const x = u.x,
        z = u.z
      if (u.t < 0.55) {
        // He lowers his head first. That is the time to be somewhere else.
        turn(u, toward, 3)
        u.pace = 0
        return
      }
      move(u, sin(u.yaw) * 5.2 * step, -cos(u.yaw) * 5.2 * step, 0.3, null)
      u.pace = 5.2
      const door = s.doors.findIndex((v, i) => shut(v) && !v.barred && distance(ways[i], u) < 0.9)
      if (door >= 0) {
        s.doors[door].broken = true
        tell(s, 'door', { x: ways[door].x, z: ways[door].z, id: door, how: 'break' })
      }
      // Whoever is in the way, not only the one he meant.
      for (const m of s.men)
        if (!u.struck && upright(m) && distance(u, m) < 1.05) {
          u.struck = true
          as(s, m, () => hurt(s, k.hurt * 1.15, u))
          m.vx += sin(u.yaw) * 6
          m.vz -= cos(u.yaw) * 6
        }
      if (hypot(u.x - x, u.z - z) < 5.2 * step * 0.35 || u.t > 2.6) {
        u.state = hypot(u.x - x, u.z - z) < 5.2 * step * 0.35 ? 'daze' : 'hunt'
        u.t = 0
        u.calm = 7
        if (u.state === 'daze') tell(s, 'crash', { x: u.x, z: u.z })
      }
      return
    }
    case 'daze':
      u.pace = 0
      if (u.t > 2.1) u.state = 'hunt'
      return
  }

  // --- hunting
  if (u.kind === 'matron') {
    u.stays -= step
    // Two can take turns at looking.
    const held = anyone(s, (m) => lit(s, u, 0.36) && distance(u, m) < 13)
    if (held !== u.held) {
      u.held = held
      if (held) tell(s, 'caught', { id: u.id, x: u.x, z: u.z, d })
    }
    if (held) {
      u.pace = 0
      u.watched += step
      // Look for long enough and she thinks better of it.
      if (u.watched > 7 && s.tone) vanish(s, u, 30)
      return
    }
    if (u.stays <= 0 && !anyone(s, () => seen(s, u))) return vanish(s, u, 35)
    if (d < k.reach && open) return strike(s, u)
    if (d < 5 && free) return walk(s, u, p.x, p.z, u.speed)
    const door = blocking(s, u)
    if (door >= 0) s.doors[door].open = true
    const to = ahead(s.field, u.x, u.z, 3)
    if (to) walk(s, u, to.x, to.z, u.speed)
    return
  }
  if (u.kind === 'crawler') {
    // Over the ceiling where there is one, down again for doors and for you.
    const room = roomAt(u.x, u.z),
      up = u.seed < 0.62 && !u.low && u.gone === 0 && room && doorOf[cellOf(u.x, u.z)] < 0 && !nearWay(u) && d > 1.3
    u.high = clamp(u.high + (up ? 1 : -1) * step * 2.6, 0, 1)
    if (u.high > 0.5 && d < 2.1 && open && u.cd <= 0) {
      u.state = 'drop'
      u.y = (room?.h ?? 3) - 0.3
      u.fall = 1.5
      u.high = 0
      u.yaw = toward
      u.x += (p.x - u.x) * 0.55
      u.z += (p.z - u.z) * 0.55
      tell(s, 'lunge', { id: u.id, x: u.x, z: u.z, who: u.kind })
      return
    }
    u.y = 0
    if (u.high < 0.1 && d < 3 && d > 1.4 && free && u.cd <= 0 && u.calm <= 0 && abs(wrap(toward - u.yaw)) < 0.35 && !(u.gone & (part.legL | part.legR))) {
      u.state = 'leap'
      u.t = 0
      u.struck = false
      u.calm = 1.6
      tell(s, 'lunge', { id: u.id, x: u.x, z: u.z, who: u.kind })
      return
    }
  }
  if (u.kind === 'dodger' && open && u.calm <= 0 && !u.low) {
    // He watches the muzzle, not you.
    const off = abs(wrap(atan2(u.x - p.x, p.z - u.z) - p.yaw))
    u.wait = off < 0.05 + 0.3 / max(1.5, d) && d > 1.5 ? u.wait + step : 0
    if (u.wait > max(0.1, 0.3 - s.round * 0.012)) {
      u.wait = 0
      sidestep(s, u)
      return
    }
  }
  if (u.kind === 'stoker' && open && d > 3 && d < 11 && u.calm <= 0 && abs(wrap(toward - u.yaw)) < 0.4) {
    u.state = 'charge'
    u.t = 0
    u.struck = false
    tell(s, 'scream', { id: u.id, x: u.x, z: u.z, who: u.kind })
    return
  }
  if (d < k.reach && open && u.cd <= 0 && u.high < 0.3) return strike(s, u)
  const speed = u.low ? min(0.62, u.speed) : u.speed * (u.gone & (part.legL | part.legR) && u.kind === 'crawler' ? 0.55 : 1)
  // In sight and nothing between: straight on. A little to the side, so they
  // do not come in single file.
  if (free && d < 7) {
    if (d < k.reach * 0.8) {
      u.pace = 0
      turn(u, toward, k.turn)
      return
    }
    const weave = u.kind === 'dodger' ? sin(s.time * 2.6 + u.seed * 20) * 0.55 : u.kind === 'runner' ? sin(s.time * 1.7 + u.seed * 20) * 0.14 : 0
    const to = ahead(s.field, u.x, u.z, 2),
      yaw = to && d > 2 ? toward * 1 + wrap(atan2(to.x - u.x, u.z - to.z) - toward) * 0.5 + weave : toward
    return walk(s, u, u.x + sin(yaw), u.z - cos(yaw), speed)
  }
  const door = blocking(s, u)
  if (door >= 0) {
    if (u.kind === 'dodger' && ways[door].kind !== 'iron') {
      // He has hands, and remembers what they are for.
      s.doors[door].open = true
      tell(s, 'door', { x: ways[door].x, z: ways[door].z, id: door, how: 'creep' })
      return
    }
    if (u.kind === 'dodger') s.doors[door].hp -= 0.15
    u.state = 'bang'
    u.t = 0
    u.door = door
    return
  }
  const to = ahead(s.field, u.x, u.z, 3)
  if (to) walk(s, u, to.x, to.z, speed)
  else u.pace = 0
}
const nearWay = (u) => ways.some((w) => abs(w.x - u.x) < 1.3 && abs(w.z - u.z) < 1.3)
// The shut door he would walk into next.
function blocking(s, u) {
  const to = ahead(s.field, u.x, u.z, 4)
  if (!to) return -1
  const i = doorOf[cellOf(to.x, to.z)],
    j = doorOf[cellOf(u.x + sin(u.yaw) * 0.4, u.z - cos(u.yaw) * 0.4)]
  for (const k of [i, j]) if (k >= 0 && shut(s.doors[k]) && hypot(ways[k].x - u.x, ways[k].z - u.z) < 1.15) return k
  return -1
}
// Nobody stands inside anybody else, the men included.
function crowd(s) {
  const up = s.dead.filter((u) => u.hp > 0 && !['dig', 'tear', 'climb', 'sleep', 'rise', 'drop'].includes(u.state) && u.high < 0.5)
  for (let i = 0; i < up.length; i++) {
    const a = up[i]
    for (let j = i + 1; j < up.length; j++) {
      const b = up[j],
        dx = b.x - a.x,
        dz = b.z - a.z,
        l = hypot(dx, dz),
        r = 0.56
      if (l >= r || l < 1e-5) continue
      const k = ((r - l) / l) * 0.18
      move(a, -dx * k, -dz * k, 0.23, s.doors)
      move(b, dx * k, dz * k, 0.23, s.doors)
    }
    for (const p of s.men) {
      if (!upright(p)) continue
      const dx = p.x - a.x,
        dz = p.z - a.z,
        l = hypot(dx, dz)
      if (l < 0.5 && l > 1e-5 && a.state !== 'leap') {
        const k = ((0.5 - l) / l) * 0.4
        move(a, -dx * k, -dz * k, 0.23, s.doors)
        move(p, dx * k * 0.4, dz * k * 0.4, body, s.doors)
      }
    }
  }
  const [a, b] = s.men
  if (b && upright(a) && upright(b)) {
    const dx = b.x - a.x,
      dz = b.z - a.z,
      l = hypot(dx, dz)
    if (l < 0.46 && l > 1e-5) {
      const k = ((0.46 - l) / l) * 0.12
      move(a, -dx * k, -dz * k, body, s.doors)
      move(b, dx * k, dz * k, body, s.doors)
    }
  }
}
// What to do next, in one line: { text, …what goes into it }.
export function purpose(s) {
  const g = map.goal
  if (s.lift === 'here') return { text: g.here }
  if (s.lift === 'coming') return { text: g.coming, n: max(1, Math.ceil(s.liftAt - s.time)) }
  if (!s.power) return s.fuses >= 3 ? { text: g.ready } : s.fuses ? { text: g.some, n: s.fuses } : { text: g.find }
  return { text: s.tone ? g.either : g.then }
}
// Whether the lamps on the wall have current.
export const mains = (s) => (map.current ? s.lift === 'dead' : s.power) && s.out <= 0
export { limit, far, sqrt }
