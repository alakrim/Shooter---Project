import { height } from './ground.js'
import { homePost, raidPost, works } from './bases.js'
export { homePost, raidPost } from './bases.js'
export const clamp = (n, a, b) => Math.max(a, Math.min(n, b))
export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
// The planning canvas includes an unplayable margin for labels and controls.
export const field = { width: 168, depth: 154, x: 72, z: 66, deployX: 67, front: 27, rear: 52, last: 54 }
export const objectives = [
  { name: 'A', site: 'Quarry', x: -48, z: 7 },
  { name: 'B', site: 'Relay', x: 0, z: 0 },
  { name: 'C', site: 'Mill', x: 48, z: -7 },
]
export const plan = () =>
  [
    [-49, 41],
    [-11, 39],
    [6, 48],
    [52, 44],
    [36, 37],
  ].map(([x, z]) => ({ x, z }))
export const opposing = () => [
  { x: 53, z: -35 },
  { x: 1, z: -39 },
  { x: 40, z: -41 },
  { x: -58, z: -36 },
  { x: -42, z: -44 },
]
// Every place an order can name: the three sites and the two command posts.
export const sites = [...objectives, homePost, raidPost]
export const route = (p) =>
  sites.find((f) => f.name === p.flag) ??
  objectives.reduce((a, b) => (distance(a, p) <= distance(b, p) ? a : b))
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
// Broken approaches around the three sites. Keep the centre of each flag
// walkable. Banks between sectors limit fire along the entire front.
for (const side of [-1, 1]) {
  const edgeKind = side === 1 ? 'timber' : 'stone'
  for (const [x, z, w, d, h, kind] of [
    [60, 16, 8, 1, 1.16, 'bags'],
    [51, 24, 6, 1, 1.12, 'bags'],
    [33, 25, 6, 1, 1.08, 'bags'],
    [9, 23, 5, 1, 1.18, 'bags'],
    [56, -6, 1.4, 8, 2.45, edgeKind],
    [51, -14, 7, 1.4, 1.5, edgeKind],
    [43, -4, 5, 1.2, 1.25, edgeKind],
    [63, 2, 6, 1.5, 1.55, edgeKind],
    [39, -10, 1.2, 6, 2.3, edgeKind],
    [5.8, 2.8, 1, 6, 2.15, 'stone'],
    [3.8, 7.6, 4, 1.1, 1.14, 'bags'],
  ])
    cover.push({ x: x * side, z: z * side, w, d, h, kind })
}
// Broken dugouts and the rear parapets. Keep the four traverses open
// and append to the existing cover IDs so breach packets remain stable.
for (const sign of [-1, 1]) {
  for (const [x, z, w, d, h, kind] of [
    [-63, 27.8, 5, 1.2, 1.12, 'bags'],
    [-49, 28, 5, 1.2, 1.13, 'bags'],
    [-38, 26, 2, 4, 1.92, 'timber'],
    [-21, 29, 6, 1.3, 1.06, 'bags'],
    [-15, 24, 1.4, 6, 2.18, 'stone'],
    [-2, 28, 7, 1.1, 1.06, 'bags'],
    [15, 29, 5, 1.3, 1.1, 'bags'],
    [28, 25, 1.3, 6, 2.3, 'timber'],
    [45, 28, 4, 1.1, 1.1, 'bags'],
    [59, 27, 6, 1.3, 1.4, 'timber'],
    [-52, 37, 5, 1.1, 1.18, 'timber'],
    [-25, 40, 2, 5, 2.4, 'stone'],
    [-21, 38, 5, 1.35, 1.52, 'stone'],
    [1, 39, 6, 1.2, 1.2, 'bags'],
    [28, 41, 4, 1.4, 2.25, 'timber'],
    [54, 36, 6, 1.2, 1.05, 'bags'],
    [65, 4, 2, 6, 1.74, 'stone'],
    [-30, 1, 1.3, 4, 2, 'stone'],
  ])
    cover.push({ x: x * sign, z: z * sign, w, d, h, kind })
}
cover.push(...works(0), ...works(1))
cover.forEach((c, id) => {
  c.id = id
  c.top = height(c.x, c.z) + c.h
})
// First hit against a box, direction parameterized by horizontal distance.
export function wall(x, y, z, dx, dy, dz, max, obstacles = cover, contact = null) {
  const ix = 1 / (dx || 1e-8),
    iz = 1 / (dz || 1e-8)
  for (const c of obstacles) {
    const t = (c.x - x) * ix,
      u = (c.z - z) * iz,
      w = Math.abs(c.w * 0.5 * ix),
      d = Math.abs(c.d * 0.5 * iz)
    const a = Math.max(0, t - w, u - d),
      b = Math.min(max, t + w, u + d)
    if (a > b) continue
    const before = max
    if (y + dy * a <= c.top) max = a
    // A descending ray can clear the lip and still enter through the top.
    else if (dy < 0 && y + dy * b <= c.top) max = (c.top - y) / dy
    if (contact && max < before) contact.id = c.id
  }
  return max
}
export function move(p, dx, dz, obstacles = cover) {
  p.x = clamp(p.x + dx, -field.x, field.x)
  p.z = clamp(p.z + dz, -field.z, field.z)
  for (const c of obstacles) {
    if (Math.abs(p.x - c.x) > c.w * 0.5 + 0.32 || Math.abs(p.z - c.z) > c.d * 0.5 + 0.32) continue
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

// Route the squad center and individual soldiers through the same approach.
// An order can pin a flag independently of the deployment point.
export const tactics = ['Advance', 'Flank', 'Hold']
// A soldier drawn into a formation keeps part of his offset along the route.
export function approach(p, side = 0, slot = 2, offset) {
  const lateral = offset === undefined ? undefined : clamp(offset, -8, 8)
  if (p.via?.length) {
    return p.via.map((point) => {
      const wp = { x: point.x + (lateral === undefined ? (slot - 2) * 1.03 : lateral * 0.6), z: point.z }
      move(wp, 0, 0)
      return wp
    })
  }
  if (p.tactic !== 'Flank') return []
  const f = route(p)
  const sign = side ? -1 : 1,
    flank = p.x >= f.x ? 1 : -1
  const spread = lateral === undefined ? (slot - 2) * 0.86 : lateral * 0.35
  return [
    { x: f.x + flank * (11 + spread), z: f.z + sign * 10 },
    { x: f.x + flank * (9 + spread), z: f.z + sign * (-8 + spread * 0.65) },
  ]
}

// Clearance allows for the body collider. Test line segments against the
// inflated cover rectangles, including the case of parallel travel.
export function walkable(a, b, obstacles = cover) {
  const dx = b.x - a.x,
    dz = b.z - a.z,
    ix = 1 / (dx || 1e-9),
    iz = 1 / (dz || 1e-9)
  for (const c of obstacles) {
    const t = (c.x - a.x) * ix,
      u = (c.z - a.z) * iz
    const w = (c.w / 2 + 0.319) * Math.abs(ix),
      d = (c.d / 2 + 0.319) * Math.abs(iz)
    if (Math.max(0, t - w, u - d) < Math.min(1, t + w, u + d)) return false
  }
  return true
}

function corners(obstacles) {
  const nodes = []
  for (const c of obstacles) {
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        const p = { x: c.x + a * (c.w / 2 + 0.52), z: c.z + b * (c.d / 2 + 0.52), edges: null }
        nodes.push(p)
      }
  }
  return nodes
}
// Cache one visibility graph per cover layout, including each room's breaches.
const graphs = new WeakMap()
export function pathTo(from, goal, obstacles = cover) {
  const to = { x: goal.x, z: goal.z }
  move(to, 0, 0, obstacles)
  if (walkable(from, to, obstacles)) return [to]
  if (!graphs.has(obstacles)) graphs.set(obstacles, corners(obstacles))
  const nodes = graphs.get(obstacles)
  let best = Infinity,
    finish
  for (const v of nodes) {
    v.g = walkable(from, v, obstacles) ? distance(from, v) : Infinity
    v.h = distance(v, to)
    v.parent = null
    v.closed = false
  }
  for (;;) {
    let next,
      score = best
    for (const v of nodes)
      if (!v.closed && v.g + v.h < score) {
        score = v.g + v.h
        next = v
      }
    if (!next) break
    if (walkable(next, to, obstacles)) {
      best = score
      finish = next
      break
    }
    next.closed = true
    // Only expand corners that A* visits. A breach used to construct
    // every possible edge in one tick, including the opposite flank.
    if (!next.edges) {
      next.edges = []
      for (const node of nodes) {
        if (node !== next && walkable(next, node, obstacles))
          next.edges.push({ node, cost: distance(next, node) })
      }
    }
    for (const { node, cost } of next.edges) {
      if (node.closed || node.g <= next.g + cost) continue
      node.g = next.g + cost
      node.parent = next
    }
  }
  const path = [to]
  while (finish) {
    path.push({ x: finish.x, z: finish.z })
    finish = finish.parent
  }
  return path.reverse()
}
// Fire support stays on the side of the site chosen during deployment.
// Infantry spread inside the capture radius. A plotted hold ends at the
// last rally point, even when the automatic objective would be elsewhere.
export function post(p, hold, side = 0, slot = 2) {
  const f = route(p)
  const sign = side ? -1 : 1
  const spread = slot - 2
  if (p.tactic === 'Hold') {
    const end = p.via?.at(-1) ?? p
    const goal = { x: end.x + spread * 1.45, z: end.z + (slot % 2) * 1.5 * sign }
    move(goal, 0, 0)
    return goal
  }
  const flank = p.tactic === 'Flank' ? -1 : 1
  const bias = clamp(((p.via?.at(-1) ?? p).x - f.x) * 0.44, -9, 9)
  const anchor = hold >= 8
  const goal = {
    x: f.x + (anchor ? bias : 0) + spread * (anchor ? 2.6 : 1.67),
    z: f.z + sign * flank * (hold + (slot % 2) * 1.16),
  }
  move(goal, 0, 0)
  return goal
}

export function preview(p, hold = 0) {
  if (p.tactic === 'Hold' && !p.via?.length) return [p]
  const start = { x: p.x, z: p.z }
  move(start, 0, 0)
  const points = [start]
  const goals = approach(p)
  if (p.tactic !== 'Hold') goals.push(post(p, hold))
  for (const goal of goals) points.push(...pathTo(points.at(-1), goal))
  return points
}
