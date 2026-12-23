import { sizes } from './maps/sizes.js'
import { mill } from './maps/mill.js'
import { quarry } from './maps/quarry.js'

// The building that is being played, as plain data. The rules, the tests and
// scripts/cellar (which models and lights it in Blender) all read this file;
// the buildings themselves are in maps/. Metres. x to the east, z to the
// south, a yaw of 0 looks north (-z).
export const thick = 0.4
export { sizes }

export let map, rooms, roomOf, shaft, ways, wayOf, holes, gaps, props, spots, lamps, start, engine, machine, cage, call, walls, furniture, bounds
// What can be bought: guns in lockers, bottles, the hatch, a better gun; and
// the telephones.
export let lockers, tonics, hatches, tuner, phones

const all = { mill, quarry }
export const names = Object.keys(all)

// Whatever is worked out from a building is worked out again for the next one.
const after = []
export const each = (build) => {
  after.push(build)
  build()
}
export function use(id) {
  if (map?.id === id) return
  build(all[id])
  for (const f of after) f()
}

const number = (list) => list.map((v, id) => ({ id, ...v }))
function build(m) {
  map = m
  rooms = m.rooms
  roomOf = Object.fromEntries(rooms.map((r) => [r.id, r]))
  shaft = m.shaft
  ways = m.ways.map((d) => gap({ ...d }))
  wayOf = Object.fromEntries(ways.map((d) => [d.id, d]))
  // `nx, nz` points into the room.
  holes = number(
    m.holes.map(([room, side, at, w = 1.3]) => {
      const r = roomOf[room],
        [x, z, nx, nz] = { n: [at, r.z0, 0, 1], s: [at, r.z1, 0, -1], w: [r.x0, at, 1, 0], e: [r.x1, at, -1, 0] }[side]
      return { room, side, x, z, nx, nz, w, h: 1.9, sill: 0.35 }
    }),
  )
  gaps = number(m.gaps.map(([room, x, z]) => ({ room, x, z })))
  lockers = number(m.lockers.map(([room, x, z, turn, gun, price]) => ({ room, x, z, turn, gun, price })))
  tonics = number(m.tonics.map(([room, x, z, turn, kind, price]) => ({ room, x, z, turn, kind, price })))
  hatches = number(m.hatches.map(([room, x, z, turn]) => ({ room, x, z, turn })))
  phones = number(m.phones.map(([room, x, z, turn]) => ({ room, x, z, turn })))
  tuner = m.tuner
  // Everything with a slot in it stands in the room like the rest.
  props = number([
    ...m.props,
    ...lockers.map((v) => ({ kind: 'locker', room: v.room, x: v.x, z: v.z, turn: v.turn })),
    ...hatches.map((v) => ({ kind: 'hatch', room: v.room, x: v.x, z: v.z, turn: v.turn })),
    ...tonics.map((v) => ({ kind: 'tonic', what: v.kind, room: v.room, x: v.x, z: v.z, turn: v.turn })),
    ...phones.map((v) => ({ kind: 'phone', room: v.room, x: v.x, z: v.z, turn: v.turn })),
    // Either side of a door that costs something.
    ...ways.filter((d) => d.price).flatMap(slots),
    ...(tuner ? [{ kind: 'tuner', room: tuner.room, x: tuner.x, z: tuner.z, turn: tuner.turn }] : []),
  ])
  for (const p of props) footprint(p)
  spots = number(m.spots.map(([room, x, z, kind]) => ({ room, x, z, kind })))
  lamps = m.lamps.map(([room, x, z, state, y, kind], id) => ({ id, room, x, z, state, kind, y: y ?? roomOf[room].h - (roomOf[room].h > 3.5 ? 1 : 0.62) }))
  ;({ start, engine, machine, cage } = m)
  // Where the way out is asked for, if that is not where it is.
  call = m.call ?? cage
  walls = [
    ...rooms.flatMap(strips),
    ...(m.pillars ?? []).map(([room, x0, x1, z0, z1]) => ({ x0, x1, z0, z1, h: roomOf[room].h, base: 0 })),
    // The lattice in front of the lift.
    { x0: shaft.x0, x1: shaft.x1, z0: shaft.z0, z1: shaft.z0 + 0.12, h: 3, base: 0 },
    { x0: shaft.x0 - thick, x1: shaft.x0, z0: shaft.z0 + 0.4, z1: shaft.z1 + 0.4, h: 3, base: 0 },
    { x0: shaft.x1, x1: shaft.x1 + thick, z0: shaft.z0 + 0.4, z1: shaft.z1 + 0.4, h: 3, base: 0 },
    { x0: shaft.x0, x1: shaft.x1, z0: shaft.z1, z1: shaft.z1 + 0.4, h: 3, base: 0 },
  ]
  furniture = props.filter((p) => p.w).map((p) => ({ x0: p.x - p.w / 2, x1: p.x + p.w / 2, z0: p.z - p.d / 2, z1: p.z + p.d / 2, h: p.h, base: 0, prop: p.id, kind: p.kind }))
  bounds = { x0: Math.min(...rooms.map((r) => r.x0)) - 0.6, x1: Math.max(...rooms.map((r) => r.x1)) + 0.6, z0: Math.min(...rooms.map((r) => r.z0)) - 0.6, z1: Math.max(...rooms.map((r) => r.z1), shaft.z1) + 0.6 }
}

// The gap a way cuts through the wall, as a rectangle on the floor. `axis`
// is the direction you walk through it.
function gap(d) {
  const a = roomOf[d.a],
    b = roomOf[d.b]
  if (a.x1 < b.x0 + 0.01 || b.x1 < a.x0 + 0.01) {
    const x0 = Math.min(a.x1, b.x1),
      x1 = Math.max(a.x0, b.x0)
    Object.assign(d, { axis: 'x', x0, x1, z0: d.at - d.w / 2, z1: d.at + d.w / 2 })
  } else {
    const z0 = Math.min(a.z1, b.z1),
      z1 = Math.max(a.z0, b.z0)
    Object.assign(d, { axis: 'z', z0, z1, x0: d.at - d.w / 2, x1: d.at + d.w / 2 })
  }
  d.x = (d.x0 + d.x1) / 2
  d.z = (d.z0 + d.z1) / 2
  return d
}
// The slot hangs on the wall beside it, to the right of whoever stands there.
function slots(d) {
  const side = (room, k) =>
    d.axis === 'x' ? { kind: 'slot', room, x: k > 0 ? d.x1 : d.x0, z: d.z + k * -(d.w / 2 + 0.36), turn: k > 0 ? 90 : 270 } : { kind: 'slot', room, x: d.x + k * (d.w / 2 + 0.36), z: k > 0 ? d.z1 : d.z0, turn: k > 0 ? 0 : 180 }
  const west = d.axis === 'x' ? roomOf[d.a].x1 < roomOf[d.b].x1 : roomOf[d.a].z1 < roomOf[d.b].z1
  return [side(west ? d.a : d.b, -1), side(west ? d.b : d.a, 1)]
}
function footprint(p) {
  const size = sizes[p.kind]
  // A wheelchair stands in nobody's way for long: see wheels.js.
  if (!size || p.y || p.kind === 'wheelchair') return
  // The box a prop takes up, turned with it. Slightly smaller than it looks,
  // so nobody catches on a corner in the dark.
  const a = (p.turn * Math.PI) / 180,
    c = Math.abs(Math.cos(a)),
    s = Math.abs(Math.sin(a)),
    w = p.short ? size[0] * 0.5 : size[0]
  const lean = Math.min(c, s) > 0.12 ? 0.86 : 0.96
  p.w = (w * c + size[1] * s) * lean
  p.d = (w * s + size[1] * c) * lean
  p.h = size[2]
}

// Which models stand where. Beds and trolleys come in more than one state.
export function stand() {
  const out = {}
  let beds = 0
  for (const p of props) {
    let k = p.kind
    if (k === 'body' || k === 'cloth') continue
    if (k === 'bed') {
      k = p.dead ? 'bed2' : ['bed0', 'bed1', 'bed2', 'bed1', 'bed0'][beds % 5]
      beds++
    } else if (k === 'trolley') k += p.id % 2
    else if ((k === 'gurney' || k === 'slab') && p.covered) k += 'C'
    else if (k === 'sinks' && p.short) k = 'sinksS'
    else if (k === 'tonic') k += '-' + p.what
    ;(out[k] ??= []).push({ room: p.room, x: p.x, z: p.z, y: p.y ?? 0, turn: p.turn, scale: p.scale ?? 1 })
  }
  // Pipes and wires, one piece for every room.
  for (const r of rooms) out['runs-' + r.id] = [{ room: r.id, x: 0, z: 0, y: 0, turn: 0, scale: 1 }]
  return out
}

// --- what stops a body and what stops a look --------------------------------
// Walls: a strip outside every edge of every room, cut where a way or a hole
// goes through. Boxes are { x0, x1, z0, z1, h, base }.
function strips(r) {
  const out = [],
    t = thick
  for (const side of ['n', 's', 'w', 'e']) {
    const along = side === 'n' || side === 's' ? 'x' : 'z'
    const lo = along === 'x' ? r.x0 : r.z0,
      hi = along === 'x' ? r.x1 : r.z1
    const cuts = []
    for (const d of ways) {
      if (d.a !== r.id && d.b !== r.id) continue
      if ((d.axis === 'z') !== (along === 'x')) continue
      const edge = side === 'n' ? Math.abs(d.z1 - r.z0) : side === 's' ? Math.abs(d.z0 - r.z1) : side === 'w' ? Math.abs(d.x1 - r.x0) : Math.abs(d.x0 - r.x1)
      if (edge < 0.05) cuts.push([along === 'x' ? d.x0 : d.z0, along === 'x' ? d.x1 : d.z1, d.h])
    }
    for (const h of holes) if (h.room === r.id && h.side === side) cuts.push([(along === 'x' ? h.x : h.z) - h.w / 2, (along === 'x' ? h.x : h.z) + h.w / 2, h.h, h.sill])
    if (r.id === shaft.room && side === 's') cuts.push([shaft.x0, shaft.x1, shaft.h])
    cuts.sort((a, b) => a[0] - b[0])
    const strip = (a, b, base = 0, top = r.h) => {
      if (b - a < 0.01) return
      const box = { h: top - base, base }
      if (along === 'x') Object.assign(box, { x0: a, x1: b, z0: side === 'n' ? r.z0 - t : r.z1, z1: side === 'n' ? r.z0 : r.z1 + t })
      else Object.assign(box, { z0: a, z1: b, x0: side === 'w' ? r.x0 - t : r.x1, x1: side === 'w' ? r.x0 : r.x1 + t })
      out.push(box)
    }
    let from = lo - t
    for (const [a, b, top, sill] of cuts) {
      strip(from, a)
      strip(a, b, top)
      // What is left of the wall under a breach stops everybody but them.
      if (sill) strip(a, b, 0, sill)
      from = b
    }
    strip(from, hi + t)
  }
  return out
}
export const roomAt = (x, z) => rooms.find((r) => x >= r.x0 - thick / 2 && x <= r.x1 + thick / 2 && z >= r.z0 - thick / 2 && z <= r.z1 + thick / 2)

use('mill')
