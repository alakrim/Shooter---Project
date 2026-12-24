import { inArc, arcCos } from './watch.js'
import { brief, crews, direct, reorder, scheme, whistle } from './staff.js'
import { lanes, tangled } from './bases.js'
import { strideLength } from './stride.js'
import { height, random, terrainHit } from './ground.js'
import { recognition } from './conditions.js'
import { sprintFactor, weapons, weaponIndex, issue, enemyIssue, reloadTime } from './arsenal.js'
export { random } from './ground.js'
export { weapons } from './arsenal.js'
// Fixed 30 Hz world, metres, +z south. No rendering, DOM or timer dependencies.
export const step = 1 / 30
export const sizes = Array.from({ length: 10 }, (_, i) => (i + 1) * 5)
// Fit 23 gaps into the old 20-gap window. Round each absolute deadline
// independently to avoid drift between the host and a late co-op frame.
export const firstShell = 705
const windowTicks = 20 * 233
const gaps = 23
export const shellTick = (i) => firstShell + Math.round((i * windowTicks) / gaps)
function remaining(tick) {
  const index = Math.max(0, Math.ceil(((tick - firstShell - 0.5) * gaps) / windowTicks))
  return shellTick(index) - tick
}
export const fuze = (tick) => remaining(tick) * step
// Squad roles set behaviour. The weapon each soldier carries sets the gun.
// Gun fields here describe the standard issue on the planning board.
const duties = [
  { name: 'Riflemen', task: 'Balanced advance', speed: 3.3, hold: 2 },
  { name: 'Assault', task: 'Close quarters', speed: 4.3, hold: 0 },
  { name: 'Support', task: 'Suppressive fire', speed: 2.9, hold: 9 },
  { name: 'Marksmen', task: 'Long range', speed: 3, hold: 15 },
  { name: 'Medics', task: 'Heal nearby troops', speed: 3.65, hold: 4 },
]
export const roles = duties.map((duty, i) => {
  const w = weapons[weaponIndex(issue[0][i])]
  return {
    ...duty,
    gun: w.name,
    range: w.range,
    damage: w.damage,
    magazine: w.magazine,
    delay: w.delay,
    spread: w.spread,
  }
})
import { distance, cover, wall, move, approach, field, post, pathTo, shelter, walkable } from './navigation.js'
import { clamp } from './sums.js'
export { distance, objectives, cover, wall, move } from './navigation.js'

// A drawn formation keeps its exact shape on a hold. On the move it is
// compressed so the whole squad still fits inside a capture ring.
function formationPost(p, hold, side, spec) {
  const centre = post(p, hold, side, 2)
  let dx = spec.dx,
    dz = spec.dz
  const spanned = Math.hypot(dx, dz)
  if (p.tactic !== 'Hold' && spanned > 6) {
    dx *= 6 / spanned
    dz *= 6 / spanned
  }
  const goal = { x: centre.x + dx, z: centre.z + dz }
  move(goal, 0, 0)
  return goal
}
function soldier(id, p, role, side, slot, rng, spec = {}) {
  const formed = spec.dx !== undefined
  const goal = formed ? formationPost(p, roles[role].hold, side, spec) : post(p, roles[role].hold, side, slot)
  const gun = spec.weapon ?? weaponIndex(issue[side][role])
  const maxHp = spec.maxHp ?? 100
  const unit = {
    precise: formed && p.tactic === 'Hold',
    // A squad can be told to wait after the whistle.
    go: (p.wait ?? 0) * 30,
    tread: 0,
    id,
    role,
    side,
    x: formed ? p.x + spec.dx : p.x + (slot - 2) * 1.45,
    z: formed ? p.z + spec.dz : p.z + (slot % 2) * 1.5 * (side ? -1 : 1),
    yaw: side ? Math.PI : 0,
    pitch: 0,
    hp: maxHp,
    maxHp,
    weapon: gun,
    ammo: weapons[gun].magazine,
    load: 0,
    jam: 0,
    heat: 0,
    overheat: false,
    cd: rng(),
    crouch: false,
    walking: false,
    sprinting: false,
    stamina: 1,
    exhausted: false,
    vx: 0,
    vz: 0,
    suppression: 0,
    aid: 0,
    kills: 0,
    cycle: 0,
    burst: 0,
    gx: goal.x + (rng() - 0.5) * 0.52,
    gz: goal.z + (rng() - 0.5) * 0.72,
    target: -1,
    readyAt: 0,
    alertUntil: 0,
    settleAt: 0,
    death: 0,
    tactic: p.tactic || 'Advance',
    // The squad order he was given. The staff reads it before the whistle.
    plan: p,
    placed: !!spec.hand,
    // What he is aware of: how sure he is that somebody is there, who, and
    // the last thing he heard. `loud` is how far his own boots carry.
    notice: 0,
    heed: -1,
    heard: null,
    seen: -1e9,
    loud: 0,
    still: 0,
    stab: 0,
    waypoints: approach(p, slot, spec.dx),
    path: [],
    breachCount: 0,
    smoke: spec.smoke ?? 1,
    frag: spec.frag ?? 1,
    recoil: 0,
    moveYaw: side ? Math.PI : 0,
    // Identity, training and record. Campaign soldiers carry these between battles.
    name: spec.name ?? '',
    ref: spec.ref,
    squad: spec.squad ?? role,
    rank: spec.rank ?? 0,
    squadSize: spec.squadSize ?? 5,
    aim: spec.aim ?? 1,
    nerve: spec.nerve ?? 1,
    pace: spec.pace ?? 1,
    handling: spec.handling ?? 1,
    helmet: !!spec.helmet,
    armour: !!spec.armour,
    officer: false,
    shots: 0,
    hits: 0,
    dealt: 0,
    healed: 0,
    flagTime: 0,
  }
  move(unit, 0, 0)
  if (unit.tactic === 'Hold') {
    unit.gx = goal.x
    unit.gz = goal.z
    unit.waypoints.pop()
  }
  // Sent somewhere on his own: into the ring of a flag, or to a place to hold.
  if (spec.order) {
    const { flag, target, via = [] } = spec.order
    unit.customOrder = true
    unit.precise = !flag
    unit.tactic = flag ? 'Advance' : 'Hold'
    unit.waypoints = via.map((wp) => ({ ...wp }))
    const end = flag ? formationPost({ ...p, flag, tactic: 'Advance', via }, roles[role].hold, side, spec) : target
    unit.gx = end.x
    unit.gz = end.z
  } else if (spec.watch) {
    const { x, z, yaw } = spec.watch
    unit.watch = { x, z, yaw }
    unit.tactic = 'Hold'
    unit.waypoints = []
    unit.gx = x
    unit.gz = z
    if (distance(unit, unit.watch) < 0.45) unit.yaw = yaw
  }
  for (const wp of unit.waypoints) move(wp, 0, 0)
  return unit
}
// orders: five squad orders with a place for every man, or the muster of a
// campaign (see muster). mode: bases, raid, hold or take, the last two with
// the place they are fought over. odds: how many of them for each of ours in
// a single battle. zero: seconds before the whistle. commander: the index or
// campaign ref of the man in charge. Without one nobody is.
export function create(orders, seed = Math.floor(Math.random() * 2 ** 32), size = 25, options = {}) {
  const rng = random(seed)
  const { mode = orders.mode ?? 'bases', place = orders.place, odds = 1, zero = 0, commander } = options
  const command = scheme(rng, mode)
  const units = Array.isArray(orders) ? raise(orders, command.orders, rng, size, odds) : muster(orders, command.orders, rng)
  const ours = units.filter((u) => !u.side).length
  const s = {
    rng,
    size: ours,
    counts: [ours, units.length - ours],
    command,
    units,
    // The men a player holds.
    hands: [],
    tick: 0,
    zero: Math.round(zero * 30),
    score: [0, 0],
    alive: [ours, units.length - ours],
    events: [],
    winner: -1,
    impact: null,
    dust: null,
    obstacles: cover,
    destroyed: [],
    screens: [],
    grenades: [],
    intel: [[], []],
    limits: { time: orders.limits?.time ?? { bases: 360, raid: 300 }[mode] ?? 240 },
    mission: orders.mission,
    place,
  }
  for (const u of units) u.go = Math.max(0, u.go) + s.zero
  brief(s, mode, place)
  if (commander !== undefined) {
    const chief = units.find((u) => !u.side && (u.ref ?? u.id) === commander) ?? units[0]
    s.officers = [chief.id, units.find((u) => u.side)?.id ?? -1]
    for (const id of s.officers) if (id >= 0) units[id].officer = true
  }
  return s
}
// A single battle: the same number of men in each of the five squads.
function raise(blue, red, rng, size, odds) {
  if (!sizes.includes(size)) throw new RangeError('Use 5 to 50 troops in steps of five')
  const units = []
  for (const [side, army] of [blue, red].entries()) {
    const strength = side ? Math.max(1, Math.round((size / 5) * odds)) : size / 5
    army.forEach((p, squad) => {
      for (let i = 0; i < strength; i++) {
        const slot = size === 25 ? i % 5 : [2, 1, 3, 0, 4][i % 5]
        const spawn = side && i >= 5 ? { ...p, z: p.z - 3.2 } : p
        units.push(soldier(units.length, spawn, squad, side, slot, rng, { ...p.slots?.[i], squad, rank: i, squadSize: strength }))
      }
    })
  }
  return units
}

// Fill the five enemy squads with any number of troops.
// Riflemen first, then assault, guns, the reserve and marksmen.
const levyOrder = [0, 1, 0, 2, 4, 3, 1, 0, 2, 4]
export function levy(orders, { count = 25, tier = 3 } = {}) {
  const squads = orders.map((order) => ({ order, members: [] }))
  const kit = enemyIssue[clamp(tier, 0, enemyIssue.length - 1)]
  for (let i = 0; i < count; i++) {
    const r = levyOrder[i % levyOrder.length]
    squads[squads.length < 5 ? i % squads.length : r].members.push({ role: r, weapon: weaponIndex(kit[r]) })
  }
  return squads.filter((q) => q.members.length)
}

// Campaign battle. setup = { blue: [{ order, members: [spec] }], enemy:
// { count, tier }, limits: { time }, mode, place, mission }.
function muster({ blue, enemy }, red, rng) {
  const units = []
  for (const [side, squads] of [blue, levy(crews(red, enemy.count), enemy)].entries())
    squads.forEach(({ order, members }, squad) =>
      members.forEach((m, i) => {
        const row = side ? Math.floor(i / 5) : 0
        const spawn = row ? { ...order, z: order.z - 3.2 * row } : order
        units.push(soldier(units.length, spawn, m.role, side, [2, 1, 3, 0, 4][i % 5], rng, { ...m, squad, rank: i, squadSize: members.length }))
      }),
    )
  return units
}
export function assign(s, excluded = []) {
  const choices = s.units.filter((u) => !u.side && u.hp > 0 && !excluded.includes(u.id))
  const p = choices[Math.floor(s.rng() * choices.length)]
  if (!p) return -1
  return lead(s, p.id)
}
// Hand a soldier to a player. Used by random swaps and a chosen lead.
export function lead(s, id) {
  const p = s.units[id]
  if (!p || p.side || !p.hp) return -1
  p.target = -1
  p.vx = p.vz = 0
  p.pitch = 0
  if (distance(p, { x: p.gx, z: p.gz }) > 0.2) {
    const goal = p.waypoints[0] ?? { x: p.gx, z: p.gz }
    p.yaw = Math.atan2(goal.x - p.x, p.z - goal.z)
  }
  p.cd = Math.min(0.14, p.cd)
  p.path = []
  p.crouch = false
  if (onPost(p)) p.yaw = p.watch.yaw
  return p.id
}
// Who goes on when the man you are falls. A mate from his own squad, in a
// moment. With the whole squad gone somebody has to find you another one, and
// that takes a good deal longer: men are not lives to be spent.
export const mateWait = 75,
  squadWait = 540
export function heir(s, id, excluded = []) {
  const gone = s.units[id]
  const free = s.units.filter((u) => !u.side && u.hp > 0 && !excluded.includes(u.id))
  if (!free.length) return null
  const own = free.filter((u) => u.squad === gone?.squad)
  const near = (list) => list.reduce((a, b) => (distance(b, gone) < distance(a, gone) ? b : a))
  if (own.length) return { id: near(own).id, wait: mateWait, own: true }
  // Another squad, best one that still has a job in front of it.
  const busy = free.filter((u) => u.tactic === 'Advance' && u.lead === undefined)
  return { id: near(busy.length ? busy : free).id, wait: squadWait, own: false }
}
// A man in charge steadies everyone who can see him. When he falls his side
// stops where it is until somebody else picks up the whistle.
const earshot = 18,
  stunned = 210
function charge(s) {
  if (!s.officers) return
  s.lost ??= [-1e9, -1e9]
  for (const side of [0, 1]) {
    const chief = s.units[s.officers[side]]
    if (chief?.hp) continue
    if (chief && s.lost[side] < chief.death) {
      s.lost[side] = s.tick
      s.events.push({ kind: 'officer', side, id: chief.id })
    }
    if (s.tick < s.lost[side] + stunned) continue
    const next = s.units.find((u) => u.side === side && u.hp)
    if (!next) continue
    s.officers[side] = next.id
    next.officer = true
    s.events.push({ kind: 'command', side, id: next.id })
  }
}
export const leaderless = (s, side) => !!s.officers && !s.units[s.officers[side]]?.hp
const steadied = (s, u) => {
  const chief = s.officers && s.units[s.officers[u.side]]
  return !!chief?.hp && chief !== u && distance(chief, u) < earshot
}

// New orders in the middle of a battle go by runner. A squad beside the
// commander moves at once, one on the far flank hears of it half a minute
// later, and nobody moves while there is no one to send the runner.
export function runnerTime(s, squad) {
  const chief = s.units[s.officers?.[0]]
  const men = s.units.filter((u) => !u.side && u.hp && u.squad === squad)
  if (!chief?.hp || !men.length) return Infinity
  const d = Math.min(...men.map((u) => distance(u, chief)))
  return d < 9 ? 0 : d / 4.2
}
export function dispatch(s, squad, order) {
  const delay = runnerTime(s, squad)
  if (!Number.isFinite(delay)) return -1
  s.runners = (s.runners ?? []).filter((r) => r.squad !== squad)
  s.runners.push({ squad, order, at: s.tick + Math.round(delay * 30), sent: s.tick })
  return delay
}
function deliver(s) {
  for (const r of s.runners) {
    if (s.tick < r.at) continue
    r.done = true
    if (reorder(s, 0, r.squad, r.order)) s.events.push({ kind: 'orders', squad: r.squad })
  }
  s.runners = s.runners.filter((r) => !r.done)
}
// Sightings and the direction of incoming fire are shared along the line.
// A shout carries so far: `by` is the man who saw it, and only those near
// him, or near the place itself, can act on it.
function remember(s, side, x, z, by) {
  const list = s.intel[side]
  for (const c of list)
    if (Math.abs(c.x - x) < 4 && Math.abs(c.z - z) < 4) {
      c.x = x
      c.z = z
      c.tick = s.tick
      c.by = by ?? c.by
      return
    }
  list.push({ x, z, tick: s.tick, by })
  if (list.length > 16) list.shift()
}
const shout = 24
function recall(s, u, w) {
  let best = w.range + 15,
    found = null
  for (const c of s.intel[u.side]) {
    if (s.tick - c.tick > 150) continue
    const d = distance(c, u)
    if (d > shout && c.by && distance(c.by, u) > shout) continue
    if (d < best) {
      best = d
      found = c
    }
  }
  return found
}
function damage(s, u, hp, killer, strike) {
  const head = !!strike.head
  if (head && u.helmet) hp *= 0.75
  if (!head && u.armour) hp *= 0.8
  const before = u.hp
  u.hp = s.drill ? u.maxHp : Math.max(0, u.hp - hp)
  if (killer) killer.dealt += before - u.hp
  s.events.push({
    kind: 'hit',
    x: u.x,
    z: u.z,
    tick: s.tick,
    power: Math.min(1.5, hp / 75),
    yaw: u.yaw,
    low: u.crouch,
    ...strike,
    id: u.id,
    dead: !u.hp,
    by: killer?.id,
  })
  if (killer && killer.side !== u.side) startle(s, u, killer, !!strike.steel)
  if (!u.hp) {
    s.alive[u.side]--
    u.death = s.tick
    if (killer) killer.kills++
  } else if (killer && killer.side !== u.side) {
    remember(s, u.side, killer.x, killer.z, u)
    u.alertUntil = Math.max(u.alertUntil, s.tick + 300)
  }
}
// A man goes down. Whoever stands near enough to see it does not wait for his
// turn: he drops, and looks where it came from.
function startle(s, u, killer, quiet) {
  for (const t of s.units) {
    if (!t.hp || t === u || t.side !== u.side || s.hands.includes(t.id)) continue
    const d = distance(t, u)
    if (d > (quiet ? 6.5 : 17)) continue
    const l = distance(t, killer),
      fuzz = (((t.id * 7919 + s.tick * 31) % 1000) / 1000 - 0.5) * l * 0.2
    t.heard = { x: killer.x + fuzz, z: killer.z - fuzz, tick: s.tick, shot: true }
    t.alertUntil = Math.max(t.alertUntil, s.tick + 360)
    if (t.target < 0) t.startled = s.tick + 90
  }
}
// A noise, and how far it carries. Ears are read in seek().
function stir(s, x, z, reach, side) {
  ;(s.noises ??= []).push({ x, z, reach, side, tick: s.tick })
  if (s.noises.length > 24) s.noises.shift()
}
// The same round does the same harm whoever fires it.
const bite = 1.2
// Radial impulse comes from the actual burst, including a grenade that
// bounced away from its owner. No extra simulation randomness for visuals.
function blastHit(p, u, d) {
  return {
    blast: true,
    dx: d ? (u.x - p.x) / d : -Math.sin(u.yaw),
    dz: d ? (u.z - p.z) / d : Math.cos(u.yaw),
    y: u.crouch ? 0.65 : 1.04,
    offset: 0,
  }
}
// One camera rig for the rendered reticle and the host's manual shot calculation.
export const sight = {
  eyeHeight: (crouch) => (crouch ? 0.91 : 1.49),
  rise: (crouch) => (crouch ? 0.39 : 0.275),
  offset: (aim) => 0.49 - 0.09 * aim,
  distance: (aim, run = 0) => 1.48 - 0.39 * aim - 0.10 * run,
}
const eye = (u) => height(u.x, u.z) + sight.eyeHeight(u.crouch)
export function trace(x, y, z, dx, dy, dz, max, obstacles) {
  const d = wall(x, y, z, dx, dy, dz, max, obstacles)
  return terrainHit(x, y, z, dx, dy, dz, d)
}
// Trace fragments from just above the burst to the torso. Test only barriers
// which survived this shell. A fold in the ground can shelter you too.
export function blastShielded(origin, u, obstacles) {
  const d = distance(origin, u)
  if (d < 0.5) return false
  const y = height(origin.x, origin.z) + 0.43
  return (
    trace(
      origin.x,
      y,
      origin.z,
      (u.x - origin.x) / d,
      (eye(u) - 0.36 - y) / d,
      (u.z - origin.z) / d,
      d,
      obstacles,
    ) < d
  )
}
export function smokeRadius(s, cloud) {
  const age = s.tick - cloud.birth
  return 4.65 * clamp(Math.min(age / 22, (270 - age) / 52), 0, 1)
}
function obscured(u, t, x, z, radius) {
  const dx = t.x - u.x,
    dz = t.z - u.z,
    l = dx * dx + dz * dz
  if (l <= 6.25 || !radius) return false
  const f = clamp(((x - u.x) * dx + (z - u.z) * dz) / l, 0, 1)
  return (u.x + f * dx - x) ** 2 + (u.z + f * dz - z) ** 2 < radius * radius
}

// The dense, ground-level portion of the shell plume drifts with the wind.
export function dustRadius(age) {
  return 2.75 * clamp(Math.min(age * 5, (3.6 - age) * 0.78), 0, 1)
}

export function visible(u, t, s, y = eye(u)) {
  if (s?.screens.length) {
    for (const cloud of s.screens) if (obscured(u, t, cloud.x, cloud.z, smokeRadius(s, cloud))) return false
  }
  if (s?.dust) {
    const age = (s.tick - s.dust.birth) * step
    if (obscured(u, t, s.dust.x - 0.47 * age, s.dust.z, dustRadius(age))) return false
  }
  const d = distance(t, u)
  return (
    d < 0.01 ||
    trace(u.x, y, u.z, (t.x - u.x) / d, (eye(t) - 0.22 - y) / d, (t.z - u.z) / d, d, s?.obstacles) >= d
  )
}

// Fog limits identification, not the physical flight of a round. Both the
// assistance on a phone and bot perception must first identify a silhouette.
export function identified(u, t, s, d = distance(u, t)) {
  const sight = recognition(u.role, s.tick, t)
  return d < Math.min(weapons[u.weapon].range, sight) && visible(u, t, s)
}
// A bipod or sled gun needs a second to settle after moving.
export const unsteady = (u, w, tick) => (w.brace && (u.walking || tick < u.settleAt) ? w.brace : 1)
function shoot(s, u, yaw, slope, manual, loose = 0) {
  const w = weapons[u.weapon],
    rng = s.rng
  // A man who has been lying in wait shoots straighter than one who has just
  // run up, and that goes for the player too.
  const settled = u.still > 18
  const spread =
    (w.spread *
      (manual ? (u.zoom ? 0.1 : 0.5) * (1.9 - 0.9 * u.stamina) : settled ? 1.6 : 2.4) *
      (u.walking ? (manual ? 1.9 : 1.5) : 1) *
      (u.crouch ? 0.65 : 1) *
      unsteady(u, w, s.tick)) /
      u.aim +
    u.suppression * (manual ? 0.016 : 0.048) +
    (manual ? u.recoil * 0.021 : 0) +
    loose
  const rays = []
  for (let k = 0; k < (w.pellets || 1); k++)
    rays.push([yaw + (rng() + rng() - 1) * spread * 2, slope + (rng() + rng() - 1) * spread])
  u.recoil = Math.min(1, u.recoil + w.recoil * (u.crouch ? 0.65 : 1))
  u.ammo--
  u.cd = w.delay
  u.shots++
  s.broke ??= s.tick
  stir(s, u.x, u.z, 60, u.side)
  if (!manual) {
    if (++u.burst >= (w.auto ? (w.model === 2 && settled ? 8 : 5) : 1)) {
      u.cd += settled ? 0.6 + rng() * 1.1 : 1.06 + rng() * 1.48
      u.burst = 0
    }
  }
  if (w.heat) {
    u.heat = Math.min(1, u.heat + w.heat)
    if (u.heat >= 1) u.overheat = true
  }
  if (w.jam && rng() < w.jam) {
    u.jam = w.clear / u.handling
    s.events.push({ kind: 'jam', id: u.id, x: u.x, z: u.z })
  }
  // Armour-piercing rounds only stop on stone and earth.
  const walls = w.pierce ? s.obstacles.filter((c) => c.kind === 'stone') : s.obstacles
  const reach = Math.min(w.range * 1.35, 76),
    y = eye(u)
  let struck = false
  rays.forEach(([yaw, slope], k) => {
    const dx = Math.sin(yaw),
      dz = -Math.cos(yaw)
    const contact = !k ? {} : null
    const barrier = wall(u.x, y, u.z, dx, slope, dz, reach, walls, contact)
    let end = terrainHit(u.x, y, u.z, dx, slope, dz, barrier),
      victim
    for (const t of s.units) {
      if (t.hp <= 0 || t.side === u.side) continue
      const x = t.x - u.x,
        z = t.z - u.z,
        l = dx * x + dz * z
      if (l < 0 || l > end) continue
      const miss = Math.abs(x * dz - z * dx),
        impact = y + l * slope
      if (miss >= 2 || impact > eye(t) + 1) continue
      // A round passing the outside of a corner can come within the body's
      // tolerance on the other side. The hit and suppression must not wrap it.
      const along = Math.hypot(x, z)
      if (along && trace(u.x, y, u.z, x / along, (impact - y) / along, z / along, along, walls) < along)
        continue
      if (!k) {
        t.suppression = Math.min(1, t.suppression + (w.model === 2 ? 0.55 : 0.18) / t.nerve)
        // The crack tells the target roughly where the shooter is.
        const fuzz = ((u.id * 7919 + s.tick * 31) % 1000) / 1000 - 0.5
        remember(s, t.side, u.x + fuzz * along * 0.2, u.z - fuzz * along * 0.15, t)
      }
      if (miss < (manual ? 0.43 : 0.35) && impact > height(t.x, t.z) && impact < eye(t) + 0.32) {
        end = l
        victim = t
      }
    }
    if (!k)
      s.events.push({
        kind: 'shot',
        role: w.model,
        gun: u.weapon,
        stopped: !victim && end < reach,
        cover: !victim && end === barrier ? contact.id : undefined,
        id: u.id,
        x: u.x,
        y,
        z: u.z,
        dx,
        dz,
        ex: u.x + dx * end,
        ey: y + slope * end,
        ez: u.z + dz * end,
      })
    if (victim) {
      struck = true
      const head = y + slope * end > eye(victim) + 0.02
      damage(s, victim, w.damage * (head ? 1.65 : 1) * bite, u, {
        head,
        dx,
        dz,
        y: y + slope * end - height(victim.x, victim.z),
        offset: (victim.x - u.x) * dz - (victim.z - u.z) * dx,
      })
    }
  })
  if (struck) u.hits++
}
// `about` counts down while a guard has turned his back on his post, because
// somebody is behind him.
function onPost(u) {
  return u.watch && !u.about && distance(u, u.watch) < 0.55
}
function watching(u, t) {
  return !onPost(u) || distance(u, t) < 4 || inArc(u.watch.yaw, t.x - u.x, t.z - u.z)
}
// Seeing takes time. A shape in the fog has to be looked at before it is a
// man, longer the further off, the lower and the stiller it is, and longest
// for somebody who expects nothing. Ears work in every direction.
function seek(s, u) {
  const w = weapons[u.weapon]
  const calm = s.tick > u.alertUntil
  let near = w.range,
    chosen = null,
    heard = null,
    loudest = 0
  const heading = onPost(u) ? u.watch.yaw : u.yaw
  const dx = Math.sin(heading),
    dz = -Math.cos(heading)
  for (const t of s.units) {
    if (t.side === u.side || t.hp <= 0) continue
    const d = distance(t, u)
    if (!d) continue
    if (t.loud > d && t.loud - d > loudest) {
      loudest = t.loud - d
      heard = t
    }
    if (d >= near) continue
    // A close footstep or a nearby weapon can draw a turn. Neither reveals
    // a soldier behind solid cover. Quiet flanks outside the arc go unseen.
    const facing = (t.x - u.x) * dx + (t.z - u.z) * dz
    if (!watching(u, t)) continue
    if (facing < arcCos * d && !(t.recoil > 0.06 && d < 20) && !(t.walking && !t.crouch && d < 4)) continue
    if (!identified(u, t, s, d)) continue
    chosen = t
    near = d
  }
  if (s.noises)
    for (const n of s.noises) {
      const d = distance(n, u)
      if (d > n.reach || s.tick - n.tick > 9) continue
      // Gunfire anywhere on the ridge wakes everyone who can hear it.
      if (n.reach > 30) {
        u.alertUntil = Math.max(u.alertUntil, s.tick + 360)
        if (n.side !== u.side && d < 34) heard ??= { x: n.x, z: n.z, shot: true }
      } else if (n.side !== u.side && !heard) heard = n
    }
  if (!chosen) {
    if (heard) {
      const d = distance(heard, u),
        fuzz = (((u.id * 7919 + s.tick * 31) % 1000) / 1000 - 0.5) * d * 0.3
      u.heard = { x: heard.x + fuzz, z: heard.z - fuzz, tick: s.tick, shot: !!heard.shot }
      if (calm) u.alertUntil = s.tick + 75
    }
    u.notice = Math.max(0, u.notice - 0.16)
    if (!u.notice) u.heed = -1
    return null
  }
  const limit = Math.min(w.range, recognition(u.role, s.tick, chosen)),
    far = near / limit
  let needs = 0.12 + 2.1 * far * far
  needs *= chosen.recoil > 0.06 ? 0.2 : chosen.loud > 10 ? 0.6 : chosen.crouch ? (chosen.walking ? 1.35 : chosen.still > 12 ? 3.2 : 1.9) : 1
  needs *= calm ? 1.7 : 0.55
  if (u.heed !== chosen.id) {
    u.heed = chosen.id
    u.notice *= 0.5
  }
  u.notice += 8 * step / needs
  if (u.notice < 1) {
    u.glance = { x: chosen.x, z: chosen.z, tick: s.tick }
    return null
  }
  u.notice = 1
  u.target = chosen.id
  chosen.seen = s.tick
  // Nobody shoots well in the first second of a surprise.
  u.readyAt = s.tick + (u.still > 18 ? 5 : 13) + ((u.id * 7) % 7) + Math.round(near * 0.34) + (chosen.crouch ? 4 : 0) + (calm ? 21 : 0)
  remember(s, u.side, chosen.x, chosen.z, u)
  return chosen
}
// Wire is quicker to walk round than to climb through.
function wayTo(s, u, goal) {
  const gaps = lanes(u, goal)
  if (!gaps.length) return pathTo(u, goal, s.obstacles)
  const out = []
  let from = u
  for (const p of gaps) {
    const q = { ...p, lane: true }
    move(q, 0, 0, s.obstacles)
    out.push(...pathTo(from, q, s.obstacles))
    out[out.length - 1].lane = true
    from = q
  }
  out.push(...pathTo(from, goal, s.obstacles))
  return out
}
// Follow a cached route, rebuild it when cover falls, and step around a
// soldier who has stalled against a corner or another man.
function walk(s, u, goal, speed) {
  const path = u.path
  while (path.length > 1 && (distance(u, path[0]) < (path[0].lane ? 0.8 : 0.17) || (!path[0].lane && walkable(u, path[1], s.obstacles)))) path.shift()
  if (
    !path.length ||
    u.breachCount !== s.destroyed.length ||
    distance(goal, path[path.length - 1]) > 1.3 ||
    ((s.tick + u.id) % 18 === 0 && !walkable(u, path[0], s.obstacles))
  ) {
    u.path = wayTo(s, u, goal)
    u.breachCount = s.destroyed.length
  }
  const wp = u.path.length === 1 ? goal : u.path[0]
  const len = Math.max(0.08, distance(wp, u))
  const dx = (wp.x - u.x) / len,
    dz = (wp.z - u.z) / len
  // Nobody reaches a run in one step or turns on the spot at speed.
  const heading = Math.atan2(dx, -dz)
  const turn = Math.abs(Math.atan2(Math.sin(heading - u.moveYaw), Math.cos(heading - u.moveYaw)))
  const top = speed * (turn > 1.2 && u.tread > 0.06 ? 0.45 : 1)
  u.tread = top > u.tread ? Math.min(top, u.tread + 0.0085) : Math.max(top, u.tread - 0.017)
  const pace = Math.min(u.tread, distance(goal, u))
  move(u, dx * pace, dz * pace, s.obstacles)
  u.walking = true
  u.moveYaw = heading
  if (!u.stuck || distance(u, u.stuck) > 0.6) u.stuck = { x: u.x, z: u.z, tick: s.tick }
  else if (s.tick - u.stuck.tick > 75) {
    const a = u.moveYaw + (u.id % 2 ? 1.57 : -1.57)
    u.detour = { x: u.x + Math.sin(a) * 2.6, z: u.z - Math.cos(a) * 2.6, until: s.tick + 36 }
    u.path = []
    u.stuck = null
  }
  return { dx, dz }
}
function turnTo(u, yaw, rate) {
  const turn = Math.atan2(Math.sin(yaw - u.yaw), Math.cos(yaw - u.yaw))
  u.yaw += clamp(turn, -rate, rate)
  return turn
}
function lob(s, u, target) {
  const d = distance(u, target)
  const pitch = 0.5 * Math.asin(clamp((9.81 * d * 0.93) / 225, 0, 1))
  const yaw = Math.atan2(target.x - u.x, u.z - target.z)
  throwFrag(s, u, Math.sin(yaw), Math.cos(yaw), pitch)
}
// Cold steel. A man who never saw it coming goes down without a sound; one
// who is looking at you gets an arm up.
function stab(s, u, t) {
  const d = Math.max(0.2, distance(u, t))
  const dx = (t.x - u.x) / d,
    dz = (t.z - u.z) / d
  const front = Math.sin(t.yaw) * -dx - Math.cos(t.yaw) * -dz
  const aware = t.target === u.id || (s.hands.includes(t.id) ? front > -0.2 : (t.notice > 0.75 && t.heed === u.id) || front > 0.55)
  u.stab = 1
  u.cd = 0.85
  damage(s, t, aware ? 52 : 400, u, { head: false, dx, dz, y: 1.12, offset: 0, steel: true })
  s.events.push({ kind: 'stab', id: u.id, x: u.x, z: u.z })
  stir(s, u.x, u.z, aware ? 9 : 3.5, u.side)
  if (aware && t.hp && !s.hands.includes(t.id)) {
    t.target = u.id
    t.notice = 1
    t.readyAt = Math.min(t.readyAt, s.tick + 10)
  }
}
export const armsLength = 1.75
// The man a blade would reach: close, in front, nothing in between.
export function inReach(s, u) {
  const a = Math.sin(u.yaw),
    b = -Math.cos(u.yaw)
  let best = armsLength,
    found = null
  for (const t of s.units) {
    if (!t.hp || t.side === u.side) continue
    const d = distance(t, u)
    if (d >= best || (t.x - u.x) * a + (t.z - u.z) * b < d * 0.62) continue
    if (!walkable(u, t, s.obstacles) && !visible(u, t, s)) continue
    best = d
    found = t
  }
  return found
}
// Low ground close by that hides a kneeling man from one direction and
// still lets him see over the edge when he stands up.
function dip(s, u, front) {
  const d = Math.max(1, distance(u, front)),
    ax = (front.x - u.x) / d,
    az = (front.z - u.z) / d
  const hidden = (p) => {
    const at = { x: p.x + ax * 16, z: p.z + az * 16 }
    const from = height(at.x, at.z) + 1.5,
      low = height(p.x, p.z) + 0.75,
      high = height(p.x, p.z) + 1.4
    return trace(at.x, from, at.z, -ax, (low - from) / 16, -az, 16, s.obstacles) < 15.6 && trace(at.x, from, at.z, -ax, (high - from) / 16, -az, 16, s.obstacles) >= 15.6
  }
  if (hidden(u)) return { x: u.x, z: u.z }
  for (const r of [1.4, 2.8])
    for (let i = 0; i < 8; i++) {
      const p = { x: u.x + Math.sin(i * 0.785) * r, z: u.z + Math.cos(i * 0.785) * r }
      move(p, 0, 0, s.obstacles)
      if (walkable(u, p, s.obstacles) && hidden(p)) return p
    }
  return null
}
function bot(s, u) {
  const r = roles[u.role],
    w = weapons[u.weapon]
  const post = onPost(u)
  // Scan intermittently, but never track a cached target through cover.
  let target = s.units[u.target]
  if (target && (!target.hp || !watching(u, target) || !identified(u, target, s))) {
    // Out of sight is not out of mind. He comes back quicker the second time.
    u.notice = target.hp ? 0.7 : 0
    u.target = -1
    target = null
    u.burst = 0
  }
  if (!target && (s.tick + u.id) % 8 === 0) target = seek(s, u)
  else if (target && (s.tick + u.id) % 20 === 0) {
    // Somebody nearer matters more.
    const d = distance(target, u)
    for (const t of s.units) {
      if (t.side === u.side || !t.hp || t === target) continue
      const l = distance(t, u)
      if (l > d * 0.6 || !watching(u, t) || (!inArc(u.yaw, t.x - u.x, t.z - u.z) && l > 3) || !identified(u, t, s, l)) continue
      target = t
      u.target = t.id
      u.readyAt = s.tick + 7
      break
    }
  }
  if (target || u.suppression > 0.1) u.alertUntil = Math.max(u.alertUntil, s.tick + 240)
  if (target) target.seen = s.tick
  const lead = u.lead !== undefined && s.units[u.lead]?.hp ? s.units[u.lead] : null
  // A squad that creeps keeps its fingers off the trigger until it has to.
  const hush = !!u.hush && !(target && (target.target === u.id || distance(target, u) < 4.5)) && u.suppression < 0.3
  // Without a target of his own, a soldier still reacts to what the
  // squad has seen and to the direction of incoming fire.
  let threat = target || s.drill ? null : recall(s, u, w)
  if (!target && !hush && u.heard && s.tick - u.heard.tick < 100 && (!threat || (u.heard.shot && distance(u.heard, u) < distance(threat, u)))) threat = u.heard
  if (u.about) u.about--
  if (threat && u.watch && (threat !== u.heard || threat.shot) && distance(threat, u) < 27 && !inArc(u.watch.yaw, threat.x - u.x, threat.z - u.z)) u.about = 120
  if (threat && !watching(u, threat)) threat = null
  const startled = s.tick < (u.startled ?? 0) && !hush
  if (target && u.load > 0 && w.reload === 'single' && u.ammo >= 2) u.load = 0
  let x = u.gx,
    z = u.gz
  // Before the whistle, or with nobody left to give the word, stay put.
  const waiting = s.tick < u.go || (!!s.officers && leaderless(s, u.side) && !u.alone && !u.storm)
  const holding = u.tactic === 'Hold' || waiting
  let following = null
  if (lead && !waiting && !u.storm) {
    // Two files behind the man who leads. When he stops they spread out and
    // look for something to lie behind, each facing his own way.
    const file = u.file ?? 0,
      wide = file % 2 ? 1.7 : -1.7,
      deep = 2 + 1.7 * Math.floor(file / 2)
    const a = Math.sin(lead.moveYaw),
      b = Math.cos(lead.moveYaw)
    if (lead.still < 40) {
      following = lead
      x = lead.x - a * deep + b * wide
      z = lead.z + b * deep + a * wide
      u.rest = null
    } else {
      u.rest ??= { x: lead.x - a * deep * 0.8 + b * wide * 1.5, z: lead.z + b * deep * 0.8 + a * wide * 1.5 }
      if (distance(u.rest, lead) > 14) u.rest = null
      else {
        x = u.gx = u.rest.x
        z = u.gz = u.rest.z
      }
    }
  }
  const staging = following || waiting ? null : u.waypoints[0]
  if (waiting) {
    if (!u.halt) {
      const spot = shelter(u, { x: u.x, z: u.z + (u.side ? 30 : -30) }, s.obstacles)
      u.halt = s.tick > s.zero && spot && distance(spot, u) < 4 ? spot : { x: u.x, z: u.z }
    }
    x = u.halt.x
    z = u.halt.z
    if (u.watch) {
      x = u.watch.x
      z = u.watch.z
    }
    following = null
  } else u.halt = null
  if (staging) {
    x = staging.x
    z = staging.z
  }
  // Go and look at what that noise was, then go back.
  const probing = u.probe && !target && !waiting && s.tick < u.probe.until
  if (u.probe && !probing) u.probe = null
  if (probing) {
    x = u.probe.x
    z = u.probe.z
    if (distance(u, u.probe) < 1.6) u.probe.until = Math.min(u.probe.until, s.tick + 60)
  }
  if (u.hunt && !target) {
    x = u.hunt.x
    z = u.hunt.z
  }
  // Working round to the side of somebody the others are holding down, or
  // being one of the others.
  const flanking = u.task && !waiting && !following
  const pinning = u.pin > s.tick && !flanking && !u.storm
  if (flanking) {
    x = u.task.x
    z = u.task.z
  }
  if (pinning) {
    u.prop ??= shelter(u, danger0(target, threat, u), s.obstacles) ?? { x: u.x, z: u.z }
    x = u.prop.x
    z = u.prop.z
  } else u.prop = null
  if (!holding && !staging && !lead && !u.storm && u.role === 4) {
    let best = 16
    for (const t of s.units) {
      if (t === u || t.side !== u.side || !t.hp || t.hp >= t.maxHp * 0.8) continue
      const d = distance(u, t)
      if (d < best) {
        best = d
        x = t.x
        z = t.z
      }
    }
  }
  if (
    !s.drill &&
    u.side &&
    u.role === 1 &&
    target &&
    !s.command.screen &&
    u.smoke &&
    (u.suppression > 0.1 || u.hp < u.maxHp) &&
    distance(u, target) > 8 &&
    distance(u, target) < 21 &&
    !holding
  ) {
    // Screen a contested crossing once. The cloud also blocks red sight.
    const yaw = Math.atan2(target.x - u.x, u.z - target.z)
    throwSmoke(s, u, Math.sin(yaw), Math.cos(yaw), Math.min(10, distance(u, target) * 0.65))
    s.command.screen = true
  }
  // The first man at a door sends a grenade in ahead of the squad.
  if (u.throwAt) {
    const d = distance(u, u.throwAt)
    if (s.tick > u.throwAt.until || !u.frag) u.throwAt = null
    else if (d > 7 && d < 20) {
      lob(s, u, u.throwAt)
      u.throwAt = null
      u.lobAt = s.tick + 240
    }
  }
  // Riflemen and raiders bomb a man who has dug in.
  if (!s.drill && target && !hush && u.frag && u.role < 2 && target.crouch && s.tick >= (u.lobAt ?? 600)) {
    const d = distance(u, target)
    if (d > 9 && d < 22 && (s.tick + u.id) % 30 === 0) {
      u.lobAt = s.tick + 240
      if (s.rng() < 0.45) lob(s, u, target)
    }
  }
  // Somebody behind that wall who will not come out: post him one.
  if (!s.drill && !target && threat && threat !== u.heard && !hush && u.frag && u.role < 2 && s.tick >= (u.lobAt ?? 0) && (s.tick + u.id) % 30 === 0) {
    const d = distance(u, threat)
    if (d > 9 && d < 21 && s.tick - threat.tick < 100 && s.rng() < 0.3) {
      u.lobAt = s.tick + 300
      lob(s, u, threat)
    }
  }
  const danger = target ?? threat
  // A man told to hold a place holds it. One who happens to be standing about
  // in the open does not.
  const rooted = holding && (post || waiting || u.precise || u.customOrder || !(startled || u.about))
  if (
    !s.drill &&
    danger &&
    !rooted &&
    !u.storm &&
    !hush &&
    (!staging || target) &&
    !following &&
    (startled || u.load > 0 || u.suppression > 0.46 || u.hp < u.maxHp * 0.35 || (staging && s.tick - (u.dove ?? 0) > 240)) &&
    (s.tick + u.id) % 12 === 0 &&
    s.tick >= (u.coverUntil ?? 0)
  ) {
    u.shelter = shelter(u, danger, s.obstacles)
    u.coverUntil = s.tick + (staging ? 110 : 48)
    if (staging) u.dove = s.tick
  }
  const diving = u.shelter && s.tick < u.coverUntil && !rooted && !following && !u.storm && !flanking && !pinning
  if (diving) {
    x = u.shelter.x
    z = u.shelter.z
  }
  // Behind a man who has not noticed: finish him quietly. One goes, and he
  // goes round to the back.
  let stalking = false
  if (target && hush && u.role !== 2 && distance(u, target) < 11 && target.target !== u.id) {
    const mates = s.teams.find((q) => q.side === u.side && q.k === u.squad).men
    if (!mates.some((id) => id !== u.id && !s.hands.includes(id) && s.units[id].hp > 0 && distance(s.units[id], target) < distance(u, target))) {
      stalking = true
      x = target.x - Math.sin(target.yaw) * 0.9
      z = target.z + Math.cos(target.yaw) * 0.9
    }
  }
  // Get clear of a live grenade.
  let dodging = false
  for (const g of s.grenades) {
    const gd = distance(g, u)
    if (g.fuse - s.tick < 50 && gd < 5.5) {
      const k = 7 / Math.max(0.3, gd)
      x = u.x + (u.x - g.x) * k
      z = u.z + (u.z - g.z) * k
      dodging = true
      break
    }
  }
  // At the post, find a firing position behind cover that faces the threat.
  let settled = false
  if (
    !u.watch &&
    !u.precise &&
    !u.customOrder &&
    !s.drill &&
    !staging &&
    !following &&
    !diving &&
    !dodging &&
    !stalking &&
    !probing &&
    !u.hunt &&
    !u.stroll &&
    !flanking &&
    !pinning &&
    !target
  ) {
    const site = { x: u.gx, z: u.gz }
    if (distance(u, site) < 7) {
      settled = true
      const key = Math.round(u.gx * 8) * 100000 + Math.round(u.gz * 8) + s.destroyed.length * 1e9
      if (u.nestKey !== key && (s.tick + u.id) % 15 === 0) {
        u.nestKey = key
        const front = threat ?? (u.face !== undefined ? { x: u.gx + Math.sin(u.face) * 30, z: u.gz - Math.cos(u.face) * 30 } : { x: u.gx, z: u.gz + (u.side ? 30 : -30) })
        const spot = shelter(site, front, s.obstacles) ?? (u.storm ? null : dip(s, site, front))
        u.nest = spot && distance(spot, site) < 3.6 ? spot : null
      }
      if (u.nest) {
        x = u.nest.x
        z = u.nest.z
      }
    }
  }
  if (u.detour && s.tick < u.detour.until && !diving && !dodging) {
    x = u.detour.x
    z = u.detour.z
  }
  const goal = { x, z }
  move(goal, 0, 0, s.obstacles)
  const d = distance(goal, u)
  u.remaining = d + u.waypoints.length * 14
  // Alternate overwatch in short bounds. Men already beside a parapet
  // can stay put to cover the crossing while their squadmates move up.
  const bounding = (Math.floor((s.tick + u.role * 25) / 88) + (u.id % 5)) % 2 === 0
  const overwatch =
    target &&
    (!staging || !hush) &&
    !holding &&
    !u.storm &&
    !following &&
    !(flanking && distance(u, target) > 13) &&
    d > 2 &&
    (bounding || flanking)
  const stop =
    !diving &&
    !dodging &&
    !stalking &&
    !(u.pullback > s.tick) &&
    target &&
    !hush &&
    (overwatch ||
      (!staging &&
        !holding &&
        !u.storm &&
        !following &&
        (u.role === 3 || w.scope || ((u.role === 2 || w.brace) && d < 8))) ||
      distance(target, u) < (u.storm ? 3 : 5))
  // Freeze when a lamp or an eye comes your way and you have not been made.
  const freeze = hush && !target && s.units[u.heeded]?.heed === u.id && s.units[u.heeded].notice > 0.4
  const brace = s.impact && fuze(s.tick) < 0.58 && distance(s.impact, u) < 9
  // Men at rest keep their heads down and look over the top now and then.
  // A guard on a hold watches more. Any alarm brings everyone up to look.
  const watch = holding ? 95 : 60
  const peek = (s.tick + u.id * 23) % 160 < watch || (threat && (s.tick + u.id * 7) % 70 < 45)
  const resting = settled && d < 1 && !peek && !dodging
  // Past our own wire a quiet squad goes on hands and knees.
  const creeping = hush && (u.side ? u.z > -14 : u.z < 14)
  u.crouch =
    !!brace ||
    !!(diving && d < 1.6) ||
    (creeping && !dodging) ||
    (!!lead && !target && lead.crouch && !u.storm) ||
    (!!target && !u.storm && (u.suppression > 0.54 || ((stop || holding) && u.cd > 0.4))) ||
    (!target && (startled || (!!u.about && !u.walking) || resting || (u.hp < u.maxHp * 0.35 && settled)))
  if (post && !dodging) {
    // Up to look and to shoot, down to work the bolt.
    if (u.watch.parapet) u.crouch = !!brace || (target ? u.cd > 0.35 || u.suppression > 0.5 : (s.tick + u.id * 31) % 170 > (s.tick < u.alertUntil ? 104 : 132))
    else u.crouch = !!brace || (u.watch.parapet === false && s.tick < u.alertUntil && u.id % 2 === 0)
  }
  const near = u.watch || u.precise ? 0.18 : following ? 1.15 : stalking ? 0.3 : 0.8
  if (d > near && !stop && !freeze) {
    const pace = u.crouch
      ? following || creeping
        ? 0.44
        : 0.39
      : diving || dodging || u.storm || u.pullback > s.tick
        ? 0.98
        : following && d > 5
          ? 1.06
          : u.hurry
            ? 0.95
            : u.stroll && u.alertUntil < s.tick
              ? 0.34
              : probing
                ? 0.42
                : target
                  ? 0.62
                  : flanking
                    ? 0.95
                    : u.hush
                      ? 0.55
                      : s.tick > u.alertUntil
                        ? 0.62
                        : 0.83
    let speed =
      r.speed * (w.speed ?? 1) * u.pace * (u.armour ? 0.9 : 1) * step * pace * (1 - 0.4 * u.suppression) * going(u)
    // Keep the squad together. A man well ahead of the rest slows to let them close up.
    if (!u.watch && !following && !u.customOrder && !target && !diving && !dodging && !u.storm && u.squadSize > 1) {
      const mean = s.cohesion?.get(u.side * 1000 + u.squad)
      if (mean !== undefined && u.remaining + 8 < mean) speed *= 0.35
    }
    walk(s, u, goal, Math.min(d, speed))
    if (!target) u.yaw = u.moveYaw
  } else u.stuck = null
  const glance = u.glance && s.tick - u.glance.tick < 45 && u.notice > 0.2 ? u.glance : null
  if (!target && !u.walking && glance) turnTo(u, Math.atan2(glance.x - u.x, u.z - glance.z), 0.05)
  else if (!target && !u.walking && post) {
    turnTo(u, u.watch.yaw + (u.watch.parapet !== undefined ? 0.5 * Math.sin(s.tick * 0.02 + u.id * 1.7) : 0), 0.14)
  } else if (!target && !u.walking && !s.drill && s.tick > 60) {
    // Scan the approach after reaching a post, including after a turn
    // around a sandbag that would otherwise leave the guard facing away.
    // Turn toward reported contacts and shots fired from the fog.
    if (threat) {
      const yaw = Math.atan2(threat.x - u.x, u.z - threat.z) + 0.22 * Math.sin(s.tick * 0.05 + u.id)
      turnTo(u, yaw, 0.1)
    } else if (u.face !== undefined) turnTo(u, u.face + 0.5 * Math.sin(s.tick * 0.03 + u.id), 0.09)
    else if (lead) turnTo(u, lead.yaw + ((u.file ?? 0) % 2 ? 1 : -1) * (0.5 + 0.4 * Math.floor((u.file ?? 0) / 2)) + 0.3 * Math.sin(s.tick * 0.02 + u.id), 0.07)
    else {
      // Nothing to see yet. An uneasy man looks round faster and further.
      const uneasy = s.tick < u.alertUntil
      turnTo(u, (u.side ? Math.PI : 0) + (uneasy ? 1 : 0.78) * Math.sin(s.tick * (uneasy ? 0.034 : 0.022) + u.id), 0.074)
    }
  }
  if (threat && !hush && !target && !s.drill && threat !== u.heard) suppress(s, u, w, threat)
  if (target) {
    // Movement and bracing can put a wall between the eyes and the target
    // on the actual trigger tick. Recheck from the final stance and position.
    if (!identified(u, target, s)) {
      u.target = -1
      u.burst = 0
      return
    }
    const angle = turnTo(u, Math.atan2(target.x - u.x, u.z - target.z), 0.126)
    if (distance(u, target) < armsLength - 0.1 && u.cd <= 0 && Math.abs(angle) < 0.5) return stab(s, u, target)
    if (hush) return
    if (Math.abs(angle) < 0.127 && ready(u) && s.tick >= u.readyAt) {
      shoot(s, u, u.yaw, (eye(target) - 0.22 - eye(u)) / Math.max(0.5, distance(u, target)), false)
    }
  }
}
const danger0 = (target, threat, u) => target ?? threat ?? { x: u.x + Math.sin(u.yaw) * 12, z: u.z - Math.cos(u.yaw) * 12 }
// What the ground and his wounds leave of a man's pace.
const going = (u) => (0.72 + 0.28 * Math.min(1, u.hp / (0.55 * u.maxHp))) * (tangled(u.x, u.z) ? 0.27 : 1)
const ready = (u) => u.cd <= 0 && !u.load && u.ammo > 0 && !u.jam && !u.overheat
// Fire into the area of a reported contact to keep heads down, if the
// muzzle is clear of the parapet. Bolt rifles fire slow aimed rounds.
function suppress(s, u, w, threat) {
  if (u.crouch || u.suppression > 0.6 || !ready(u) || s.tick < u.readyAt) return
  // Rifles answer incoming fire. Automatic weapons sweep the lane.
  if (!w.auto && !(u.pin > s.tick) && (u.suppression < 0.05 || (u.role !== 0 && u.role !== 3))) return
  const td = distance(u, threat)
  if (td < 5 || td > w.range) return
  const yaw = Math.atan2(threat.x - u.x, u.z - threat.z)
  if (Math.abs(Math.atan2(Math.sin(yaw - u.yaw), Math.cos(yaw - u.yaw))) > 0.2) return
  const y = eye(u),
    slope = (height(threat.x, threat.z) + 1.05 - y) / td
  if (trace(u.x, y, u.z, Math.sin(yaw), slope, -Math.cos(yaw), td, s.obstacles) < td - 2.5) return
  shoot(s, u, yaw, slope, false, 0.035)
  if (!w.auto) u.cd += 1.8 + s.rng() * 2.4
}
function throwSmoke(s, u, a, b, range) {
  u.smoke--
  const length = wall(u.x, eye(u) + 0.8, u.z, a, 0, -b, range, s.obstacles)
  const cloud = {
    x: clamp(u.x + a * length, -field.x, field.x),
    z: clamp(u.z - b * length, -field.z, field.z),
    birth: s.tick + 21,
    id: u.id,
    sx: u.x,
    sz: u.z,
  }
  s.screens.push(cloud)
  s.events.push({ kind: 'throw', id: u.id, x: u.x, z: u.z })
}
function throwFrag(s, u, a, b, pitch) {
  u.frag--
  const speed = 15 * Math.cos(pitch)
  s.grenades.push({
    id: u.id,
    x: u.x,
    y: eye(u),
    z: u.z,
    vx: a * speed,
    vy: 15 * Math.sin(pitch),
    vz: -b * speed,
    fuse: s.tick + 51,
  })
  s.events.push({ kind: 'throw', id: u.id, x: u.x, z: u.z })
}
function player(s, u, input) {
  const r = roles[u.role],
    w = weapons[u.weapon]
  u.yaw = input.yaw
  u.pitch = input.pitch
  u.zoom = input.zoom
  u.crouch = !!input.crouch
  const a = Math.sin(u.yaw),
    b = Math.cos(u.yaw)
  const run = sprintFactor(w)
  const length = Math.hypot(input.x, input.z)
  const rush =
    run > 0 &&
    input.sprint &&
    !u.exhausted &&
    input.z > 0.64 &&
    input.z >= length * 0.8 &&
    !u.zoom &&
    !u.crouch &&
    !input.fire &&
    !input.reload &&
    !input.frag &&
    !input.smoke &&
    !u.load &&
    !u.jam &&
    !tangled(u.x, u.z)
  const speed = r.speed * (w.speed ?? 1) * u.pace * (u.armour ? 0.9 : 1) * going(u)
  const v = (speed * (u.crouch ? 0.44 : u.zoom ? 0.58 : rush ? 0.94 * run : 0.94)) / Math.max(1, length)
  const tx = (input.x * b + input.z * a) * v,
    tz = (input.x * a - input.z * b) * v
  // Accelerate in world space. A fast turn changes heading before the
  // planted boot redirects the body. Brake quickly on release or ADS.
  const alpha = 1 - Math.exp(-step * (!length || u.zoom || u.crouch || input.fire ? 25 : rush ? 8 : 16))
  u.vx += (tx - u.vx) * alpha
  u.vz += (tz - u.vz) * alpha
  if (!length && Math.hypot(u.vx, u.vz) < 0.08) u.vx = u.vz = 0
  const prevX = u.x,
    prevZ = u.z
  move(u, u.vx * step, u.vz * step, s.obstacles)
  u.vx = (u.x - prevX) / step
  u.vz = (u.z - prevZ) / step
  if (u.vx || u.vz) u.moveYaw = Math.atan2(u.vx, -u.vz)
  u.sprinting = !!rush && Math.hypot(u.vx, u.vz) > speed
  if (u.sprinting) {
    u.stamina = Math.max(
      0,
      u.stamina - (step * (u.armour ? 1.32 : 1)) / (w.model === 1 || w.model === 4 ? 6 : 4.6),
    )
    if (u.stamina === 0) u.exhausted = true
  }
  if (input.frag && u.frag > 0) throwFrag(s, u, a, b, clamp(input.pitch + 0.49, -0.28, 1.08))
  if (input.smoke && u.smoke > 0) throwSmoke(s, u, a, b, clamp(13 + input.pitch * 11, 5, 19))
  u.walking = !!(u.vx || u.vz)
  if (input.reload && !u.load && !u.jam && u.ammo < w.magazine) u.load = reloadTime(w, u.ammo) / u.handling
  // A tube or a shotgun can be fired between cartridges.
  if (input.fire && u.load > 0 && w.reload === 'single' && u.ammo > 0) u.load = 0
  if (input.whistle) whistle(s, u.side, u)
  // Close enough to touch: the blade, not the trigger. One press, one thrust.
  const victim = input.fire ? inReach(s, u) : null
  if (victim) {
    if (u.cd <= 0 && !u.held) stab(s, u, victim)
    u.held = true
    return
  }
  if (!input.fire) u.held = false
  else if (u.held && weapons[u.weapon].auto !== true) return
  if (input.fire && ready(u)) {
    // Align muzzle with the over-shoulder camera. Soft aim assist inside a narrow cone.
    const aim = u.zoom ? 1 : 0,
      offset = sight.offset(aim),
      rise = sight.rise(u.crouch),
      back = sight.distance(aim)
    const zero = u.zoom ? 30 : 20
    let yaw = u.yaw + Math.atan2(offset, zero),
      slope = Math.tan(u.pitch) + rise / zero,
      best = u.zoom ? 0.032 : 0.05
    for (const t of s.units) {
      if (!t.hp || t.side === u.side) continue
      const x = t.x - u.x,
        z = t.z - u.z,
        l = a * x - b * z
      if (l <= 0 || l > w.range * 1.35) continue
      const h = eye(t) - 0.17 - eye(u),
        off = x * b + z * a
      const delta = Math.hypot(off - offset, h - rise - l * Math.tan(u.pitch)) / (l + back)
      if (delta < best && identified(u, t, s)) {
        yaw = Math.atan2(x, -z)
        slope = h / Math.hypot(x, z)
        best = delta
      }
    }
    shoot(s, u, yaw, slope, true)
  }
}
// Sweep the airborne segment through the same walls and terrain as bullets.
// A blocked grenade drops on the near side and can hurt its thrower.
function grenades(s) {
  for (let i = s.grenades.length - 1; i >= 0; i--) {
    const g = s.grenades[i]
    if (s.tick >= g.fuse) {
      s.grenades.splice(i, 1)
      const owner = s.units[g.id]
      // A grenade against planks or a sandbag wall makes a door where there
      // was none. Stone only loses its mortar.
      const holed = s.obstacles.filter((c) => c.kind !== 'stone' && c.w * c.d < 9 && Math.hypot(Math.max(0, Math.abs(c.x - g.x) - c.w / 2), Math.max(0, Math.abs(c.z - g.z) - c.d / 2)) < (c.post === undefined ? 0 : 0.75)).map((c) => c.id)
      if (holed.length) {
        s.destroyed.push(...holed)
        s.obstacles = s.obstacles.filter((c) => !holed.includes(c.id))
      }
      s.events.push({ kind: 'shell', x: g.x, z: g.z, frag: true, breached: holed })
      s.broke ??= s.tick
      stir(s, g.x, g.z, 70, owner.side)
      for (const u of s.units) {
        if (!u.hp || (u.side === owner.side && u !== owner)) continue
        const d = distance(g, u)
        if (d > 9 || blastShielded(g, u, s.obstacles)) continue
        // The blast costs everybody near it a second or more. That second is
        // what the men at the door are waiting for.
        if (!s.hands.includes(u.id)) {
          u.target = -1
          u.notice = 0
          u.cd = Math.max(u.cd, d < 6 ? 1.5 : 0.8)
        }
        u.suppression = Math.max(u.suppression, d < 6 ? 1 : 0.6)
        if (d > 6) continue
        damage(s, u, (6 - d) * (u.crouch ? 18 : 27), u === owner ? undefined : owner, blastHit(g, u, d))
      }
      continue
    }
    const speed = Math.hypot(g.vx, g.vz)
    g.vy -= step * 9.81
    if (speed > 0) {
      const dx = g.vx / speed,
        dz = g.vz / speed
      const length = trace(g.x, g.y, g.z, dx, g.vy / speed, dz, speed * step, s.obstacles)
      const blocked = length < speed * step
      const travel = blocked ? Math.max(0, length - 0.08) : length
      g.x = clamp(g.x + dx * travel, -field.x, field.x)
      g.z = clamp(g.z + dz * travel, -field.z, field.z)
      if (blocked) {
        g.vx = g.vz = 0
        g.vy = Math.min(0, g.vy)
      }
    }
    const floor = height(g.x, g.z) + 0.09
    g.y = Math.max(floor, g.y + g.vy * step)
    if (g.y === floor) {
      g.vy = g.vy < -2 ? -g.vy * 0.24 : 0
      g.vx = g.vz = 0
    }
  }
}
// Lowering a flag takes ten seconds alone beside it. Somebody else in the
// ring stops it, leaving lets it creep back up, and the bell under the pole
// rings the moment an enemy steps inside.
export const lowering = (s) => (s.mode === 'raid' ? 240 : 300)
function control(s) {
  const need = lowering(s)
  for (const f of s.flags) {
    const foe = 1 - f.side
    let inside = 0,
      keepers = 0
    for (const u of s.units) {
      if (!u.hp || distance(u, f) >= f.reach) continue
      u.flagTime += step
      if (u.side === f.side) keepers++
      else inside++
    }
    f.inside = inside
    // One man left alive in a corner does not save a flag from four.
    f.contested = inside > 0 && keepers > 0 && inside < keepers * 2
    if (inside) {
      if (!f.alarm || s.tick - f.last > 450) {
        f.alarm = s.tick
        s.broke ??= s.tick
        s.events.push({ kind: 'alarm', side: f.side, x: f.x, z: f.z })
        for (const u of s.units) if (u.hp && u.side === f.side) u.alertUntil = Math.max(u.alertUntil, s.tick + 600)
      }
      f.last = s.tick
    }
    // Seconds are measured in simulation ticks. More men cannot speed it up.
    if (!f.contested) f.held[foe] = Math.max(0, f.held[foe] + (inside ? 1 : -2))
    const part = Math.min(1, f.held[foe] / need)
    s.score[foe] = 100 * part
    f.meter = f.side ? part * 2 - 1 : 1 - part * 2
    f.owner = part >= 1 ? foe : part >= 0.5 ? -1 : f.side
    if (part >= 1) s.winner = foe
  }
  if (s.winner !== -1) return
  const only = s.flags.length === 1 ? s.flags[0].side : -1
  const late = s.tick >= 30 * s.limits.time + (s.zero ?? 0)
  // One flag: whoever keeps it wins when the light comes. Two flags: if both
  // still fly nobody has won anything. Sitting tight is not a plan.
  if (!s.alive[0]) s.winner = 1
  else if (!s.alive[1]) s.winner = 0
  else if (late) s.winner = only >= 0 ? only : 2
}

// Medics treat the wounded around them. Called once a second for each living soldier.
function presence(s, u) {
  if (u.role !== 4) return
  for (const t of s.units) {
    if (!t.hp || t.side !== u.side || t.hp >= t.maxHp || t.aid === s.tick) continue
    if (distance(u, t) >= 5) continue
    const gain = Math.min(t.maxHp, t.hp + 10) - t.hp
    t.hp += gain
    t.aid = s.tick
    u.healed += gain
  }
}
export function advance(s, inputs = {}) {
  s.events.length = 0
  if (s.winner !== -1) return
  s.tick++
  s.hands = Object.keys(inputs).map(Number)
  if (s.tick % 15 === 0 && !s.drill) direct(s)
  charge(s)
  if (s.runners?.length) deliver(s)
  if (s.tick % 15 === 0) {
    const sums = new Map()
    for (const u of s.units) {
      if (!u.hp || inputs[u.id] || u.watch || u.customOrder || u.remaining === undefined) continue
      const key = u.side * 1000 + u.squad,
        v = sums.get(key) ?? [0, 0]
      v[0] += u.remaining
      v[1]++
      sums.set(key, v)
    }
    s.cohesion = new Map([...sums].map(([k, [sum, n]]) => [k, sum / n]))
  }
  for (const u of s.units) {
    if (!u.hp) continue
    const w = weapons[u.weapon]
    u.cd -= step
    u.recoil = Math.max(0, u.recoil - step * 1.65)
    u.stab = Math.max(0, u.stab - step * 2.4)
    u.suppression = Math.max(0, u.suppression - step * 0.6 * u.nerve * (s.officers && steadied(s, u) ? 1.6 : 1))
    if (u.jam > 0) u.jam = Math.max(0, u.jam - step)
    if (u.heat > 0) {
      u.heat = Math.max(0, u.heat - step * (w.cool ?? 0.3))
      if (u.overheat && u.heat < 0.35) u.overheat = false
    }
    if (u.load > 0) {
      u.load = Math.max(0, u.load - step)
      if (!u.load) {
        if (w.reload === 'single') {
          u.ammo++
          if (u.ammo < w.magazine) u.load = w.perRound / u.handling
        } else u.ammo = w.magazine
      }
    } else if (!u.ammo && !u.jam) u.load = reloadTime(w, 0) / u.handling
    if (s.tick % 30 === 0) presence(s, u)
    const oldX = u.x,
      oldZ = u.z
    u.walking = false
    // Taking control should still count toward this soldier's route.
    if (u.waypoints.length && distance(u, u.waypoints[0]) < (inputs[u.id] ? 3 : 1.6)) u.waypoints.shift()
    if (inputs[u.id]) player(s, u, inputs[u.id])
    else {
      u.sprinting = false
      u.vx = u.vz = 0
      bot(s, u)
      if (!u.walking) u.tread = 0
    }
    if (!u.sprinting && u.stamina < 1) {
      u.stamina = Math.min(1, u.stamina + step * (u.walking ? 0.113 : 0.195))
      if (u.stamina >= 0.37) u.exhausted = false
    }
    if (u.walking) {
      // One half-cycle per footfall, measured after collision resolution.
      const travelled = Math.hypot(u.x - oldX, u.z - oldZ)
      u.walking = travelled > 0.002
      if (u.walking) {
        u.cycle += (Math.PI * travelled) / strideLength(u.crouch, travelled / step)
        u.settleAt = s.tick + 30
      }
      const v = travelled / step
      u.loud = !u.walking ? 0 : tangled(u.x, u.z) ? (u.crouch ? 5 : 15) : u.crouch ? 1.8 : v > 3.75 ? 13 : v < 1.7 ? 4 : 6.5
    } else u.loud = 0
    u.still = u.walking ? 0 : u.still + 1
    for (let i = 0; i < u.id; i++) {
      const t = s.units[i]
      if (!t.hp || Math.abs(t.x - u.x) > 0.85 || Math.abs(t.z - u.z) > 0.85) continue
      const d = distance(t, u)
      if (d < 0.85) {
        const scale = ((0.85 - d) * 0.5) / (d || 1)
        const x = d ? (t.x - u.x) * scale : 0.4,
          z = (t.z - u.z) * scale
        move(t, x, z, s.obstacles)
        move(u, -x, -z, s.obstacles)
      }
    }
  }
  if (s.grenades.length) grenades(s)
  if (s.screens.length && s.tick - s.screens[0].birth >= 270) s.screens.shift()
  if (s.dust && s.tick - s.dust.birth >= 108) s.dust = null
  const toImpact = remaining(s.tick)
  if (toImpact === 50 && s.broke) {
    const x = s.rng() * 124 - 62,
      z = s.rng() * 38 - 19
    s.impact = { x, z }
  }
  if (s.impact && toImpact === 0) {
    const p = s.impact
    const breached = []
    for (const c of s.obstacles) {
      const dx = Math.max(0, Math.abs(c.x - p.x) - c.w / 2),
        dz = Math.max(0, Math.abs(c.z - p.z) - c.d / 2)
      if (Math.hypot(dx, dz) < (c.kind === 'bags' ? 5 : 3.2)) breached.push(c.id)
    }
    if (breached.length) {
      s.destroyed.push(...breached)
      s.obstacles = s.obstacles.filter((c) => !breached.includes(c.id))
    }
    s.dust = { ...p, birth: s.tick }
    s.events.push({ ...p, kind: 'shell', breached })
    for (const u of s.units) {
      const d = distance(p, u)
      if (u.hp && d < 9) {
        const sheltered = blastShielded(p, u, s.obstacles)
        u.suppression = Math.max(u.suppression, sheltered ? 0.38 : 1)
        damage(s, u, (9 - d) * (u.crouch ? 6 : 14) * (sheltered ? 0.24 : 1), undefined, blastHit(p, u, d))
      }
    }
    s.impact = null
  }
  control(s)
}
