import { command, opening, shelter } from './command.js'
import { strideLength } from './stride.js'
import { height, random, terrainHit } from './ground.js'
import { recognition } from './conditions.js'
export { random } from './ground.js'
// Fixed 30 Hz world, metres, +z south. No rendering, DOM or timer dependencies.
export const step = 1 / 30
export const sizes = Array.from({ length: 10 }, (_, i) => (i + 1) * 5)
// Derive the fuze from the shared simulation tick, including late co-op frames.
export const firstShell = 705,
  shellInterval = 233
export const fuze = (tick) => {
  const phase = tick - firstShell
  return (phase < 0 ? -phase : (shellInterval - (phase % shellInterval)) % shellInterval) * step
}
export const roles = [
  {
    name: 'Riflemen',
    task: 'Balanced advance',
    gun: 'Service rifle',
    speed: 3.3,
    range: 45,
    damage: 48,
    magazine: 8,
    delay: 0.52,
    spread: 0.024,
    hold: 2,
  },
  {
    name: 'Assault',
    task: 'Close quarters',
    gun: 'Trench SMG',
    speed: 4.3,
    range: 27,
    damage: 20,
    magazine: 30,
    delay: 0.095,
    spread: 0.059,
    hold: 0,
  },
  {
    name: 'Support',
    task: 'Suppressive fire',
    gun: 'Light MG',
    speed: 2.9,
    range: 49,
    damage: 24,
    magazine: 45,
    delay: 0.13,
    spread: 0.045,
    hold: 9,
  },
  {
    name: 'Marksmen',
    task: 'Long range',
    gun: 'Scoped rifle',
    speed: 3,
    range: 65,
    damage: 89,
    magazine: 5,
    delay: 1.25,
    spread: 0.012,
    hold: 15,
  },
  {
    name: 'Medics',
    task: 'Heal nearby troops',
    gun: 'Carbine',
    speed: 3.65,
    range: 34,
    damage: 33,
    magazine: 12,
    delay: 0.34,
    spread: 0.035,
    hold: 4,
  },
]
import {
  clamp,
  distance,
  objectives,
  plan,
  opposing,
  route,
  cover,
  wall,
  move,
  approach,
  field,
  post,
  pathTo,
  walkable,
} from './navigation.js'
export { clamp, distance, objectives, plan, opposing, route, cover, wall, move } from './navigation.js'
function soldier(id, p, role, side, slot, rng) {
  const target = route(p)
  const goal = post(p, roles[role].hold, side, slot)
  const unit = {
    id,
    role,
    side,
    x: p.x + (slot - 2) * 1.45,
    z: p.z + (slot % 2) * 1.5 * (side ? -1 : 1),
    yaw: side ? Math.PI : 0,
    pitch: 0,
    hp: 100,
    ammo: roles[role].magazine,
    load: 0,
    cd: rng(),
    crouch: false,
    walking: false,
    suppression: 0,
    aid: 0,
    kills: 0,
    cycle: 0,
    burst: 0,
    order: target.name,
    gx: goal.x + (rng() - 0.5) * 0.52,
    gz: goal.z + (rng() - 0.5) * 0.72,
    target: -1,
    readyAt: 0,
    alertUntil: 0,
    death: 0,
    tactic: p.tactic || 'Advance',
    locked: !!p.flag || !!p.via?.length,
    waypoints: approach(p, side, slot),
    path: [],
    breachCount: 0,
    smoke: 1,
    frag: 1,
    recoil: 0,
    moveYaw: side ? Math.PI : 0,
  }
  move(unit, 0, 0)
  if (unit.tactic === 'Hold') {
    unit.gx = goal.x
    unit.gz = goal.z
    unit.waypoints.pop()
  }
  for (const wp of unit.waypoints) move(wp, 0, 0)
  return unit
}
export function create(orders = plan(), seed = Math.floor(Math.random() * 2 ** 32), size = 25) {
  if (!sizes.includes(size)) throw new RangeError('Use 5 to 50 troops in steps of five')
  const rng = random(seed)
  const units = []
  const strategy = opening(rng)
  const enemy = strategy.orders
  for (const [side, army] of [orders, enemy].entries()) {
    army.forEach((p, r) => {
      for (let i = 0; i < size / 5; i++) {
        const slot = size === 25 ? i : [2, 1, 3, 0, 4][i % 5]
        const spawn = i < 5 ? p : { ...p, z: p.z + (side ? -1 : 1) * 3.2 }
        const u = soldier(units.length, spawn, r, side, slot, rng)
        if (i >= 5 && (u.tactic !== 'Hold' || p.via?.length)) {
          u.gz += (side ? -1 : 1) * 2.34
        }
        units.push(u)
      }
    })
  }
  return {
    rng,
    size,
    command: strategy,
    units,
    flags: objectives.map((o) => ({ ...o, meter: 0, owner: -1, held: [0, 0] })),
    tick: 0,
    score: [0, 0],
    alive: [size, size],
    events: [],
    winner: -1,
    impact: null,
    dust: null,
    obstacles: cover,
    destroyed: [],
    screens: [],
    grenades: [],
  }
}
export function assign(s, excluded = []) {
  const choices = s.units.filter((u) => !u.side && u.hp > 0 && !excluded.includes(u.id))
  const p = choices[Math.floor(s.rng() * choices.length)]
  if (!p) return -1
  p.target = -1
  p.pitch = 0
  if (distance(p, { x: p.gx, z: p.gz }) > 0.2) {
    const goal = p.waypoints[0] ?? { x: p.gx, z: p.gz }
    p.yaw = Math.atan2(goal.x - p.x, p.z - goal.z)
  }
  p.cd = Math.min(0.14, p.cd)
  p.path = []
  p.crouch = false
  return p.id
}
function damage(s, u, hp, killer) {
  u.hp = s.drill ? 100 : Math.max(0, u.hp - hp)
  s.events.push({
    kind: 'hit',
    x: u.x,
    y: u.crouch ? 0.76 : 1.32,
    z: u.z,
    id: u.id,
    dead: !u.hp,
    by: killer?.id,
  })
  if (!u.hp) {
    s.alive[u.side]--
    u.death = s.tick
    if (killer) killer.kills++
  }
}
// One camera rig for the rendered reticle and the host's manual shot calculation.
export const sight = {
  eyeHeight: (crouch) => (crouch ? 0.91 : 1.49),
  rise: (crouch) => (crouch ? 0.47 : 0.45),
  offset: (aim) => 0.69 - 0.12 * aim,
  distance: (aim) => 2.56 - 0.98 * aim,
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
  return d < Math.min(roles[u.role].range, recognition(u.role, s.tick, t)) && visible(u, t, s)
}
function shoot(s, u, yaw, slope, manual) {
  const r = roles[u.role],
    rng = s.rng
  const spread =
    r.spread * (manual ? (u.zoom ? 0.09 : 0.38) : 2.35) * (u.walking ? 1.5 : 1) * (u.crouch ? 0.65 : 1) +
    u.suppression * (manual ? 0.008 : 0.048) +
    (manual ? u.recoil * 0.021 : 0)
  yaw += (rng() + rng() - 1) * spread * 2
  slope += (rng() + rng() - 1) * spread
  const dx = Math.sin(yaw),
    dz = -Math.cos(yaw),
    y = eye(u)
  u.recoil = Math.min(1, u.recoil + [0.6, 0.24, 0.31, 0.9, 0.42][u.role] * (u.crouch ? 0.65 : 1))
  u.ammo--
  u.cd = r.delay
  if (!manual) {
    if (++u.burst >= (r.delay < 0.2 ? 5 : 1)) {
      u.cd += 1.06 + rng() * 1.48
      u.burst = 0
    }
  }
  let end = trace(u.x, y, u.z, dx, slope, dz, Math.min(r.range * 1.35, 76), s.obstacles),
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
    if (along && trace(u.x, y, u.z, x / along, (impact - y) / along, z / along, along, s.obstacles) < along)
      continue
    t.suppression = Math.min(1, t.suppression + (u.role === 2 ? 0.55 : 0.18))
    if (miss < (manual ? 0.46 : 0.34) && impact > height(t.x, t.z) && impact < eye(t) + 0.32) {
      end = l
      victim = t
    }
  }
  s.events.push({
    kind: 'shot',
    role: u.role,
    stopped: !victim && end < Math.min(r.range * 1.35, 76),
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
    const head = y + slope * end > eye(victim) + 0.02
    damage(s, victim, r.damage * (head ? 1.65 : 1) * (manual ? 1.28 : 0.76), u)
  }
}
function seek(s, u) {
  let near = roles[u.role].range
  let chosen = null
  const dx = Math.sin(u.yaw),
    dz = -Math.cos(u.yaw)
  for (const t of s.units) {
    if (t.side === u.side || t.hp <= 0) continue
    const d = distance(t, u)
    if (d >= near || !d) continue
    // A close footstep or a nearby weapon can draw a turn. Neither reveals
    // a soldier behind solid cover. Quiet flanks outside the arc go unseen.
    const facing = (t.x - u.x) * dx + (t.z - u.z) * dz
    if (facing < 0.32 * d && !(t.recoil > 0.06 && d < 20) && !(t.walking && !t.crouch && d < 4)) continue
    if (!identified(u, t, s, d)) continue
    chosen = t
    near = d
  }
  if (chosen) {
    u.target = chosen.id
    u.readyAt = s.tick + 9 + ((u.id * 7) % 11) + Math.round(near * 0.92) + (chosen.crouch ? 6 : 0)
  }
  return chosen
}
function bot(s, u) {
  const r = roles[u.role]
  // Scan intermittently, but never track a cached target through cover.
  let target = s.units[u.target]
  if (target && (!target.hp || !identified(u, target, s))) {
    u.target = -1
    target = null
    u.burst = 0
  }
  if (!target && (s.tick + u.id) % 8 === 0) target = seek(s, u)
  if (target || u.suppression > 0.1) u.alertUntil = s.tick + 120
  let x = u.gx,
    z = u.gz
  const holding = u.tactic === 'Hold'
  // Leave guards on captured ground. Only mobile elements of unpinned
  // squads can rotate and never until their own site is secured.
  if (
    !holding &&
    !u.locked &&
    !u.waypoints.length &&
    s.tick > 1350 &&
    (s.tick + u.id) % 90 === 0 &&
    u.role !== 2 &&
    u.role !== 3 &&
    u.id % (s.size / 5) >= Math.ceil((s.size / 5) * 0.4) &&
    s.flags.find((f) => f.name === u.order)?.owner === u.side
  ) {
    const choices = s.flags.filter((f) => f.owner !== u.side)
    if (choices.length) {
      const f = choices.reduce((a, b) => (distance(a, u) < distance(b, u) ? a : b))
      u.gx = f.x + s.rng() * 9 - 4.5
      u.gz = f.z + s.rng() * 7 - 3.5
      u.order = f.name
    }
  }
  const staging = u.waypoints[0]
  if (staging) {
    x = staging.x
    z = staging.z
  }
  if (!holding && !staging && u.role === 4) {
    let best = 16
    for (const t of s.units) {
      if (t === u || t.side !== u.side || !t.hp || t.hp >= 80) continue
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
    (u.suppression > 0.1 || u.hp < 100) &&
    distance(u, target) > 8 &&
    distance(u, target) < 21 &&
    !holding
  ) {
    // Screen a contested crossing once. The cloud also blocks red sight.
    const yaw = Math.atan2(target.x - u.x, u.z - target.z)
    throwSmoke(s, u, Math.sin(yaw), Math.cos(yaw), Math.min(10, distance(u, target) * 0.65))
    s.command.screen = true
  }
  if (
    !s.drill &&
    target &&
    !holding &&
    !staging &&
    (u.load > 0 || u.suppression > 0.46) &&
    (s.tick + u.id) % 12 === 0 &&
    s.tick >= (u.coverUntil ?? 0)
  ) {
    u.shelter = shelter(u, target, s.obstacles)
    u.coverUntil = s.tick + 48
  }
  const diving = u.shelter && s.tick < u.coverUntil && !holding
  if (diving) {
    x = u.shelter.x
    z = u.shelter.z
  }
  const goal = { x, z }
  move(goal, 0, 0, s.obstacles)
  const d = distance(goal, u)
  // Alternate overwatch in short bounds. Men already beside a parapet
  // can stay put to cover the crossing while their squadmates move up.
  const overwatch =
    target &&
    !staging &&
    !holding &&
    d > 2 &&
    (Math.floor((s.tick + u.role * 25) / 88) + (u.id % 5)) % 2 === 0
  const stop =
    !diving &&
    target &&
    (overwatch ||
      (!staging && !holding && (u.role === 3 || (u.role === 2 && d < 8))) ||
      distance(target, u) < 5)
  const brace = s.impact && fuze(s.tick) < 0.58 && distance(s.impact, u) < 9
  u.crouch =
    !!brace ||
    !!(diving && d < 1.6) ||
    (!!target && (u.suppression > 0.54 || ((stop || holding) && u.cd > 0.4)))
  if (d > 0.8 && !stop) {
    // Reuse a route until its destination changes, the unit is displaced or cover falls.
    const path = u.path
    while (path.length > 1 && (distance(u, path[0]) < 0.17 || walkable(u, path[1], s.obstacles))) path.shift()
    if (
      !path.length ||
      u.breachCount !== s.destroyed.length ||
      distance(goal, path[path.length - 1]) > 1.3 ||
      ((s.tick + u.id) % 18 === 0 && !walkable(u, path[0], s.obstacles))
    ) {
      u.path = pathTo(u, goal, s.obstacles)
      u.breachCount = s.destroyed.length
    }
    const wp = u.path.length === 1 ? goal : u.path[0]
    const len = Math.max(0.08, distance(wp, u))
    const dx = (wp.x - u.x) / len,
      dz = (wp.z - u.z) / len
    const patrol = !holding && u.alertUntil < s.tick && Math.abs(u.z) > 8 && s.tick < 750
    const pace = u.crouch
      ? 0.39
      : diving
        ? 0.98
        : patrol
          ? (Math.abs(u.z) > 28 ? 0.61 : 0.36) + (u.id % 5) * 0.012
          : target
            ? 0.62
            : 0.83
    const speed = r.speed * step * pace * (1 - 0.4 * u.suppression)
    move(u, dx * speed, dz * speed, s.obstacles)
    u.walking = true
    u.moveYaw = Math.atan2(dx, -dz)
    if (!target) u.yaw = u.moveYaw
  }
  if (!target && !u.walking && u.side && !s.drill && s.tick > 60 && s.tick > u.alertUntil) {
    // Scan the approach after reaching a post, including after a turn
    // around a sandbag that would otherwise leave the guard facing away.
    const yaw = Math.PI + 0.78 * Math.sin(s.tick * 0.022 + u.id)
    u.yaw += clamp(Math.atan2(Math.sin(yaw - u.yaw), Math.cos(yaw - u.yaw)), -0.074, 0.074)
  }
  if (target) {
    // Movement and bracing can put a wall between the eyes and the target
    // on the actual trigger tick. Recheck from the final stance and position.
    if (!identified(u, target, s)) {
      u.target = -1
      u.burst = 0
      return
    }
    const turn = Math.atan2(target.x - u.x, u.z - target.z) - u.yaw
    const angle = Math.atan2(Math.sin(turn), Math.cos(turn))
    u.yaw += clamp(angle, -0.126, 0.126)
    if (Math.abs(angle) < 0.127 && u.cd <= 0 && !u.load && u.ammo && s.tick >= u.readyAt) {
      shoot(s, u, u.yaw, (eye(target) - 0.22 - eye(u)) / Math.max(0.5, distance(u, target)), false)
    }
  }
}
function throwSmoke(s, u, a, b, range) {
  u.smoke = 0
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
function player(s, u, input) {
  const r = roles[u.role]
  u.yaw = input.yaw
  u.pitch = input.pitch
  u.zoom = input.zoom
  u.crouch = !!input.crouch
  const a = Math.sin(u.yaw),
    b = Math.cos(u.yaw)
  const v =
    (step * r.speed * (u.crouch ? 0.44 : u.zoom ? 0.58 : 0.94)) / Math.max(1, Math.hypot(input.x, input.z))
  const forward = (input.x * b + input.z * a) * v,
    across = (input.x * a - input.z * b) * v
  move(u, forward, across, s.obstacles)
  if (forward || across) u.moveYaw = Math.atan2(forward, -across)
  if (input.frag && u.frag) {
    u.frag = 0
    const pitch = clamp(input.pitch + 0.49, -0.28, 1.08)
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
  if (input.smoke && u.smoke) throwSmoke(s, u, a, b, clamp(13 + input.pitch * 11, 5, 19))
  u.walking = !!(input.x || input.z)
  if (input.reload && !u.load && u.ammo < r.magazine) u.load = 1.85
  if (input.fire && !u.load && u.cd <= 0 && u.ammo) {
    // Align muzzle with the over-shoulder camera. Soft aim assist inside a narrow cone.
    const aim = u.zoom ? 1 : 0,
      offset = sight.offset(aim),
      rise = sight.rise(u.crouch),
      back = sight.distance(aim)
    const zero = u.zoom ? 30 : 20
    let yaw = u.yaw + Math.atan2(offset, zero),
      slope = Math.tan(u.pitch) + rise / zero,
      best = u.zoom ? 0.04 : 0.066
    for (const t of s.units) {
      if (!t.hp || t.side === u.side) continue
      const x = t.x - u.x,
        z = t.z - u.z,
        l = a * x - b * z
      if (l <= 0 || l > r.range * 1.35) continue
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
      s.events.push({ kind: 'shell', x: g.x, z: g.z, frag: true, breached: [] })
      for (const u of s.units) {
        if (!u.hp || (u.side === owner.side && u !== owner)) continue
        const d = distance(g, u)
        if (d > 6 || blastShielded(g, u, s.obstacles)) continue
        u.suppression = 1
        damage(s, u, (6 - d) * (u.crouch ? 18 : 27), u === owner ? undefined : owner)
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
function control(s) {
  for (const f of s.flags) {
    let diff = 0
    for (const u of s.units) if (u.hp && distance(u, f) < 7) diff += u.side ? -1 : 1
    f.meter = clamp(f.meter + clamp(diff, -3, 3) * step * 0.27, -1, 1)
    if (f.meter === 1) f.owner = 0
    if (f.meter === -1) f.owner = 1
    if ((f.owner === 0 && f.meter <= 0) || (f.owner === 1 && f.meter >= 0)) f.owner = -1
    if (f.owner >= 0) {
      s.score[f.owner] += step
      f.held[f.owner]++
    }
  }
  if (!s.alive[0] || !s.alive[1] || Math.max(...s.score) >= 100 || s.tick >= 30 * 180) {
    const diff = s.score[0] - s.score[1] || s.alive[0] - s.alive[1]
    s.winner = !s.alive[0] ? 1 : !s.alive[1] ? 0 : diff > 0 ? 0 : diff < 0 ? 1 : 2
  }
}
export function advance(s, inputs = {}) {
  s.events.length = 0
  if (s.winner !== -1) return
  s.tick++
  if (!s.drill && s.tick >= 480 && s.tick % 60 === 0) command(s)
  for (const u of s.units) {
    if (!u.hp) continue
    u.cd -= step
    u.recoil = Math.max(0, u.recoil - step * 1.65)
    u.suppression = Math.max(0, u.suppression - step * 0.6)
    if (u.load > 0) {
      u.load = Math.max(0, u.load - step)
      if (!u.load) u.ammo = roles[u.role].magazine
    } else if (!u.ammo) u.load = 2
    if (u.role === 4 && s.tick % 30 === 0) {
      for (const t of s.units) {
        if (t.hp && t.side === u.side && t.hp < 100 && t.aid !== s.tick && distance(u, t) < 5) {
          t.hp = Math.min(100, t.hp + 10)
          t.aid = s.tick
        }
      }
    }
    const oldX = u.x,
      oldZ = u.z
    u.walking = false
    // Taking control should still count toward this soldier's route.
    if (u.waypoints.length && distance(u, u.waypoints[0]) < (inputs[u.id] ? 3 : 1.6)) u.waypoints.shift()
    if (inputs[u.id]) player(s, u, inputs[u.id])
    else bot(s, u)
    if (u.walking) {
      // One half-cycle per footfall, measured after collision resolution.
      const travelled = Math.hypot(u.x - oldX, u.z - oldZ)
      u.walking = travelled > 0.002
      if (u.walking) u.cycle += (Math.PI * travelled) / strideLength(u.crouch)
    }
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
  if (s.tick >= firstShell - 50 && (s.tick - firstShell + 50) % shellInterval === 0) {
    const x = s.rng() * 124 - 62,
      z = s.rng() * 38 - 19
    s.impact = { x, z }
  }
  if (s.impact && fuze(s.tick) === 0) {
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
        damage(s, u, (9 - d) * (u.crouch ? 6 : 14) * (sheltered ? 0.24 : 1))
      }
    }
    s.impact = null
  }
  control(s)
}
