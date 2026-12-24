import { bounds, each, furniture, holes, props, rooms, roomAt, shaft, start, walls, ways } from './plan.js'

// Walking, looking and finding the way down there. Doors are the only part
// that changes, so everything else is worked out once for every building.
export const cell = 0.25
export const body = 0.27
export let cols, rows
// 0 free, 1 furniture, 2 wall. Way cells carry the number of their door.
export let kindOf, doorOf
// The leaf of a shut door, as a box.
export let leaves
const at = (x, z) => Math.floor((x - bounds.x0) / cell) + cols * Math.floor((z - bounds.z0) / cell)
export const cellOf = at
export const centre = (i) => ({ x: bounds.x0 + ((i % cols) + 0.5) * cell, z: bounds.z0 + (Math.floor(i / cols) + 0.5) * cell })

// Boxes by square metre, so a step or a bullet only looks at its neighbours.
const patch = 2
let across, patches
export const near = (x, z) => patches[Math.floor((x - bounds.x0) / patch) + across * Math.floor((z - bounds.z0) / patch)] ?? []

each(() => {
  cols = Math.ceil((bounds.x1 - bounds.x0) / cell)
  rows = Math.ceil((bounds.z1 - bounds.z0) / cell)
  across = Math.ceil((bounds.x1 - bounds.x0) / patch)
  patches = Array.from({ length: across * Math.ceil((bounds.z1 - bounds.z0) / patch) }, () => [])
  for (const b of [...walls, ...furniture])
    for (let i = Math.floor((b.x0 - bounds.x0 - 0.4) / patch); i <= Math.floor((b.x1 - bounds.x0 + 0.4) / patch); i++)
      for (let j = Math.floor((b.z0 - bounds.z0 - 0.4) / patch); j <= Math.floor((b.z1 - bounds.z0 + 0.4) / patch); j++) if (i >= 0 && i < across) patches[i + across * j]?.push(b)
  leaves = ways.map((d, k) =>
    d.axis === 'x' ? { x0: d.x - 0.07, x1: d.x + 0.07, z0: d.z0, z1: d.z1, h: d.h, base: 0, door: k } : { x0: d.x0, x1: d.x1, z0: d.z - 0.07, z1: d.z + 0.07, h: d.h, base: 0, door: k },
  )

  kindOf = new Uint8Array(cols * rows).fill(2)
  doorOf = new Int8Array(cols * rows).fill(-1)
  const inside = (r, by, f) => {
    const x1 = Math.min(cols - 1, Math.floor((r.x1 + by - bounds.x0) / cell)),
      z1 = Math.min(rows - 1, Math.floor((r.z1 + by - bounds.z0) / cell))
    for (let i = Math.max(0, Math.floor((r.x0 - by - bounds.x0) / cell)); i <= x1; i++)
      for (let j = Math.max(0, Math.floor((r.z0 - by - bounds.z0) / cell)); j <= z1; j++) {
        const k = i + cols * j,
          { x, z } = centre(k)
        if (x >= r.x0 - by && x <= r.x1 + by && z >= r.z0 - by && z <= r.z1 + by) f(k, x, z)
      }
  }
  for (const r of [...rooms, ...ways, shaft]) inside(r, 0, (k) => (kindOf[k] = 0))
  ways.forEach((d, n) => inside(d, 0.13, (k) => kindOf[k] < 2 && (doorOf[k] = n)))
  for (const b of [...walls.filter((v) => v.base === 0), ...furniture])
    inside(b, body, (k, x, z) => {
      const dx = Math.max(b.x0 - x, 0, x - b.x1),
        dz = Math.max(b.z0 - z, 0, z - b.z1)
      if (dx * dx + dz * dz < body * body) kindOf[k] = Math.max(kindOf[k], b.prop === undefined ? 2 : 1)
    })

  // Gaps between things that lead nowhere are not free either: a man who
  // squeezed into one would be out of everybody's reach.
  const queue = [at(start.x, start.z)],
    joined = new Uint8Array(kindOf.length)
  joined[queue[0]] = 1
  for (let n = 0; n < queue.length; n++)
    for (const d of [1, -1, cols, -cols]) {
      const j = queue[n] + d
      if (joined[j] || kindOf[j] !== 0) continue
      joined[j] = 1
      queue.push(j)
    }
  for (let i = 0; i < kindOf.length; i++) if (!kindOf[i] && !joined[i]) kindOf[i] = 1
})
export const walkable = (x, z) => kindOf[at(x, z)] === 0

// Is somebody who stands here within an arm's length of free ground?
export function open(x, z) {
  for (let i = -2; i <= 2; i++)
    for (let j = -2; j <= 2; j++) {
      const k = at(x + i * cell, z + j * cell)
      if (kindOf[k]) continue
      const c = centre(k)
      if ((c.x - x) ** 2 + (c.z - z) ** 2 < 0.22) return true
    }
  return false
}
export const shut = (door) => door && !door.open && !door.broken

// Push a body out of everything it touches.
export function move(p, dx, dz, r = body, doors = null) {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (r * 0.8)))
  for (let s = 0; s < steps; s++) {
    p.x += dx / steps
    p.z += dz / steps
    for (let round = 0; round < 3; round++) {
      let moved = false
      const push = (b) => {
        if (b.base) return
        const cx = Math.max(b.x0, Math.min(p.x, b.x1)),
          cz = Math.max(b.z0, Math.min(p.z, b.z1))
        const ox = p.x - cx,
          oz = p.z - cz
        const l = Math.hypot(ox, oz)
        if (l >= r) return
        if (l > 1e-6) {
          p.x = cx + (ox / l) * r
          p.z = cz + (oz / l) * r
        } else {
          const out = [p.x - b.x0, b.x1 - p.x, p.z - b.z0, b.z1 - p.z],
            k = out.indexOf(Math.min(...out))
          if (k === 0) p.x = b.x0 - r
          if (k === 1) p.x = b.x1 + r
          if (k === 2) p.z = b.z0 - r
          if (k === 3) p.z = b.z1 + r
        }
        moved = true
      }
      for (const b of near(p.x, p.z)) push(b)
      if (doors) for (let k = 0; k < leaves.length; k++) if (shut(doors[k]) && Math.abs(ways[k].x - p.x) < 2 && Math.abs(ways[k].z - p.z) < 2) push(leaves[k])
      if (!moved) break
    }
  }
  return p
}

// Distance along a ray to the first box, in three dimensions. Furniture lets
// a shot over it, walls do not.
function hitBox(b, ox, oy, oz, dx, dy, dz, best) {
  let t0 = 0,
    t1 = best
  for (const [o, d, lo, hi] of [
    [ox, dx, b.x0, b.x1],
    [oz, dz, b.z0, b.z1],
    [oy, dy, b.base, b.base + b.h],
  ]) {
    if (Math.abs(d) < 1e-9) {
      if (o < lo || o > hi) return best
      continue
    }
    const a = (lo - o) / d,
      c = (hi - o) / d
    t0 = Math.max(t0, Math.min(a, c))
    t1 = Math.min(t1, Math.max(a, c))
    if (t0 > t1) return best
  }
  return t0
}
export const hit = { box: null }
export function ray(ox, oy, oz, dx, dy, dz, far, doors = null, soft = true) {
  let best = far
  hit.box = null
  const seen = new Set()
  const flat = Math.hypot(dx, dz)
  const n = Math.ceil((far * flat) / (patch * 0.5)) + 1
  for (let i = 0; i <= n; i++) {
    const t = (far * i) / n
    if (t > best + patch) break
    for (const b of near(ox + dx * t, oz + dz * t)) {
      if (seen.has(b) || (!soft && b.prop !== undefined && b.h < 1.5)) continue
      seen.add(b)
      const d = hitBox(b, ox, oy, oz, dx, dy, dz, best)
      if (d < best) {
        best = d
        hit.box = b
      }
    }
  }
  if (doors)
    for (let k = 0; k < leaves.length; k++) {
      // You can see through a gate, and through a heap of chairs, a little.
      if (!shut(doors[k]) || (ways[k].kind === 'gate' && !soft)) continue
      const d = hitBox(leaves[k], ox, oy, oz, dx, dy, dz, best)
      if (d < best) {
        best = d
        hit.box = leaves[k]
      }
    }
  return best
}
export function sees(ax, az, bx, bz, doors, ay = 1.6, by = 1.4) {
  const dx = bx - ax,
    dz = bz - az,
    dy = by - ay,
    l = Math.hypot(dx, dy, dz)
  if (l < 0.01) return true
  return ray(ax, ay, az, dx / l, dy / l, dz / l, l, doors, false) >= l - 0.02
}

// --- the way to him ----------------------------------------------------------
// Everybody down here goes to the same place, so one field of distances from
// the player serves them all. Shut doors can be crossed, at the price of the
// time it takes to beat them down.
let step
each(() => (step = [1, -1, cols, -cols, 1 + cols, 1 - cols, -1 + cols, -1 - cols]))
const cost = [10, 10, 10, 10, 14, 14, 14, 14]
const limit = 65000
export function flow(out, x, z, doors, price = 260) {
  out.fill(limit)
  let from = at(x, z)
  if (kindOf[from]) {
    // Standing against a wall. Start from the nearest free cell.
    const here = from
    let best = 1e9
    for (let i = -4; i <= 4; i++)
      for (let j = -4; j <= 4; j++) {
        const k = here + i + j * cols
        if (k < 0 || k >= kindOf.length || kindOf[k]) continue
        const c = centre(k),
          d = (c.x - x) ** 2 + (c.z - z) ** 2
        if (d < best) {
          best = d
          from = k
        }
      }
  }
  // Dial's queue: costs are small whole numbers.
  const span = 14 + price + 1
  const queue = (flow.queue ??= [])
  while (queue.length < span) queue.push([])
  for (const q of queue) q.length = 0
  out[from] = 0
  queue[0].push(from)
  let left = 1,
    d = 0
  while (left > 0) {
    const q = queue[d % span]
    for (let n = 0; n < q.length; n++) {
      const i = q[n]
      left--
      if (out[i] !== d) continue
      for (let k = 0; k < 8; k++) {
        const j = i + step[k]
        if (j < 0 || j >= kindOf.length || kindOf[j]) continue
        if (k > 3 && (kindOf[i + (step[k] > 0 ? cols : -cols)] || kindOf[j - (step[k] > 0 ? cols : -cols)])) continue
        const door = doorOf[j]
        let toll = 0
        if (door >= 0 && doorOf[i] !== door && shut(doors[door])) {
          if (doors[door].barred || doors[door].locked) continue
          toll = price
        }
        const v = d + cost[k] + toll
        if (v < out[j]) {
          out[j] = v
          queue[v % span].push(j)
          left++
        }
      }
    }
    q.length = 0
    d++
    if (d > limit - span) break
  }
  return out
}
// The next place to walk to: a few cells down the slope.
export function ahead(field, x, z, reach = 3) {
  let i = at(x, z)
  if (field[i] === undefined) return null
  if (field[i] >= limit) {
    // Closer to a wall than the grid allows. The nearest free cell, not the
    // best one: that may be on the other side of the wall.
    let best = 1e9,
      to = null
    for (let a = -3; a <= 3; a++)
      for (let b = -3; b <= 3; b++) {
        const k = i + a + b * cols
        if (!(field[k] < limit)) continue
        const c = centre(k),
          d = Math.hypot(c.x - x, c.z - z)
        if (d < best) {
          best = d
          to = c
        }
      }
    return to
  }
  for (let n = 0; n < reach; n++) {
    let best = field[i],
      next = i
    for (let k = 0; k < 8; k++) {
      const j = i + step[k]
      if (field[j] < best) {
        best = field[j]
        next = j
      }
    }
    if (next === i) break
    i = next
  }
  return centre(i)
}
export const reached = (field, x, z) => (field[at(x, z)] ?? limit) < limit
export { limit, roomAt, holes, props }
