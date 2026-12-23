// The field hospital under the mill, as plain data. The rules, the tests and
// scripts/cellar (which models and lights it in Blender) all read this file.
// Metres. x to the east, z to the south, a yaw of 0 looks north (-z).
export const thick = 0.4

// Clear floor of every room. `vault` rooms have a curved ceiling whose crown
// is `h` and whose springing is `h - rise`.
export const rooms = [
  { id: 'lift', name: 'Lift hall', x0: -4, x1: 4, z0: 9, z1: 16, h: 3.6, skin: 'corridor' },
  { id: 'south', name: 'South corridor', x0: -15, x1: 15, z0: 5.4, z1: 8.6, h: 3.1, rise: 0.75, vault: 'x', skin: 'corridor' },
  { id: 'office', name: 'Records', x0: -14, x1: -4.4, z0: 9, z1: 15, h: 3.1, skin: 'office' },
  { id: 'stores', name: 'Stores', x0: 4.4, x1: 14, z0: 9, z1: 15, h: 3.1, skin: 'stores' },
  { id: 'west', name: 'West corridor', x0: -15, x1: -12, z0: -9, z1: 5, h: 3.1, rise: 0.75, vault: 'z', skin: 'corridor' },
  { id: 'east', name: 'East corridor', x0: 12, x1: 15, z0: -9, z1: 5, h: 3.1, rise: 0.75, vault: 'z', skin: 'corridor' },
  { id: 'north', name: 'North corridor', x0: -15, x1: 15, z0: -12.4, z1: -9.4, h: 3.1, rise: 0.75, vault: 'x', skin: 'corridor' },
  { id: 'ward', name: 'Ward 9', x0: -11.6, x1: 0.6, z0: -9, z1: 5, h: 3.9, skin: 'ward' },
  { id: 'theatre', name: 'Operating theatre', x0: 1, x1: 11.6, z0: -1.6, z1: 5, h: 3.9, skin: 'theatre' },
  { id: 'wash', name: 'Wash house', x0: 1, x1: 11.6, z0: -9, z1: -2, h: 3.4, skin: 'wash' },
  { id: 'cell0', name: 'Cell 1', x0: -20, x1: -15.4, z0: -9, z1: -5.8, h: 2.7, skin: 'cell' },
  { id: 'cell1', name: 'Cell 2', x0: -20, x1: -15.4, z0: -5.4, z1: -2.2, h: 2.7, skin: 'cell' },
  { id: 'cell2', name: 'Cell 3', x0: -20, x1: -15.4, z0: -1.8, z1: 1.4, h: 2.7, skin: 'cell' },
  { id: 'cell3', name: 'Cell 4', x0: -20, x1: -15.4, z0: 1.8, z1: 5, h: 2.7, skin: 'cell' },
  { id: 'morgue', name: 'Morgue', x0: 15.4, x1: 23, z0: -0.6, z1: 8.6, h: 3.1, skin: 'morgue' },
  { id: 'boiler', name: 'Boiler room', x0: 15.4, x1: 25, z0: -12.4, z1: -1, h: 4.4, skin: 'boiler' },
  { id: 'chapel', name: 'Chapel', x0: -6, x1: 6, z0: -21, z1: -12.8, h: 5.2, rise: 2, vault: 'z', skin: 'chapel' },
]
export const roomOf = Object.fromEntries(rooms.map((r) => [r.id, r]))
// The lift stands in its shaft behind the hall.
export const shaft = { id: 'shaft', x0: -1.3, x1: 1.3, z0: 16, z1: 18.7, h: 3 }

// Ways between two rooms. `at` is the middle along the wall. Kinds: arch (no
// door), door, double, iron, gate, heap (furniture piled up in an archway).
// `barred` ones have to be broken open first, `power` ones need the mains and
// `cell` doors open when they open.
export const ways = [
  { id: 'lift-south', a: 'lift', b: 'south', at: 0, w: 2.6, h: 2.3, kind: 'arch' },
  { id: 'office-south', a: 'office', b: 'south', at: -9, w: 1.1, h: 2.1, kind: 'door' },
  { id: 'stores-south', a: 'stores', b: 'south', at: 9, w: 1.1, h: 2.1, kind: 'door', barred: 4 },
  { id: 'west-south', a: 'west', b: 'south', at: -13.5, w: 2.2, h: 2.3, kind: 'gate', barred: 5 },
  { id: 'east-south', a: 'east', b: 'south', at: 13.5, w: 2.2, h: 2.3, kind: 'heap', barred: 7 },
  { id: 'ward-south', a: 'ward', b: 'south', at: -6, w: 1.9, h: 2.3, kind: 'double', barred: 4 },
  { id: 'theatre-south', a: 'theatre', b: 'south', at: 6, w: 1.9, h: 2.3, kind: 'double', barred: 4 },
  { id: 'morgue-south', a: 'south', b: 'morgue', at: 7, w: 1.8, h: 2.3, kind: 'iron', barred: 6 },
  { id: 'ward-west', a: 'west', b: 'ward', at: -2, w: 1.1, h: 2.1, kind: 'door' },
  { id: 'ward-north', a: 'north', b: 'ward', at: -8, w: 1.1, h: 2.1, kind: 'door' },
  { id: 'ward-theatre', a: 'ward', b: 'theatre', at: 2.6, w: 1.1, h: 2.1, kind: 'door' },
  { id: 'ward-wash', a: 'ward', b: 'wash', at: -5.5, w: 1.1, h: 2.1, kind: 'door' },
  { id: 'theatre-east', a: 'theatre', b: 'east', at: 1.8, w: 1.9, h: 2.3, kind: 'double' },
  { id: 'theatre-wash', a: 'wash', b: 'theatre', at: 9.6, w: 1.1, h: 2.1, kind: 'door' },
  { id: 'wash-north', a: 'north', b: 'wash', at: 5.6, w: 1.1, h: 2.1, kind: 'door' },
  { id: 'west-north', a: 'north', b: 'west', at: -13.5, w: 2.2, h: 2.3, kind: 'arch' },
  { id: 'east-north', a: 'north', b: 'east', at: 13.5, w: 2.2, h: 2.3, kind: 'arch' },
  { id: 'cell0', a: 'cell0', b: 'west', at: -7.4, w: 1, h: 2, kind: 'iron', cell: true },
  { id: 'cell1', a: 'cell1', b: 'west', at: -3.8, w: 1, h: 2, kind: 'iron', cell: true },
  { id: 'cell2', a: 'cell2', b: 'west', at: -0.2, w: 1, h: 2, kind: 'iron', cell: true },
  { id: 'cell3', a: 'cell3', b: 'west', at: 3.4, w: 1, h: 2, kind: 'iron', cell: true },
  { id: 'morgue-east', a: 'east', b: 'morgue', at: 2.6, w: 1.1, h: 2.1, kind: 'door' },
  { id: 'boiler-east', a: 'east', b: 'boiler', at: -4.6, w: 1.5, h: 2.2, kind: 'iron' },
  { id: 'boiler-north', a: 'north', b: 'boiler', at: -10.9, w: 1.5, h: 2.2, kind: 'iron' },
  { id: 'morgue-boiler', a: 'boiler', b: 'morgue', at: 20.5, w: 1.1, h: 2.1, kind: 'door' },
  { id: 'chapel-north', a: 'chapel', b: 'north', at: 0, w: 2, h: 2.3, kind: 'double', power: true },
]
// The gap a way cuts through the wall, as a rectangle on the floor. `axis`
// is the direction you walk through it.
for (const d of ways) {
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
}
export const wayOf = Object.fromEntries(ways.map((d) => [d.id, d]))

// Holes somebody dug from outside, boarded up from inside. `nx, nz` points
// into the room. They come through here.
const hole = (room, side, at, w = 1.3) => {
  const r = roomOf[room]
  const [x, z, nx, nz] = { n: [at, r.z0, 0, 1], s: [at, r.z1, 0, -1], w: [r.x0, at, 1, 0], e: [r.x1, at, -1, 0] }[side]
  return { room, side, x, z, nx, nz, w, h: 1.9, sill: 0.35 }
}
export const holes = [
  hole('lift', 's', 2.75),
  hole('office', 's', -11.6),
  hole('south', 'w', 7),
  hole('stores', 's', 11.6),
  hole('north', 'w', -10.9),
  hole('north', 'n', 10),
  hole('morgue', 'e', 5.4),
  hole('boiler', 'e', -8.4),
  hole('chapel', 'n', -4.3),
  hole('chapel', 'n', 4.3),
].map((h, id) => ({ id, ...h }))

// Broken ceilings. Things drop out of them.
export const gaps = [
  { room: 'ward', x: -8.5, z: -4.3 },
  { room: 'wash', x: 3.6, z: -7.6 },
  { room: 'theatre', x: 9.9, z: 3.5 },
  { room: 'east', x: 13.4, z: -1.4 },
  { room: 'south', x: -10.7, z: 6.9 },
  { room: 'north', x: -5.2, z: -10.9 },
  { room: 'boiler', x: 18.2, z: -2.6 },
].map((g, id) => ({ id, ...g }))

// Furniture. kind, room, x, z, turn in degrees clockwise from above. The
// footprint and height of each kind are in `sizes`; `null` never blocks.
export const sizes = {
  bed: [1.02, 2.06, 0.62], cot: [0.86, 1.96, 0.5], stand: [0.46, 0.42, 0.68], chair: [0.46, 0.5, 0.95], stool: [0.4, 0.4, 0.6],
  bench: [1.24, 0.46, 0.9], cabinet: [1.12, 0.5, 1.02], dresser: [0.66, 0.46, 1.95], index: [0.95, 0.44, 0.92],
  shelf: [1.02, 0.36, 2.0], rack: [0.95, 0.46, 1.85], crate: [0.94, 0.52, 0.5], arms: [1.2, 0.5, 0.52], barrel: [0.66, 0.66, 0.95],
  clock: [0.52, 0.34, 2.1], trolley: [1.04, 0.62, 0.94], gurney: [0.72, 2.02, 0.92], wheelchair: [0.66, 1.0, 0.95],
  table: [1.9, 0.76, 0.76], desk: [1.6, 0.8, 0.78], opchair: [0.8, 1.5, 1.2], slab: [0.86, 2.1, 0.9], tub: [0.8, 1.72, 0.62],
  sinks: [2.9, 0.56, 0.95], screen: [1.7, 0.2, 1.75], column: [0.3, 0.3, 4], drawers: [5, 0.7, 2.5], boiler: [4.2, 2.3, 2.5],
  engine: [2.5, 1.2, 1.5], board: [1.5, 0.3, 2.1], bench2: [2.1, 0.7, 0.9], coal: [2.4, 2, 0.8], machine: [3.4, 1.3, 2.7],
  pew: [2.6, 0.62, 0.95], altar: [2, 0.8, 1], rocker: [0.7, 0.95, 1.1], stove: [0.56, 0.56, 1.6], jars: [1.7, 0.4, 2.05],
  bucket: null, sheet: null, papers: null, lantern: null, candles: null, bust: [0.5, 0.5, 1.5], copper: [1.1, 1.1, 1.1],
  basket: [0.66, 0.46, 0.4], rubble: null, bag: null, crutch: null, body: null, cloth: null,
}
const list = (room, rows) => rows.map(([kind, x, z, turn = 0, more]) => ({ kind, room, x, z, turn, ...more }))
export const props = [
  ...list('lift', [
    ['desk', -2.75, 11.5, 90], ['chair', -3.45, 11.4, 80], ['lantern', -2.6, 11.1, 0, { y: 0.78, lit: true }], ['papers', -2.8, 11.9, 20, { y: 0.78 }],
    ['bench', 3.7, 11.2, 270], ['clock', -3.78, 13.6, 90], ['wheelchair', 2.5, 13.7, 215], ['index', -3.72, 9.75, 90],
    ['crate', -2.6, 15.55, 4], ['crate', -2.5, 15.5, 12, { y: 0.5, scale: 0.8 }], ['crutch', 3.86, 9.6, 90], ['rubble', 2.9, 15.6],
  ]),
  ...list('south', [
    ['bench', -3.4, 5.68, 0], ['gurney', 3.05, 5.86, 92], ['stove', -10.2, 5.75, 0], ['cabinet', -11.7, 5.7, 0], ['wheelchair', 11.1, 8.05, 250],
    ['bucket', 8.0, 8.3], ['chair', -5, 8.25, 165], ['stand', 1.9, 8.36, 180], ['papers', -0.6, 6.3, 40], ['rubble', -10.7, 7], ['body', 12.9, 6.1, 200],
  ]),
  ...list('office', [
    ['desk', -8.2, 12.1, 180], ['chair', -8.1, 13, 190], ['lantern', -8.75, 12.2, 0, { y: 0.78, lit: false }], ['papers', -7.9, 12.0, 10, { y: 0.78 }],
    ['shelf', -13.8, 10.3, 90], ['shelf', -13.8, 11.4, 90], ['shelf', -13.8, 12.5, 90], ['index', -4.65, 10.2, 270], ['index', -4.65, 11.25, 270],
    ['rocker', -5.6, 14.1, 140], ['dresser', -6.9, 14.74, 180], ['stove', -4.85, 13, 270], ['papers', -10.9, 11.4, 70], ['papers', -9.6, 10.2, 130], ['crate', -13.4, 14.4, 90],
  ]),
  ...list('stores', [
    ['rack', 6.1, 11, 0], ['rack', 7.1, 11, 0], ['rack', 10.3, 11, 0], ['rack', 11.3, 11, 0], ['rack', 6.1, 13, 180], ['rack', 7.1, 13, 180], ['rack', 8.1, 13, 180],
    ['arms', 13.6, 10.2, 90], ['arms', 13.6, 11.6, 90], ['crate', 13.55, 12.9, 90], ['barrel', 4.85, 14.5], ['barrel', 5.6, 14.6], ['crate', 9.4, 14.7, 0], ['crate', 9.5, 14.68, 6, { y: 0.5, scale: 0.8 }],
    ['basket', 4.8, 12.4, 90], ['lantern', 9.3, 14.6, 0, { y: 0.92, lit: false }], ['bag', 5.1, 10, 40],
  ]),
  ...list('west', [
    ['wheelchair', -12.5, 0.6, 300], ['bench', -12.28, -5.6, 270], ['gurney', -12.4, 2.7, 0], ['bucket', -14.7, -5.6], ['stool', -14.6, 1.6, 15], ['papers', -13.4, -3.2, 50], ['chair', -12.4, -7.8, 250],
  ]),
  ...list('east', [
    ['gurney', 12.42, -3.4, 0, { covered: true }], ['trolley', 14.6, -7.6, 90], ['bucket', 12.3, 3.9], ['wheelchair', 14.55, 0.1, 80], ['rubble', 13.4, -1.4], ['cabinet', 12.32, -6.6, 90],
  ]),
  ...list('north', [
    ['gurney', -11.2, -9.78, 91], ['index', -3.2, -12.12, 0], ['index', 3.4, -12.12, 0], ['wheelchair', 8.2, -9.9, 20], ['bust', -14.4, -12.05, 100],
    ['rubble', -5.2, -10.9], ['bench', -2.6, -9.72, 180], ['stand', 12, -12.1, 0], ['papers', 1.7, -10.7, 80], ['body', -10.2, -11.9, 95],
  ]),
  ...list('ward', [
    ['bed', -10.5, -7.7, 90], ['bed', -10.5, -5.75, 90, { dead: true }], ['bed', -10.5, -3.85, 90], ['bed', -10.5, 0.15, 90], ['bed', -10.5, 2.05, 90, { dead: true }], ['bed', -10.5, 3.95, 90],
    ['stand', -11.3, -6.75, 90], ['stand', -11.3, 1.1, 90], ['stand', -11.3, 3, 90],
    ['bed', -0.5, -7.75, 270], ['bed', -0.5, -3.7, 270, { dead: true }], ['bed', -0.5, -1.8, 270], ['bed', -0.55, 0.15, 264], ['bed', -0.5, 4.3, 270],
    ['stand', 0.32, -2.75, 270], ['stand', 0.32, 1.08, 270],
    ['bed', -6.6, -5.1, 270], ['bed', -6.6, -3.2, 270, { dead: true }], ['bed', -6.6, -1.3, 270], ['bed', -6.75, 0.6, 262],
    ['bed', -4.4, -5.1, 90], ['bed', -4.4, -3.2, 90], ['bed', -4.4, -1.3, 90, { dead: true }], ['bed', -4.4, 0.6, 90],
    ['column', -5.5, -6.6], ['column', -5.5, 2.1], ['desk', -3.1, 4.4, 0], ['chair', -3.2, 3.65, 175], ['lantern', -3.6, 4.4, 0, { y: 0.78, lit: false }], ['papers', -2.8, 4.4, 5, { y: 0.78 }],
    ['trolley', -8.7, 3.3, 100], ['screen', -7.4, -7.35, 90], ['screen', -3.2, -6.7, 80], ['wheelchair', -2.6, -8.2, 130], ['bucket', -9.1, 0.9], ['crutch', -11.45, -0.7, 90],
  ]),
  ...list('theatre', [
    ['opchair', 6, 0.9, 0], ['trolley', 4.55, 1.3, 95], ['trolley', 7.5, 0.35, 262], ['stool', 5.2, 2.3, 30], ['cabinet', 2.6, -1.32, 0], ['cabinet', 3.8, -1.32, 0], ['jars', 6.2, -1.38, 0],
    ['sinks', 1.3, -0.1, 90, { short: true }], ['gurney', 10.9, -0.2, 3, { covered: true }], ['stand', 11.3, 4.6, 270], ['bucket', 6.9, 2.0], ['screen', 2.3, 3.9, 35], ['dresser', 8.6, -1.34, 0],
  ]),
  ...list('wash', [
    ['tub', 10.65, -7.9, 90], ['tub', 10.65, -6.2, 90], ['tub', 10.65, -4.5, 90], ['sinks', 3.2, -2.3, 180], ['sinks', 6.4, -2.3, 180], ['copper', 1.75, -8.35], ['basket', 3.1, -8.5, 10], ['basket', 1.4, -6.9, 90],
    ['sheet', 4.4, -6.3, 0], ['sheet', 6.4, -6.35, 0], ['sheet', 8.3, -6.3, 0], ['sheet', 5.2, -4.6, 0], ['sheet', 7.2, -4.65, 0], ['stool', 9.1, -7.3, 40], ['bench', 8.6, -8.74, 0], ['bucket', 9.4, -5.2],
  ]),
  ...[0, 1, 2, 3].flatMap((i) =>
    list('cell' + i, [
      ['cot', -19.45, roomOf['cell' + i].z0 + 1.15, 0], ['bucket', -15.8, roomOf['cell' + i].z0 + 0.4],
      ...(i === 1 ? [['chair', -17.4, -3.9, 260]] : i === 3 ? [['papers', -17.6, 3.6, 30]] : []),
    ]),
  ),
  ...list('morgue', [
    ['drawers', 19.9, 8.25, 180], ['slab', 18, 4.1, 0], ['slab', 20.6, 4.1, 0, { covered: true }], ['slab', 18.6, 1.2, 90], ['jars', 15.62, 4.8, 90], ['sinks', 22.7, 1.2, 270, { short: true }],
    ['trolley', 19.3, 4.4, 88], ['bag', 21.9, 7.3, 15], ['bag', 16.6, 1.2, 100], ['desk', 16.35, -0.12, 0], ['bucket', 21.3, 2.2], ['stool', 17, 0.7, 20],
  ]),
  ...list('boiler', [
    ['boiler', 22.8, -3.2, 0], ['engine', 18.6, -8, 0], ['board', 18.6, -12.22, 0], ['coal', 23.7, -11.3], ['bench2', 21, -12.02, 0], ['barrel', 15.85, -8.4], ['barrel', 15.9, -7.6], ['crate', 16, -1.4, 0],
    ['bucket', 20.6, -6], ['arms', 24.55, -5.5, 90], ['stool', 21.4, -11.2, 10], ['rubble', 18.2, -2.6],
  ]),
  ...list('chapel', [
    ['machine', 0, -19.9, 0], ['pew', -3.4, -14.6, 180], ['pew', 3.4, -14.6, 176], ['pew', -3.3, -16, 184], ['pew', 3.5, -16.1, 180], ['pew', -4.2, -17.6, 230], ['altar', 4.9, -18.6, 270],
    ['candles', -2.3, -18.2, 0, { lit: true }], ['candles', 2.2, -18.3, 60, { lit: true }], ['candles', 4.9, -18.4, 0, { y: 1, lit: true }], ['body', -1.4, -17.3, 160], ['body', 1.5, -17.2, 205], ['body', 0, -16.7, 180], ['papers', 0.9, -14.9, 15],
  ]),
]
props.forEach((p, id) => {
  p.id = id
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
})

// Things worth opening. Most of them are furniture that stands there anyway.
export const spots = [
  { room: 'lift', x: -3.72, z: 9.75, kind: 'drawer' },
  { room: 'lift', x: -2.75, z: 11.5, kind: 'drawer' },
  { room: 'south', x: -11.7, z: 5.7, kind: 'cupboard' },
  { room: 'office', x: -8.2, z: 12.1, kind: 'drawer' },
  { room: 'office', x: -4.65, z: 10.7, kind: 'drawer' },
  { room: 'office', x: -6.9, z: 14.74, kind: 'cupboard' },
  { room: 'stores', x: 6.6, z: 11, kind: 'shelf' },
  { room: 'stores', x: 10.8, z: 11, kind: 'shelf' },
  { room: 'stores', x: 7.1, z: 13, kind: 'shelf' },
  { room: 'stores', x: 13.6, z: 12.9, kind: 'crate' },
  { room: 'ward', x: -11.3, z: -6.75, kind: 'drawer' },
  { room: 'ward', x: -11.3, z: 1.1, kind: 'drawer' },
  { room: 'ward', x: 0.32, z: -2.75, kind: 'drawer' },
  { room: 'ward', x: -3.1, z: 4.4, kind: 'drawer' },
  { room: 'theatre', x: 3.2, z: -1.32, kind: 'cupboard' },
  { room: 'theatre', x: 8.6, z: -1.34, kind: 'cupboard' },
  { room: 'theatre', x: 4.55, z: 1.3, kind: 'drawer' },
  { room: 'wash', x: 3.1, z: -8.5, kind: 'basket' },
  { room: 'wash', x: 5, z: -2.3, kind: 'cupboard' },
  { room: 'east', x: 12.32, z: -6.6, kind: 'cupboard' },
  { room: 'north', x: -3.2, z: -12.12, kind: 'drawer' },
  { room: 'north', x: 3.4, z: -12.12, kind: 'drawer' },
  { room: 'north', x: 12, z: -12.1, kind: 'drawer' },
  { room: 'morgue', x: 16.35, z: -0.12, kind: 'drawer' },
  { room: 'morgue', x: 15.62, z: 4.8, kind: 'shelf' },
  { room: 'boiler', x: 21, z: -12.02, kind: 'drawer' },
  { room: 'boiler', x: 16, z: -1.4, kind: 'crate' },
  { room: 'chapel', x: 4.9, z: -18.6, kind: 'cupboard' },
].map((v, id) => ({ id, ...v }))
// Where a gun may be leaning, and the wall it leans on.
export const racks = [
  { room: 'stores', x: 13.6, z: 10.2, y: 0.56, turn: 90 },
  { room: 'theatre', x: 7.5, z: 0.35, y: 0.98, turn: 262 },
  { room: 'ward', x: -8.7, z: 3.3, y: 0.98, turn: 100 },
  { room: 'morgue', x: 18.6, z: 1.2, y: 0.94, turn: 80 },
  { room: 'boiler', x: 24.55, z: -5.5, y: 0.56, turn: 90 },
  { room: 'chapel', x: 4.9, z: -18.9, y: 1.02, turn: 265 },
].map((v, id) => ({ id, ...v }))

// Lamps on the mains: 0 dead, 1 burning, 2 failing. `y` is the bulb.
export const lamps = [
  ['lift', -2, 12.4, 1], ['lift', 2.2, 12.4, 0], ['south', -12.4, 7, 0], ['south', -7.2, 7, 2], ['south', 0, 7, 1], ['south', 6, 7, 0], ['south', 12, 7, 1],
  ['west', -13.5, 2.6, 1], ['west', -13.5, -2, 0], ['west', -13.5, -6.6, 2], ['east', 13.5, 3, 0], ['east', 13.5, -4.6, 1], ['north', -12.6, -10.9, 0], ['north', -7.6, -10.9, 1],
  ['north', 0, -10.9, 2], ['north', 7, -10.9, 1], ['north', 12.6, -10.9, 0], ['office', -9.2, 12, 0], ['stores', 8.7, 12, 2], ['ward', -8.4, 1.4, 0], ['ward', -8.4, -5.6, 2],
  ['ward', -2.4, 1.4, 1], ['ward', -2.4, -5.6, 0], ['theatre', 6, 0.9, 1], ['wash', 4, -5.5, 0], ['wash', 8.4, -5.5, 2], ['morgue', 19.2, 4.2, 2], ['morgue', 19.2, 0.8, 0],
  ['boiler', 18.4, -9.6, 1], ['boiler', 22.4, -7, 1], ['boiler', 18.4, -4, 0],
].map(([room, x, z, state], id) => ({ id, room, x, z, state, y: room === 'theatre' ? 2.45 : roomOf[room].h - (roomOf[room].h > 3.5 ? 1 : 0.62) }))

export const start = { x: 0, z: 14.4, yaw: 0 }
export const engine = { room: 'boiler', x: 18.6, z: -7.15 }
export const machine = { room: 'chapel', x: 0, z: -19 }
export const cage = { room: 'lift', x: 0, z: 16.2 }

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
    if (r.id === 'lift' && side === 's') cuts.push([shaft.x0, shaft.x1, shaft.h])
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
export const walls = [
  ...rooms.flatMap(strips),
  // The lattice in front of the lift.
  { x0: shaft.x0, x1: shaft.x1, z0: 16, z1: 16.12, h: 3, base: 0 },
  { x0: shaft.x0 - thick, x1: shaft.x0, z0: 16.4, z1: 19.1, h: 3, base: 0 },
  { x0: shaft.x1, x1: shaft.x1 + thick, z0: 16.4, z1: 19.1, h: 3, base: 0 },
  { x0: shaft.x0, x1: shaft.x1, z0: 18.7, z1: 19.1, h: 3, base: 0 },
]
export const furniture = props.filter((p) => p.w).map((p) => ({ x0: p.x - p.w / 2, x1: p.x + p.w / 2, z0: p.z - p.d / 2, z1: p.z + p.d / 2, h: p.h, base: 0, prop: p.id, kind: p.kind }))
export const roomAt = (x, z) => rooms.find((r) => x >= r.x0 - thick / 2 && x <= r.x1 + thick / 2 && z >= r.z0 - thick / 2 && z <= r.z1 + thick / 2)
export const bounds = { x0: -20.6, x1: 25.6, z0: -21.6, z1: 19.2 }
