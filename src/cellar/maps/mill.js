// The field hospital under the mill, and what stands behind it at the foot of
// the slope: the sugar works of Sainte-Aube. See ../plan.js for the units.
const list = (room, rows) => rows.map(([kind, x, z, turn = 0, more]) => ({ kind, room, x, z, turn, ...more }))

// Clear floor of every room. `vault` rooms have a curved ceiling whose crown
// is `h` and whose springing is `h - rise`. `sky` is broken glass in the roof.
const rooms = [
  { id: 'lift', name: 'Lift hall', at: 'in the lift hall', x0: -4, x1: 4, z0: 9, z1: 16, h: 3.6, skin: 'corridor' },
  { id: 'south', name: 'South corridor', x0: -15, x1: 15, z0: 5.4, z1: 8.6, h: 3.1, rise: 0.75, vault: 'x', skin: 'corridor' },
  { id: 'office', name: 'Records', at: 'in the records room', x0: -14, x1: -4.4, z0: 9, z1: 15, h: 3.1, skin: 'office' },
  { id: 'stores', name: 'Stores', at: 'in the stores', x0: 4.4, x1: 14, z0: 9, z1: 15, h: 3.1, skin: 'stores' },
  { id: 'west', name: 'West corridor', x0: -15, x1: -12, z0: -9, z1: 5, h: 3.1, rise: 0.75, vault: 'z', skin: 'corridor' },
  { id: 'east', name: 'East corridor', x0: 12, x1: 15, z0: -9, z1: 5, h: 3.1, rise: 0.75, vault: 'z', skin: 'corridor' },
  { id: 'north', name: 'North corridor', x0: -15, x1: 15, z0: -12.4, z1: -9.4, h: 3.1, rise: 0.75, vault: 'x', skin: 'corridor' },
  { id: 'ward', name: 'Ward 9', at: 'in Ward 9', x0: -11.6, x1: 0.6, z0: -9, z1: 5, h: 3.9, skin: 'ward' },
  { id: 'theatre', name: 'Operating theatre', at: 'in the operating theatre', x0: 1, x1: 11.6, z0: -1.6, z1: 5, h: 3.9, skin: 'theatre' },
  { id: 'wash', name: 'Wash house', at: 'in the wash house', x0: 1, x1: 11.6, z0: -9, z1: -2, h: 3.4, skin: 'wash' },
  { id: 'cell0', name: 'Cell 1', x0: -20, x1: -15.4, z0: -9, z1: -5.8, h: 2.7, skin: 'cell' },
  { id: 'cell1', name: 'Cell 2', x0: -20, x1: -15.4, z0: -5.4, z1: -2.2, h: 2.7, skin: 'cell' },
  { id: 'cell2', name: 'Cell 3', x0: -20, x1: -15.4, z0: -1.8, z1: 1.4, h: 2.7, skin: 'cell' },
  { id: 'cell3', name: 'Cell 4', x0: -20, x1: -15.4, z0: 1.8, z1: 5, h: 2.7, skin: 'cell' },
  { id: 'morgue', name: 'Morgue', at: 'in the morgue', x0: 15.4, x1: 23, z0: -0.6, z1: 8.6, h: 3.1, skin: 'morgue' },
  { id: 'boiler', name: 'Boiler room', at: 'in the boiler room', x0: 15.4, x1: 25, z0: -12.4, z1: -1, h: 4.4, skin: 'boiler' },
  { id: 'chapel', name: 'Chapel', at: 'in the chapel', x0: -6, x1: 6, z0: -21, z1: -12.8, h: 5.2, rise: 2, vault: 'z', skin: 'chapel' },
  // The works.
  { id: 'drain', name: 'The drain', x0: 25.4, x1: 34, z0: -8.9, z1: -5.9, h: 2.7, rise: 1, vault: 'x', skin: 'drain' },
  { id: 'ice', name: 'Ice tunnel', x0: 23.4, x1: 34, z0: 1.9, z1: 4.7, h: 2.5, rise: 0.7, vault: 'x', skin: 'drain' },
  { id: 'press', name: 'Press hall', at: 'in the press hall', x0: 34.4, x1: 46, z0: -12, z1: 1.6, h: 7.2, skin: 'works', bays: ['z', 4], sky: [[36.2, 44.2, -8.2, -6], [36.2, 44.2, -4.4, -2.2]], windows: [['w', -11.4, -9.4, 3.2, 5.8, 1], ['w', -5, 1.2, 3.2, 5.8, 3], ['s', 34.8, 45.6, 4.5, 6, 4]] },
  { id: 'pack', name: 'Packing room', at: 'in the packing room', x0: 34.4, x1: 46, z0: 2, z1: 11, h: 3.9, skin: 'store' },
  { id: 'boil', name: 'Boiling house', at: 'in the boiling house', x0: 46.4, x1: 59, z0: -12, z1: -1, h: 6.4, skin: 'works', bays: ['x', 4], sky: [[47.2, 49.2, -5, -1.8], [50.2, 52, -5, -1.8], [53.4, 55.2, -5, -1.8]], windows: [['e', -11.4, -7.6, 2.9, 5.1, 2]] },
  { id: 'siding', name: 'The siding', at: 'on the siding', x0: 46.4, x1: 62, z0: -0.6, z1: 8.4, h: 5.4, skin: 'shed', bays: ['x', 5], sky: [[50, 52.2, 1.4, 5.6], [59.3, 61.5, 1.4, 5.6]], windows: [['s', 47, 61.6, 3.7, 4.9, 5]] },
  { id: 'pay', name: 'Pay office', at: 'in the pay office', x0: 46.4, x1: 54, z0: 8.8, z1: 14.4, h: 3.1, skin: 'office' },
  { id: 'lab', name: 'Laboratory', at: 'in the laboratory', x0: 54.4, x1: 62, z0: 8.8, z1: 14.4, h: 3.1, skin: 'theatre' },
  { id: 'kiln', name: 'Lime kiln', at: 'at the lime kiln', x0: 36, x1: 50, z0: -19, z1: -12.4, h: 4.8, skin: 'kiln' },
  { id: 'char', name: 'Char house', at: 'in the char house', x0: 50.4, x1: 62, z0: -19, z1: -12.4, h: 3.6, skin: 'char' },
]

// Doors and openings between two rooms, always centred on `at` along the wall
// they share. `barred` takes that many seconds to break open. `power` stays
// shut until the engine runs. `price` opens it for money, and everything of
// the same `lot` with it.
const ways = [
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
  { id: 'drain-boiler', a: 'boiler', b: 'drain', at: -7.4, w: 2.2, h: 2.3, kind: 'gate', price: 1000 },
  { id: 'drain-press', a: 'drain', b: 'press', at: -7.4, w: 2.2, h: 2.2, kind: 'arch' },
  { id: 'ice-morgue', a: 'morgue', b: 'ice', at: 3.3, w: 1.5, h: 2.2, kind: 'iron', price: 750 },
  { id: 'ice-pack', a: 'ice', b: 'pack', at: 3.3, w: 1.5, h: 2.2, kind: 'iron' },
  { id: 'press-pack', a: 'press', b: 'pack', at: 40, w: 1.9, h: 2.3, kind: 'double' },
  { id: 'press-boil', a: 'press', b: 'boil', at: -9, w: 1.9, h: 2.3, kind: 'double' },
  { id: 'press-arch', a: 'press', b: 'boil', at: -3.2, w: 2.2, h: 2.6, kind: 'arch' },
  { id: 'press-kiln', a: 'kiln', b: 'press', at: 38.5, w: 1.5, h: 2.2, kind: 'iron', barred: 5 },
  { id: 'kiln-char', a: 'kiln', b: 'char', at: -15.6, w: 1.9, h: 2.3, kind: 'double' },
  { id: 'char-boil', a: 'char', b: 'boil', at: 56.5, w: 1.5, h: 2.2, kind: 'iron' },
  { id: 'boil-siding', a: 'boil', b: 'siding', at: 50, w: 1.9, h: 2.3, kind: 'double', barred: 5 },
  { id: 'pack-siding', a: 'pack', b: 'siding', at: 5, w: 2.6, h: 2.6, kind: 'arch' },
  { id: 'siding-pay', a: 'siding', b: 'pay', at: 49, w: 1.1, h: 2.1, kind: 'door' },
  { id: 'siding-lab', a: 'siding', b: 'lab', at: 59, w: 1.5, h: 2.2, kind: 'iron', price: 1250, lot: 'lab' },
  { id: 'pay-lab', a: 'pay', b: 'lab', at: 11.6, w: 1.1, h: 2.1, kind: 'door', price: 1250, lot: 'lab' },
]

// Breaches in the outer walls, where they come in. Room, side, middle.
const holes = [
  ['lift', 's', 2.75], ['office', 's', -11.6], ['south', 'w', 7], ['stores', 's', 11.6], ['north', 'w', -10.9], ['north', 'n', 10], ['morgue', 'e', 6.6], ['boiler', 'n', 16.6], ['chapel', 'n', -4.3], ['chapel', 'n', 4.3],
  ['press', 'w', -2.4], ['pack', 's', 37.5], ['pack', 's', 43.2], ['boil', 'e', -6.5], ['siding', 'e', 6.9], ['pay', 's', 48], ['lab', 's', 60.6], ['kiln', 'n', 39.4], ['kiln', 'n', 45.3], ['char', 'e', -15.8],
]

// Broken ceilings. Those who climb come through here.
const gaps = [
  ['ward', -8.5, -4.3], ['wash', 3.6, -7.6], ['theatre', 9.9, 3.5], ['east', 13.4, -1.4], ['south', -10.7, 6.9], ['north', -5.2, -10.9], ['boiler', 18.2, -2.6],
  ['drain', 30.4, -7.4], ['pack', 42, 7.2], ['char', 58.4, -15.2], ['kiln', 38.2, -15.2], ['pay', 52.6, 11.4],
]

// Furniture. kind, x, z, turn in degrees clockwise from above.
const props = [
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
    ['arms', 13.6, 11.6, 90], ['crate', 13.55, 12.9, 90], ['barrel', 4.85, 14.5], ['barrel', 5.6, 14.6], ['crate', 9.4, 14.7, 0], ['crate', 9.5, 14.68, 6, { y: 0.5, scale: 0.8 }],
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
    ['screen', -7.4, -7.35, 90], ['screen', -3.2, -6.7, 80], ['wheelchair', -2.6, -8.2, 130], ['bucket', -9.1, 0.9], ['crutch', -11.45, -0.7, 90],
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
      ['cot', -19.45, (-9 + 3.6 * i) + 1.15, 0], ['bucket', -15.8, (-9 + 3.6 * i) + 0.4],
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
  ...list('drain', [['rubble', 30.4, -7.4], ['body', 28, -6.5, 80], ['bucket', 33.4, -8.5], ['barrel', 27.5, -8.5]]),
  ...list('ice', [
    ['gurney', 26.4, 2.4, 92, { covered: true }], ['gurney', 29.4, 4.2, 88, { covered: true }], ['sheet', 28.2, 3, 90], ['sheet', 31.4, 3.5, 90], ['crate', 32.6, 2.25, 4], ['crate', 32.7, 2.25, 14, { y: 0.5, scale: 0.8 }],
    ['bucket', 24.1, 4.3], ['lantern', 31.2, 4.4, 0, { lit: true }],
  ]),
  ...list('press', [
    ['press', 40.1, -5, 0], ['press', 43.3, -10.8, 0], ['pillar', 37.2, -8.6], ['pillar', 43.2, -8.6], ['pillar', 37.2, -1.8], ['pillar', 43.2, -1.8], ['belt', 43.5, 1.02, 0], ['cart', 36, -10.9, 78], ['cart', 40.7, -10.9, 8],
    ['sacks', 35.4, 0.8, 0], ['hook', 40.2, -8.6, 20, { y: 6.25 }], ['hook', 38.7, -1.8, 70, { y: 6.25 }], ['bucket', 38.2, -3.2], ['body', 41.6, -1.2, 130], ['papers', 38.4, -7.4, 30], ['barrel', 45.5, -6.6], ['barrel', 45.4, -5.9], ['lantern', 38, 1.2, 0, { lit: true }],
  ]),
  ...list('pack', [
    ['table', 37.6, 6.8, 90], ['table', 39.4, 6.8, 90], ['table', 43.4, 5.2, 0], ['scale', 45.2, 9.9, 270], ['sacks', 35.4, 9.6, 90], ['sacks', 35.4, 7.6, 90], ['sacks', 40.4, 10.3, 0], ['sacks', 45.2, 7.9, 90], ['crate', 35, 5.5, 90], ['crate', 35, 5.5, 80, { y: 0.5, scale: 0.8 }],
    ['rubble', 42, 7.2], ['shelf', 36.4, 2.22, 0], ['shelf', 37.5, 2.22, 0], ['stool', 38.5, 5.4, 20], ['bucket', 41.8, 3.1], ['body', 38.6, 8.6, 95], ['lantern', 43.7, 5.2, 0, { y: 0.76, lit: false }],
  ]),
  ...list('boil', [
    ['pan', 50, -6.7, 0], ['pan', 55.4, -5.6, 0], ['bench2', 52.7, -11.6, 0], ['board', 48.8, -11.82, 0], ['pipes', 52.7, -6.2, 0], ['barrel', 58.55, -1.45], ['barrel', 58.5, -2.2], ['barrel', 57.8, -1.4], ['sacks', 54.4, -1.6, 0], ['bucket', 51.9, -4.6],
    ['cart', 47.6, -5.9, 5], ['body', 53, -3.4, 40], ['stool', 53.6, -10.8, 30], ['hook', 52.7, -8.4, 0, { y: 5.62 }],
  ]),
  ...list('siding', [
    ['wagon', 56.2, 3.5, 90], ['buffer', 51.2, 3.5, 90], ['sacks', 47.3, 0.1, 0], ['crate', 60.9, 7.95, 0], ['crate', 60.8, 7.95, 8, { y: 0.5, scale: 0.8 }], ['crate', 59.7, 0.05, 0], ['barrel', 61.5, 0.1], ['bench', 47.2, 8.15, 180], ['wheelchair', 48, 6.9, 150],
    ['bag', 54.6, 6.4, 30], ['bag', 57.2, 6, 80], ['lantern', 52.1, 6.1, 0, { lit: true }], ['body', 61, 5.2, 10], ['clock', 61.8, 1.6, 270],
  ]),
  ...list('pay', [
    ['counter', 49.7, 11.5, 0], ['safe', 53.6, 9.5, 270], ['index', 46.66, 9.7, 90], ['clock', 46.6, 13.4, 90], ['desk', 51.5, 13.7, 180], ['chair', 51.4, 12.8, 10], ['stove', 53.6, 13.9, 270], ['rubble', 52.6, 11.4], ['papers', 50.2, 12.6, 40], ['papers', 47.6, 12.2, 100],
    ['lantern', 50.9, 11.5, 0, { y: 1.12, lit: true }],
  ]),
  ...list('lab', [
    ['cabinet', 56.4, 9.08, 0], ['jars', 61.76, 10.4, 270], ['table', 58, 11.3, 0], ['stool', 57.6, 12.2, 10], ['shelf', 54.62, 13.5, 90], ['trolley', 60.6, 12.6, 20], ['sinks', 61.7, 12.9, 270, { short: true }], ['lantern', 57.5, 11.3, 0, { y: 0.76, lit: false }], ['papers', 58.5, 11.3, 20, { y: 0.76 }],
  ]),
  ...list('kiln', [
    ['kiln', 42.6, -15.7, 0], ['lime', 47.6, -17.6, 0], ['coal', 37.4, -17.7], ['cart', 47.2, -13.5, 82], ['barrel', 49.5, -18.5], ['barrel', 49.5, -17.7], ['sacks', 49, -13.1, 0], ['rubble', 38.2, -15.2], ['bucket', 40.2, -14.1], ['body', 46.3, -15.4, 260], ['arms', 36.4, -13.4, 90],
  ]),
  ...list('char', [
    ['filter', 52.2, -18.2, 0], ['filter', 53.9, -18.2, 0], ['filter', 55.6, -18.2, 0], ['filter', 57.3, -18.2, 0], ['bones', 60.5, -13.5, 0], ['bones', 52.6, -13.5, 184], ['sacks', 61.2, -18, 90], ['rubble', 58.4, -15.2], ['bucket', 55, -16.7], ['stool', 59.2, -17.9, 40], ['lantern', 58.9, -18.4, 0, { lit: false }],
  ]),
]

// Things worth opening. Most of them are furniture that stands there anyway.
const spots = [
  ['lift', -3.72, 9.75, 'drawer'], ['lift', -2.75, 11.5, 'drawer'], ['south', -11.7, 5.7, 'cupboard'], ['office', -8.2, 12.1, 'drawer'],
  ['office', -4.65, 10.7, 'drawer'], ['office', -6.9, 14.74, 'cupboard'], ['stores', 6.6, 11, 'shelf'], ['stores', 10.8, 11, 'shelf'],
  ['stores', 7.1, 13, 'shelf'], ['stores', 13.6, 12.9, 'crate'], ['ward', -11.3, -6.75, 'drawer'], ['ward', -11.3, 1.1, 'drawer'],
  ['ward', 0.32, -2.75, 'drawer'], ['ward', -3.1, 4.4, 'drawer'], ['theatre', 3.2, -1.32, 'cupboard'], ['theatre', 8.6, -1.34, 'cupboard'],
  ['theatre', 4.55, 1.3, 'drawer'], ['wash', 3.1, -8.5, 'basket'], ['wash', 5, -2.3, 'cupboard'], ['east', 12.32, -6.6, 'cupboard'],
  ['north', -3.2, -12.12, 'drawer'], ['north', 3.4, -12.12, 'drawer'], ['north', 12, -12.1, 'drawer'], ['morgue', 16.35, -0.12, 'drawer'],
  ['morgue', 15.62, 4.8, 'shelf'], ['boiler', 21, -12.02, 'drawer'], ['boiler', 16, -1.4, 'crate'], ['chapel', 4.9, -18.6, 'cupboard'],
  ['press', 45.4, -6.2, 'crate'], ['press', 35.4, 0.8, 'basket'], ['pack', 37, 2.22, 'shelf'], ['pack', 35, 5.5, 'crate'], ['pack', 45.2, 9.9, 'drawer'], ['boil', 52.7, -11.6, 'drawer'], ['boil', 58.3, -1.7, 'crate'],
  ['siding', 60.9, 7.95, 'crate'], ['siding', 59.7, 0.05, 'crate'], ['pay', 53.6, 9.5, 'cupboard'], ['pay', 51.5, 13.7, 'drawer'], ['pay', 46.66, 9.7, 'drawer'], ['lab', 56.4, 9.08, 'cupboard'], ['lab', 54.62, 13.5, 'shelf'],
  ['kiln', 36.4, -13.4, 'crate'], ['kiln', 49.5, -18.1, 'crate'], ['char', 61.2, -18, 'basket'], ['char', 57.3, -18.2, 'cupboard'],
]

// What can be had for money. Room, x, z, turn, and then the thing and its price.
const lockers = [
  ['lift', 3.77, 12.95, 270, 'berthier', 600], ['stores', 13.77, 10.2, 270, 'trenchgun', 900], ['ward', -8.4, 4.77, 180, 'mp18', 1300], ['morgue', 18.4, -0.37, 0, 'chauchat', 1500],
  ['press', 34.63, -4.95, 90, 'trenchgun', 900], ['siding', 55.6, -0.37, 0, 'lewis', 2600], ['pay', 46.63, 11.6, 90, 'mauser', 1000],
]
const tonics = [['office', -8.9, 14.84, 180, 'ration', 1500], ['wash', 7, -8.84, 0, 'march', 1200], ['theatre', 9.2, 4.84, 180, 'iron', 2000], ['pack', 43.7, 2.16, 0, 'steady', 1500]]
const hatches = [['north', 6.2, -12.24, 0], ['ward', -4.4, -8.84, 0], ['boiler', 15.56, -2.9, 90], ['kiln', 44.6, -12.56, 180], ['pay', 51.7, 8.96, 0]]
const phones = [['lift', -3.94, 14.9, 90], ['east', 12.06, -0.7, 90], ['press', 36.6, -11.94, 0], ['siding', 46.46, 7.3, 90]]

// Lamps on the mains: 0 dead, 1 burning, 2 failing. The last one is the height
// of the bulb, where it does not follow from the ceiling.
const lamps = [

  ['lift', -2, 12.4, 1], ['lift', 2.2, 12.4, 0], ['south', -12.4, 7, 0], ['south', -7.2, 7, 2], ['south', 0, 7, 1], ['south', 6, 7, 0], ['south', 12, 7, 1],
  ['west', -13.5, 2.6, 1], ['west', -13.5, -2, 0], ['west', -13.5, -6.6, 2], ['east', 13.5, 3, 0], ['east', 13.5, -4.6, 1], ['north', -12.6, -10.9, 0], ['north', -7.6, -10.9, 1],
  ['north', 0, -10.9, 2], ['north', 7, -10.9, 1], ['north', 12.6, -10.9, 0], ['office', -9.2, 12, 0], ['stores', 8.7, 12, 2], ['ward', -8.4, 1.4, 0], ['ward', -8.4, -5.6, 2],
  ['ward', -2.4, 1.4, 1], ['ward', -2.4, -5.6, 0], ['theatre', 6, 0.9, 1, 2.45, 'operating'], ['wash', 4, -5.5, 0], ['wash', 8.4, -5.5, 2], ['morgue', 19.2, 4.2, 2], ['morgue', 19.2, 0.8, 0],
  ['boiler', 18.4, -9.6, 1], ['boiler', 22.4, -7, 1], ['boiler', 18.4, -4, 0],
  ['drain', 28, -7.4, 0], ['drain', 32.6, -7.4, 2], ['ice', 25, 3.3, 1], ['ice', 30, 3.3, 0], ['press', 39.4, -9.6, 1, 4.6], ['press', 40, -1.6, 2, 4.6], ['pack', 38, 5, 1], ['pack', 42.6, 8.6, 0], ['boil', 52.8, -9.4, 1, 4.4], ['boil', 52.8, -3, 0, 4.4],
  ['siding', 50, 6.8, 2, 3.9], ['siding', 58.6, 6.8, 1, 3.9], ['pay', 49.6, 10.2, 1], ['lab', 57.8, 11.6, 1], ['kiln', 40, -13.6, 2, 3.6], ['kiln', 46.4, -15.8, 0, 3.6], ['char', 55, -15.4, 1], ['char', 60, -16.6, 0],
]

export const mill = {
  id: 'mill', name: 'The mill cellar',
  // What stands under the name before you go down.
  about: [
    'Eighty-one volunteers walked down there. Somebody nailed the drains shut and sent the lift key up without them.',
    'Find three fuses, start the engine, call the lift. The Bureau pays for every one you put down, and everything worth having down there has a slot in it.',
  ],
  rooms, ways, holes, gaps, props, spots, lockers, tonics, hatches, phones, lamps,
  shaft: { id: 'shaft', room: 'lift', x0: -1.3, x1: 1.3, z0: 16, z1: 18.7, h: 3 },
  start: { x: 0, z: 14.4, yaw: 0 },
  // Where the picture behind the first page is taken.
  seat: { x: -12.2, z: 7.25, yaw: 1.3 },
  tracks: [{ room: 'siding', x0: 46.4, x1: 62, z: 3.5 }],
  // Where the moon stands, seen from the ground.
  moon: [-0.42, 0.84, 0.34, 2],
  // The whole of what has to be done, in the words of this place.
  goal: {
    lacks: ['It needs three fuses', 'It needs two more fuses', 'It needs one more fuse'], start: 'Start the engine', stop: 'Stop the machine', call: 'Call the lift', go: 'Go up',
    find: 'Find three fuses for the engine', some: 'Fuses {n} of 3', ready: 'Start the engine in the boiler room', then: 'Call the lift', either: 'Call the lift. Or stop the machine in the chapel',
    coming: 'The lift comes in {n} s. Hold on.', here: 'The lift is here. Get out.',
    found: ['A fuse. Two more.', 'A fuse. One more.', 'The third fuse. The engine is in the boiler room.'], started: 'It runs. The gates are open, and everything in the house has heard it.', called: 'It is on its way down. So are they.', arrived: 'The lift is here.',
    out: 'The gate shuts below you. The note goes on.', done: 'The machine is off and the lift goes up. Nobody comes after you.',
  },
  engine: { room: 'boiler', x: 18.6, z: -7.15 },
  machine: { room: 'chapel', x: 0, z: -19 },
  cage: { room: 'lift', x: 0, z: 16.2 },
  tuner: { room: 'lab', x: 57.2, z: 13.98, turn: 180, price: 3000 },
  // Where the rope of the hatch may be on the first night.
  first: [0, 1, 2],
  // One fuse in a room of each of these.
  fuses: [['ward', 'wash', 'theatre'], ['stores', 'north', 'east', 'morgue'], ['press', 'pack', 'boil', 'siding', 'pay', 'kiln', 'char']],
}
