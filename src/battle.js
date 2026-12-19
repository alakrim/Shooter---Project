import { height, random } from './ground.js'
export { random } from './ground.js'
// Fixed 30 Hz world, metres, +z south. No rendering, DOM or timer dependencies.
export const step = 1 / 30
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
export const clamp = (n, a, b) => Math.max(a, Math.min(n, b))
export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
export const objectives = [-33, 0, 33].map((x, i) => ({ x, z: 0, name: 'ABC'[i] }))
export const plan = () =>
  [
    [-39, 18],
    [-13, 17],
    [2, 26],
    [38, 20],
    [21, 26],
  ].map(([x, z]) => ({ x, z }))
export const opposing = () =>
  [
    [37, 19],
    [7, 19],
    [-26, 18],
    [-43, 27],
    [-7, 26],
  ].map(([x, z]) => ({ x, z: -z }))
export const route = (p) => objectives.reduce((a, b) => (distance(a, p) <= distance(b, p) ? a : b))
export const cover = []
for (const side of [-1, 1]) {
  for (const x of [-47, -35, -22, -9, 5, 18, 31, 45]) {
    cover.push({ x: x * side, z: side * ((Math.abs(x) % 4) + 13), w: 7, h: 1.04, d: 1, kind: 'bags' })
  }
  for (const [x, z, w, d, h] of [
    [-12, 7, 5, 1.1, 1.94],
    [12, 4, 4, 1.2, 1.28],
    [16, 1, 1, 5, 2.1],
    [-6, 10, 3, 1, 1.05],
    [-38, 5, 4, 1, 1.03],
    [29, 7, 5, 1, 1.12],
    [-48, 1, 3, 2, 1.55],
    [-23, 9, 3, 1.5, 1.25],
    [23, 21, 3, 2, 1.1],
  ]) {
    cover.push({ x: x * side, z: z * side, w, d, h, kind: 'stone' })
  }
}
for (const c of cover) c.top = height(c.x, c.z) + c.h
// First hit against a box, direction parameterized by horizontal distance.
export function wall(x, y, z, dx, dy, dz, max) {
  const ix = 1 / (dx || 1e-8),
    iz = 1 / (dz || 1e-8)
  for (const c of cover) {
    const t = (c.x - x) * ix,
      u = (c.z - z) * iz,
      w = Math.abs(c.w * 0.5 * ix),
      d = Math.abs(c.d * 0.5 * iz)
    const a = Math.max(0, t - w, u - d),
      b = Math.min(max, t + w, u + d)
    if (a <= b && y + dy * a <= c.top) max = a
  }
  return max
}
export function move(p, dx, dz) {
  p.x = clamp(p.x + dx, -54, 54)
  p.z = clamp(p.z + dz, -37, 37)
  for (const c of cover) {
    const x = p.x - c.x,
      z = p.z - c.z,
      ox = c.w * 0.5 + 0.32 - Math.abs(x),
      oz = c.d * 0.5 + 0.32 - Math.abs(z)
    if (ox > 0 && oz > 0) {
      if (ox < oz) p.x += Math.sign(x || 1) * ox
      else p.z += Math.sign(z || 1) * oz
    }
  }
}
function soldier(id, p, role, side, slot, rng) {
  const target = route(p)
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
    gx: target.x + (slot - 2) * 2 + rng() * 2 - 1,
    gz: (roles[role].hold + rng() * 4 - 2) * (side ? -1 : 1),
    target: -1,
    death: 0,
    flank: slot % 2 ? 1 : -1,
  }
  move(unit, 0, 0)
  return unit
}
export function create(orders = plan(), seed = Math.floor(Math.random() * 2 ** 32)) {
  const rng = random(seed)
  const units = []
  const enemy = opposing()
  // Vary enemy fire teams between the visible approach lanes.
  if (rng() < 0.5) [enemy[0], enemy[1]] = [enemy[1], enemy[0]]
  for (const [side, army] of [orders, enemy].entries()) {
    army.forEach((p, r) => {
      for (let i = 0; i < 5; i++) units.push(soldier(units.length, p, r, side, i, rng))
    })
  }
  return {
    rng,
    units,
    flags: objectives.map((o) => ({ ...o, meter: 0, owner: -1 })),
    tick: 0,
    score: [0, 0],
    alive: [25, 25],
    events: [],
    winner: -1,
    impact: null,
  }
}
export function assign(s, excluded = []) {
  const choices = s.units.filter((u) => !u.side && u.hp > 0 && !excluded.includes(u.id))
  const p = choices[Math.floor(s.rng() * choices.length)]
  if (!p) return -1
  p.pitch = 0
  p.yaw = Math.atan2(p.gx - p.x, p.z - p.gz)
  p.crouch = false
  return p.id
}
function damage(s, u, hp, killer) {
  u.hp = Math.max(0, u.hp - hp)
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
const eye = (u) => height(u.x, u.z) + (u.crouch ? 0.91 : 1.49)
function trace(x, y, z, dx, dy, dz, max) {
  const d = wall(x, y, z, dx, dy, dz, max)
  for (let i = 1; i < d; i += 1.2) if (y + dy * i < height(x + dx * i, z + dz * i)) return i
  return d
}
export function visible(u, t) {
  const d = distance(t, u)
  return (
    d < 0.01 ||
    trace(u.x, eye(u), u.z, (t.x - u.x) / d, (eye(t) - 0.18 - eye(u)) / d, (t.z - u.z) / d, d) >= d
  )
}
function shoot(s, u, yaw, slope, manual) {
  const r = roles[u.role],
    rng = s.rng
  const spread =
    r.spread * (manual ? (u.zoom ? 0.09 : 0.38) : 1.55) * (u.walking ? 1.35 : 1) * (u.crouch ? 0.65 : 1) +
    u.suppression * (manual ? 0.008 : 0.048)
  yaw += (rng() + rng() - 1) * spread * 2
  slope += (rng() + rng() - 1) * spread
  const dx = Math.sin(yaw),
    dz = -Math.cos(yaw),
    y = eye(u)
  u.ammo--
  u.cd = r.delay
  if (!manual) {
    if (++u.burst >= (r.delay < 0.2 ? 5 : 1)) {
      u.cd += 0.42 + rng() * 0.7
      u.burst = 0
    }
  }
  let end = trace(u.x, y, u.z, dx, slope, dz, Math.min(r.range * 1.35, 76)),
    victim
  for (const t of s.units) {
    if (t.hp <= 0 || t.side === u.side) continue
    const x = t.x - u.x,
      z = t.z - u.z,
      l = dx * x + dz * z
    if (l < 0 || l > end) continue
    const miss = Math.abs(x * dz - z * dx),
      impact = y + l * slope
    if (miss < 2 && impact < eye(t) + 1)
      t.suppression = Math.min(1, t.suppression + (u.role === 2 ? 0.55 : 0.18))
    if (miss < (manual ? 0.46 : 0.34) && impact > height(t.x, t.z) && impact < eye(t) + 0.32) {
      end = l
      victim = t
    }
  }
  s.events.push({
    kind: 'shot',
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
  u.target = -1
  for (const t of s.units) {
    if (t.side === u.side || t.hp <= 0) continue
    const d = distance(t, u)
    if (d >= near || !d) continue
    if (!visible(u, t)) continue
    u.target = t.id
    near = d
  }
}
function bot(s, u) {
  const r = roles[u.role]
  if ((s.tick + u.id) % 8 === 0) seek(s, u)
  const enemy = s.units[u.target]
  const target = enemy?.hp > 0 ? enemy : null
  let x = u.gx,
    z = u.gz
  // Once a lane is secured, leave guards and send other troops to reinforce.
  if (s.tick > 600 && (s.tick + u.id) % 90 === 0) {
    const choices = s.flags.filter((f) => f.owner !== u.side)
    if (choices.length && (u.id % 5 !== 0 || s.alive[u.side] < 8)) {
      const f = choices.reduce((a, b) => (distance(a, u) < distance(b, u) ? a : b))
      u.gx = f.x + s.rng() * 9 - 4.5
      u.gz = s.rng() * 7 - 3.5
    }
  }
  if (u.role === 4) {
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
  const d = Math.hypot(x - u.x, z - u.z)
  const stop = target && (u.role === 3 || (u.role === 2 && d < 8) || distance(target, u) < 6)
  u.crouch = !!target && (u.suppression > 0.54 || (stop && u.cd > 0.4))
  if (d > 0.8 && !stop) {
    let dx = (x - u.x) / d,
      dz = (z - u.z) / d
    // Slide around the nearest parapet instead of pushing into it.
    for (const c of cover) {
      const a = u.x - c.x,
        b = u.z - c.z
      if (Math.abs(a) > c.w / 2 + 0.63 || Math.abs(b) > c.d / 2 + 0.63) continue
      if (Math.abs(b) >= c.d / 2 + 0.3 && dz * b < 0) {
        dx = Math.sign(a || u.flank)
        dz = 0
      } else if (Math.abs(a) >= c.w / 2 + 0.3 && dx * a < 0) {
        dz = Math.sign(b || u.flank)
        dx = 0
      }
    }
    const speed = r.speed * step * (u.crouch ? 0.45 : 0.88) * (1 - 0.4 * u.suppression)
    move(u, dx * speed, dz * speed)
    u.walking = true
    u.yaw = Math.atan2(dx, -dz)
  }
  if (target) {
    u.yaw = Math.atan2(target.x - u.x, u.z - target.z)
    if (u.cd <= 0 && !u.load && u.ammo && s.tick > 65) {
      shoot(s, u, u.yaw, (eye(target) - 0.22 - eye(u)) / Math.max(0.5, distance(u, target)), false)
    }
  }
}
function player(s, u, input) {
  const r = roles[u.role]
  u.yaw = input.yaw
  u.pitch = input.pitch
  u.zoom = input.zoom
  u.crouch = input.crouch
  const a = Math.sin(u.yaw),
    b = Math.cos(u.yaw)
  const v =
    (step * r.speed * (u.crouch ? 0.57 : u.zoom ? 0.72 : 1.24)) / Math.max(1, Math.hypot(input.x, input.z))
  move(u, (input.x * b + input.z * a) * v, (input.x * a - input.z * b) * v)
  u.walking = !!(input.x || input.z)
  if (input.reload && !u.load && u.ammo < r.magazine) u.load = 1.85
  if (input.fire && !u.load && u.cd <= 0 && u.ammo) {
    // Align muzzle with the over-shoulder camera. Soft aim assist inside a narrow cone.
    let yaw = u.yaw + (u.zoom ? 0.028 : 0.052),
      slope = Math.tan(u.pitch) + (u.zoom ? 0.011 : 0.015),
      best = u.zoom ? 0.04 : 0.066
    for (const t of s.units) {
      if (!t.hp || t.side === u.side) continue
      const x = t.x - u.x,
        z = t.z - u.z,
        l = a * x - b * z
      if (l <= 0 || l > r.range * 1.35) continue
      const h = eye(t) - 0.17 - eye(u),
        off = x * b + z * a
      const delta = Math.hypot(off - (u.zoom ? 0.57 : 1.04), h - 0.67 - l * Math.tan(u.pitch)) / (l + 2.6)
      if (delta < best && visible(u, t)) {
        yaw = Math.atan2(x, -z)
        slope = h / Math.hypot(x, z)
        best = delta
      }
    }
    shoot(s, u, yaw, slope, true)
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
    if (f.owner >= 0) s.score[f.owner] += step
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
  for (const u of s.units) {
    if (!u.hp) continue
    u.cd -= step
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
    u.walking = false
    if (inputs[u.id]) player(s, u, inputs[u.id])
    else bot(s, u)
    if (u.walking) u.cycle += step * 10
    for (let i = 0; i < u.id; i++) {
      const t = s.units[i]
      if (!t.hp || Math.abs(t.x - u.x) > 0.85 || Math.abs(t.z - u.z) > 0.85) continue
      const d = distance(t, u)
      if (d < 0.85) {
        const scale = ((0.85 - d) * 0.5) / (d || 1)
        const x = d ? (t.x - u.x) * scale : 0.4,
          z = (t.z - u.z) * scale
        move(t, x, z)
        move(u, -x, -z)
      }
    }
  }
  if (s.tick % 130 === 15) {
    const x = s.rng() * 86 - 43,
      z = s.rng() * 26 - 13
    s.impact = { x, z }
  }
  if (s.tick % 130 === 65) {
    const p = s.impact
    s.events.push({ ...p, kind: 'shell' })
    for (const u of s.units) {
      const d = distance(p, u)
      if (u.hp && d < 9) {
        u.suppression = 1
        damage(s, u, (9 - d) * (u.crouch ? 6 : 14))
      }
    }
    s.impact = null
  }
  control(s)
}
