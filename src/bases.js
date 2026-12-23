// The two command posts, the wire in front of each line and the ways across.
// Everything is drawn once, for our side of the ridge, and turned round for
// theirs: a point (x, z) of ours is (-x, -z) of theirs. Pure data.
import { linkX } from './ground.js'

export const homePost = { name: 'H', site: 'our flag', side: 0, x: -9, z: 47 }
export const raidPost = { name: 'D', site: 'Command post', side: 1, x: 9, z: -47 }
export const postOf = (side) => (side ? raidPost : homePost)
// Metres around the flagpole that count as standing at it.
export const reach = 5.5
export const turned = (side, p) => (side ? { ...p, x: -p.x, z: -p.z } : { ...p })

// Walls of a post, from the flagpole: dx, dz, width, depth, height, kind.
// Low bags along the front with a gate, high walls on the other three sides
// with a door in each. Inside, nothing lets you see the pole from outside.
const walls = [
  [-9.8, -8, 4.4, 1, 1.12, 'bags'],
  [-5.4, -8, 4.4, 1, 1.12, 'bags'],
  [-1, -8, 4.4, 1, 1.12, 'bags'],
  [6.2, -8, 4, 1, 1.12, 'bags'],
  [10.1, -8, 3.8, 1, 1.12, 'bags'],
  [-12, -5.9, 1, 3.2, 2.3, 'timber'],
  [-12, 0.3, 1, 4, 2.3, 'timber'],
  [-12, 4.3, 1, 4, 2.3, 'timber'],
  [-12, 7.4, 1, 2.2, 2.3, 'stone'],
  [12, -5.5, 1, 4, 2.3, 'stone'],
  [12, -1.4, 1, 4.2, 2.3, 'stone'],
  [12, 5.9, 1, 5.2, 2.3, 'stone'],
  [-9.1, 8.5, 4.8, 1, 2.3, 'stone'],
  [-1.6, 8.5, 5, 1, 2.3, 'timber'],
  [3.5, 8.5, 5.2, 1, 2.3, 'timber'],
  [8.8, 8.5, 5.4, 1, 2.3, 'stone'],
  // The house that stood here: two walls of it.
  [-4.7, 3.4, 5, 0.9, 2.4, 'stone'],
  [-7.6, 1.5, 0.9, 4.7, 2.4, 'stone'],
  [5.6, -1.2, 0.9, 4.4, 2.2, 'timber'],
  [0.4, -3.8, 3.6, 1, 1.1, 'bags'],
  [2.6, 5, 3.4, 1, 1.1, 'bags'],
  [8.4, -5.6, 2.2, 1.6, 1.3, 'timber'],
  [-10.6, 5.5, 1.8, 1.6, 1.25, 'timber'],
]
export const works = (side) =>
  walls.map(([dx, dz, w, d, h, kind]) => ({ ...turned(side, { x: homePost.x + dx, z: homePost.z + dz }), w, d, h, kind, post: side }))

// Four ways in. `out` is where men gather before they go, `in` is the first
// step inside, `at` is the doorway itself.
export const doors = [
  { name: 'gate', at: [2.7, -8], out: [3.4, -14.5], in: [2.7, -6] },
  { name: 'west door', at: [-12, -3], out: [-19.4, -2.2], in: [-10, -3] },
  { name: 'east door', at: [12, 2], out: [20.8, -0.6], in: [10, 2.2] },
  { name: 'back door', at: [-5.4, 8.5], out: [-6.6, 14.2], in: [-5.4, 6.4] },
]
export function door(side, i) {
  const d = doors[i],
    put = ([dx, dz]) => turned(side, { x: homePost.x + dx, z: homePost.z + dz })
  return { i, name: d.name, at: put(d.at), out: put(d.out), in: put(d.in) }
}

// Where a garrison stands, best place first: dx, dz, yaw, which door it
// answers for, and whether there is a parapet to duck behind.
const stands = [
  [-5.4, -6.9, 0.05, 0, true],
  [8.4, 5.7, 0.77, 2, false],
  [-9.5, 0.9, -0.57, 1, false],
  [6.3, -6.9, 0.02, 0, true],
  [-2.5, 5.7, -2.33, 3, false],
  [0.3, -2.7, 0.4, 0, true],
  [-9.9, -6.9, -0.42, 0, true],
  [10.2, -6.9, 0.42, 0, true],
  [8.2, 0.2, 1.12, 2, false],
  [-3.3, -0.6, -1.2, 1, false],
  [3.6, 6.4, 1.98, 2, true],
  [-9.9, -1.2, -0.95, 1, false],
  [-1.2, -6.9, 0.12, 0, true],
  [-8.4, 6.6, 1.05, 3, false],
  [1.4, 2.9, 1.75, 2, true],
  [-7.6, -6.9, -0.2, 0, true],
]
export const garrisonPosts = (side) =>
  stands.map(([dx, dz, yaw, way, parapet], i) => {
    const p = turned(side, { x: homePost.x + dx, z: homePost.z + dz })
    const y = side ? yaw + Math.PI : yaw
    return { i, x: p.x, z: p.z, yaw: Math.atan2(Math.sin(y), Math.cos(y)), door: way, parapet }
  })

// The wire. One belt in front of each fire trench, with a lane at the head
// of every sap and a few places where shells have opened it.
const belt = [
  [-67, 11.6, 6.6],
  [-56.2, 11, 8.6],
  [-43.4, 11.4, 3],
  [-37.8, 11.4, 5.2],
  [-28.4, 11.8, 9.8],
  [-15.6, 11.4, 7.6],
  [-3.8, 11.6, 8.6],
  [9, 11, 9.6],
  [23.4, 11.8, 12],
  [40, 11.4, 9.2],
  [53.6, 11.6, 13.2],
]
export const wire = [0, 1].flatMap((side) =>
  belt.map(([x, z, w]) => {
    const a = turned(side, { x, z }),
      b = turned(side, { x: x + w, z })
    return { side, x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), z: a.z }
  }),
)
const half = 1.05
export function tangled(x, z) {
  const d = Math.abs(z)
  if (d < 9.9 || d > 12.9) return false
  for (const w of wire) if (x > w.x0 && x < w.x1 && Math.abs(z - w.z) < half) return true
  return false
}
// A walk from a to b that would run into the wire goes through the nearest
// lane instead. Returns the points to add, in order.
export function lanes(a, b) {
  const points = []
  const order = a.z > b.z ? [0, 1] : [1, 0]
  let from = a
  for (const side of order) {
    const z = side ? -11.4 : 11.4
    if ((from.z - z) * (b.z - z) >= 0) continue
    const x = from.x + ((b.x - from.x) * (z - from.z)) / (b.z - from.z)
    const w = wire.find((v) => v.side === side && x > v.x0 - 0.5 && x < v.x1 + 0.5)
    if (!w) continue
    const choices = [w.x0 - 1.35, w.x1 + 1.35].filter((v) => Math.abs(v) < 70)
    const gap = choices.reduce((p, q) => (Math.abs(p - x) < Math.abs(q - x) ? p : q))
    const s = Math.sign(from.z - z)
    const near = { x: gap, z: z + s * 1.7 },
      far = { x: gap, z: z - s * 1.7 }
    points.push(near, far)
    from = far
  }
  return points
}

// Ways from one line to the other post, for a side attacking. Each ends at
// the gathering place outside a door. Names are what a runner would say.
const sap = (base, from, to, n = 3) =>
  Array.from({ length: n }, (_, i) => {
    const d = from + ((to - from) * i) / (n - 1)
    return { x: linkX(base, d), z: d }
  })
const ways = [
  { name: 'up the middle', door: 0, points: [{ x: -10, z: -13 }, { x: 5.4, z: 13.4 }, { x: -3, z: 27 }] },
  { name: 'along the western sap', door: 1, points: [{ x: -38, z: -13 }, { x: -30.4, z: 13 }, ...sap(-30, 18, 43)] },
  { name: 'along the eastern sap', door: 2, points: [{ x: 30, z: -13 }, { x: 7, z: 13 }, ...sap(10, 18, 44)] },
  { name: 'round the west side', door: 3, points: [{ x: -56, z: -10 }, { x: -58.1, z: 13 }, ...sap(-57, 18, 48), { x: -34, z: 61 }] },
  { name: 'round the east side', door: 3, points: [{ x: 57, z: -13 }, { x: 37.7, z: 13 }, ...sap(38, 18, 48), { x: 16, z: 61 }] },
]
export const wayCount = ways.length
// side: whose men are walking. They walk toward the other side's post.
export function way(side, i) {
  const w = ways[i],
    owner = side ? 0 : 1
  return { name: w.name, door: w.door, points: w.points.map((p) => turned(owner, p)) }
}
// Listening posts in the fire trench, one beside each lane in the wire.
const outposts = [
  { x: -31.5, z: 19.6 },
  { x: 6.6, z: 19.2 },
  { x: 37.4, z: 19.3 },
  { x: -57.4, z: 19.2 },
  { x: -12, z: 20.4 },
  { x: 22, z: 19.6 },
]
export const outpostCount = outposts.length
export const outpost = (side, i) => turned(side, outposts[i])
// The way in that a man coming from here would find first.
export function nearestDoor(side, from) {
  let best = null,
    cost = Infinity
  for (let i = 0; i < doors.length; i++) {
    const d = door(side, i),
      l = Math.hypot(d.out.x - from.x, d.out.z - from.z)
    if (l < cost) {
      cost = l
      best = d
    }
  }
  return best
}
