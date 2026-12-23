// The chalk quarry under Black Ridge. The French hold the south of it, the
// Germans the north, and between their two walls there is a strip that both
// sides have closed. See ../plan.js for the units.
const list = (room, rows) => rows.map(([kind, x, z, turn = 0, more]) => ({ kind, room, x, z, turn, ...more }))

// `open` is a shaft up to the sky, and where it ends. `sets` are the places
// along a gallery where pit props carry the roof.
const rooms = [
  { id: 'well', name: 'The well', at: 'at the foot of the well', x0: -4, x1: 4, z0: 12, z1: 19, h: 5, skin: 'chalk', open: [-1.3, 1.3, 14.3, 16.9, 13] },
  { id: 'gal0', name: 'French gallery', at: 'in the French gallery', x0: -14, x1: 6, z0: 0, z1: 11.6, h: 3.5, skin: 'chalk' },
  { id: 'kitchen', name: 'Kitchen', at: 'in the kitchen', x0: -14, x1: -4.4, z0: 12, z1: 18, h: 3, skin: 'chalk' },
  { id: 'aid', name: 'Aid post', at: 'in the aid post', x0: 4.4, x1: 13, z0: 12, z1: 18, h: 3, skin: 'chalk' },
  { id: 'bunks', name: 'The bunks', at: 'at the bunks', x0: 6.4, x1: 19, z0: 0, z1: 11.6, h: 3.2, skin: 'chalk' },
  { id: 'chapel', name: 'Soldiers’ chapel', at: 'in the soldiers’ chapel', x0: 19.4, x1: 28, z0: 0, z1: 10.6, h: 4.8, skin: 'chalk' },
  { id: 'road', name: 'Cart road', at: 'on the cart road', x0: -24, x1: -14.4, z0: 0, z1: 17, h: 3.9, skin: 'chalk' },
  { id: 'strip', name: 'Between the walls', at: 'between the walls', x0: -20, x1: 24, z0: -4, z1: -0.4, h: 2.8, skin: 'chalk', sets: ['x', -18.6, -14.9, -11.4, -7.6, -4.2, -0.4, 1.7, 7, 10.4, 12.7, 16, 18.4, 22.9] },
  { id: 'gal1', name: 'German gallery', at: 'in the German gallery', x0: -12, x1: 8, z0: -16.4, z1: -4.4, h: 3.7, skin: 'chalk' },
  { id: 'post', name: 'Command post', at: 'in the command post', x0: -22, x1: -12.4, z0: -11.4, z1: -4.4, h: 2.9, skin: 'lined' },
  { id: 'dorm', name: 'Dormitory', at: 'in the dormitory', x0: -22, x1: -12.4, z0: -20, z1: -11.8, h: 3, skin: 'lined' },
  { id: 'gen', name: 'Generator room', at: 'in the generator room', x0: 8.4, x1: 17, z0: -11.4, z1: -4.4, h: 3.4, skin: 'chalk' },
  { id: 'mag', name: 'Magazine', at: 'in the magazine', x0: 17.4, x1: 26, z0: -11.4, z1: -4.4, h: 3, skin: 'chalk' },
  { id: 'count', name: 'Counting room', at: 'in the counting room', x0: 8.4, x1: 17, z0: -19.4, z1: -11.8, h: 2.8, skin: 'office' },
  { id: 'deep', name: 'The deep gallery', at: 'in the deep gallery', x0: -6, x1: 6, z0: -27, z1: -16.8, h: 4.6, skin: 'chalk' },
]

// See mill.js.
const ways = [
  { id: 'well-gal0', a: 'gal0', b: 'well', at: 0, w: 3, h: 2.7, kind: 'arch' },
  { id: 'well-kitchen', a: 'kitchen', b: 'well', at: 15, w: 1.1, h: 2.1, kind: 'door' },
  { id: 'well-aid', a: 'well', b: 'aid', at: 15, w: 1.5, h: 2.2, kind: 'arch' },
  { id: 'gal0-kitchen', a: 'gal0', b: 'kitchen', at: -10.2, w: 1.7, h: 2.3, kind: 'arch' },
  { id: 'gal0-bunks', a: 'gal0', b: 'bunks', at: 2.8, w: 2.6, h: 2.6, kind: 'arch' },
  { id: 'gal0-bunks2', a: 'gal0', b: 'bunks', at: 9.2, w: 1.5, h: 2.2, kind: 'arch' },
  { id: 'gal0-road', a: 'road', b: 'gal0', at: 6, w: 2.8, h: 2.7, kind: 'arch' },
  { id: 'bunks-aid', a: 'bunks', b: 'aid', at: 9.7, w: 1.1, h: 2.1, kind: 'door' },
  { id: 'bunks-chapel', a: 'bunks', b: 'chapel', at: 6, w: 2, h: 2.4, kind: 'arch' },
  // Our wall.
  { id: 'strip-road', a: 'strip', b: 'road', at: -16.8, w: 2.2, h: 2.2, kind: 'heap', barred: 7 },
  { id: 'strip-gal0', a: 'strip', b: 'gal0', at: 3.2, w: 1.9, h: 2.2, kind: 'heap', barred: 6 },
  { id: 'strip-bunks', a: 'strip', b: 'bunks', at: 14.2, w: 1.1, h: 2.1, kind: 'iron', barred: 5 },
  { id: 'strip-chapel', a: 'strip', b: 'chapel', at: 21.4, w: 1.1, h: 2.1, kind: 'iron', barred: 5 },
  // Theirs.
  { id: 'strip-gal1', a: 'gal1', b: 'strip', at: -6, w: 2.2, h: 2.3, kind: 'gate', price: 1000, lot: 'north' },
  { id: 'strip-gal1b', a: 'gal1', b: 'strip', at: 4.6, w: 1.5, h: 2.2, kind: 'iron', price: 1000, lot: 'north' },
  { id: 'strip-mag', a: 'mag', b: 'strip', at: 20, w: 2.2, h: 2.2, kind: 'gate', price: 1000, lot: 'north' },
  { id: 'gal1-post', a: 'post', b: 'gal1', at: -8, w: 1.1, h: 2.1, kind: 'door' },
  { id: 'gal1-dorm', a: 'dorm', b: 'gal1', at: -14, w: 1.6, h: 2.2, kind: 'arch' },
  { id: 'post-dorm', a: 'dorm', b: 'post', at: -17, w: 1.1, h: 2.1, kind: 'door' },
  { id: 'gal1-gen', a: 'gal1', b: 'gen', at: -7, w: 1.5, h: 2.2, kind: 'iron' },
  { id: 'gen-mag', a: 'gen', b: 'mag', at: -8, w: 1.5, h: 2.2, kind: 'iron', barred: 4 },
  { id: 'gal1-count', a: 'gal1', b: 'count', at: -14.2, w: 1.1, h: 2.1, kind: 'door', price: 1500, lot: 'count' },
  { id: 'gen-count', a: 'count', b: 'gen', at: 15.2, w: 1.1, h: 2.1, kind: 'door', price: 1500, lot: 'count' },
  { id: 'gal1-deep', a: 'deep', b: 'gal1', at: 0, w: 2.4, h: 2.6, kind: 'gate', price: 1250 },
]

const holes = [
  ['well', 's', 2.4], ['kitchen', 's', -11.6], ['aid', 'e', 14.8], ['bunks', 's', 16.6], ['chapel', 'e', 1.7], ['chapel', 's', 21.2], ['road', 'w', 4.4], ['road', 'w', 12], ['road', 'n', -22.4],
  ['strip', 'w', -2.2], ['strip', 'e', -2.2], ['gal1', 'n', -9.6], ['post', 'w', -8], ['dorm', 'w', -16.2], ['dorm', 'n', -14.8], ['mag', 'e', -7], ['mag', 'n', 22.6], ['count', 'n', 12.6],
  ['deep', 'n', -3.7], ['deep', 'n', 3.7], ['deep', 'w', -20.4], ['deep', 'e', -23],
]
const gaps = [
  ['gal0', -7.1, 5.9], ['gal0', 4.8, 10.6], ['kitchen', -7.4, 13.2], ['bunks', 12.6, 9.2], ['road', -16.2, 8.2], ['chapel', 23, 8.8],
  ['strip', -9.6, -2.2], ['strip', 9.6, -2.2], ['gal1', -5.2, -12.6], ['gal1', 6.7, -10.2], ['gen', 10.2, -9.2], ['dorm', -19.4, -15.8], ['deep', 0, -21.4],
]

// Chalk left standing: room, x from and to, z from and to.
const pillars = [
  ['gal0', -11.6, -8.7, 2.3, 5], ['gal0', -5.6, -2.5, 2.4, 5.1], ['gal0', 0.5, 3.5, 2.2, 5], ['gal0', -12.1, -9.3, 7, 9.5], ['gal0', -6.2, -3.4, 6.9, 9.6], ['gal0', 2, 4.2, 6.9, 9.2],
  ['bunks', 11.6, 13.8, 4.3, 7.2], ['road', -17.3, -15.9, 10.4, 12.8],
  ['gal1', -9.8, -7, -14, -11.4], ['gal1', 1.6, 4.8, -14, -11.2], ['gal1', -10, -7.6, -9.3, -6.7], ['gal1', -3.6, -0.6, -9.2, -6.6], ['gal1', 2.6, 5.4, -9, -6.6],
  ['deep', -4, -2.8, -23.6, -22.4], ['deep', 2.8, 4, -23.6, -22.4], ['deep', -4, -2.8, -20, -18.8], ['deep', 2.8, 4, -20, -18.8],
]

const props = [
  ...list('well', [
    ['bucket', 0.5, 15.1, 40], ['coil', -0.35, 15.75, 0], ['crate', -3.4, 18.6, 0], ['crate', -2.4, 18.62, 6], ['crate', -3.3, 18.6, 12, { y: 0.5, scale: 0.8 }], ['lantern', -2.45, 18.6, 0, { y: 0.5, lit: true }],
    ['bench', 3.72, 17.2, 270], ['barrel', 3.6, 12.5], ['barrel', 3.55, 13.25], ['papers', 1.4, 17.6, 30], ['plunger', -3.45, 13.1, 90], ['bag', 2.2, 18.2, 30],
  ]),
  ...list('gal0', [
    ['bags', -1.45, 2.75, 0], ['bags', 5.35, 5.6, 90], ['wire', 1.9, 1.35, 8], ['wire', -12.9, 1.6, 95], ['table', 0.5, 8.3, 90], ['stool', -0.4, 7.9, 20], ['stool', 1.3, 8.9, 70], ['lantern', 0.5, 8.7, 0, { y: 0.76, lit: true }],
    ['stove', -13.6, 8.9, 90], ['bench', -13.7, 10.4, 90], ['wheelchair', -7.4, 1.5, 300], ['crate', -8.3, 11.3, 180], ['crate', -7.3, 11.32, 174], ['crate', -7.9, 11.3, 186, { y: 0.5, scale: 0.8 }], ['arms', -3.9, 0.4, 0], ['rubble', -7.1, 5.9], ['rubble', 4.8, 10.6],
    ['body', -7.4, 9.9, 170], ['body', 1.6, 10.7, 100], ['papers', -2.2, 6.6, 50], ['bucket', -5.9, 10.2],
    ['relief1', -4.8, 9.6, 0], ['relief0', 2, 2.2, 180], ['relief0', -10.2, 5, 0], ['candles', -4.0, 10.0, 0, { lit: true }],
  ]),
  ...list('kitchen', [
    ['copper', -13.3, 14.6], ['stove', -13.6, 13, 90], ['table', -9.2, 15.4, 0], ['bench', -9.3, 16.35, 180], ['bench', -9, 14.5, 0], ['barrel', -4.85, 17.5], ['barrel', -5.6, 17.55], ['barrel', -5.2, 16.75], ['shelf', -5.6, 12.25, 0], ['shelf', -4.68, 13.3, 270],
    ['sacks', -12.9, 16.9, 90], ['basket', -7.0, 17.6, 0], ['lantern', -8.7, 15.4, 0, { y: 0.76, lit: true }], ['bucket', -12.5, 14.1], ['rubble', -7.4, 13.2], ['body', -11.2, 17.2, 88],
  ]),
  ...list('aid', [
    ['cabinet', 12.7, 13, 270], ['bed', 11.55, 16.9, 180, { dead: true }], ['bed', 9.35, 16.9, 180], ['stand', 10.45, 17.7, 180], ['gurney', 5.6, 17, 2, { covered: true }], ['slab', 7.4, 14.2, 90], ['trolley', 7.1, 13.1, 4], ['wheelchair', 5.4, 13.1, 140],
    ['screen', 8.7, 13.9, 88], ['bucket', 8.5, 15.8], ['lantern', 12.6, 13.2, 0, { y: 1.02, lit: true }], ['bag', 12.6, 17.5, 10], ['stool', 6.1, 14.1, 30],
  ]),
  ...list('bunks', [
    ['bunk', 7.95, 1.1, 0], ['bunk', 8.95, 1.1, 0], ['bunk', 11.1, 1.1, 0], ['bunk', 12.1, 1.1, 0], ['bunk', 17.4, 1.1, 0], ['bunk', 11.05, 5.7, 0], ['bunk', 14.4, 5.7, 0], ['bunk', 13.4, 10.5, 180], ['bunk', 15, 10.5, 180], ['bunk', 18.4, 9.6, 180],
    ['stove', 6.76, 5.2, 90], ['table', 9.1, 6.4, 90], ['stool', 8.2, 6.8, 10], ['arms', 18.6, 3.9, 270], ['stand', 10.1, 0.35, 0], ['rubble', 12.6, 9.2], ['body', 16.4, 4.2, 40], ['body', 11.2, 7.9, 100], ['papers', 9.8, 4.2, 70], ['lantern', 9.1, 5.9, 0, { y: 0.76, lit: false }], ['bucket', 6.9, 7.9],
  ]),
  ...list('chapel', [
    ['altar', 27.3, 5.4, 270], ['relief2', 28, 5.4, 270], ['relief1', 24.2, 0, 0], ['relief3', 25, 10.6, 180], ['relief3', 26.2, 0, 0], ['pew', 23, 3.4, 90], ['pew', 23, 7.2, 94], ['pew', 24.6, 3.3, 88], ['pew', 24.6, 7.3, 90],
    ['candles', 27.2, 4.7, 0, { y: 1, lit: true }], ['candles', 27.2, 6.1, 0, { y: 1, lit: true }], ['candles', 27.3, 7.7, 40, { lit: true }], ['body', 25.9, 6.8, 95], ['body', 21, 2.6, 30], ['bust', 27.5, 9.9, 230], ['rubble', 23, 8.8],
  ]),
  ...list('road', [
    ['cart', -19.3, 9.4, 2], ['cart', -22.8, 2.4, 96], ['crate', -23.6, 7.2, 90], ['crate', -23.6, 8.2, 84], ['crate', -23.6, 7.6, 95, { y: 0.5, scale: 0.8 }], ['bags', -16.2, 1.5, 0], ['wire', -21.9, 14.1, 20], ['barrel', -14.8, 16.5], ['barrel', -15.5, 16.55],
    ['sacks', -23.2, 10, 90], ['lantern', -23.6, 8.4, 0, { y: 0.5, lit: true }], ['body', -17.2, 14.9, 60], ['body', -20.8, 3.4, 200], ['bucket', -17.6, 3.9], ['rubble', -16.2, 8.2], ['rubble', -21.6, 16.2], ['rubble', -16.9, 16.1],
  ]),
  ...list('strip', [
    ['bags', -13.1, -2.95, 90], ['bags', -2.4, -1.45, 90], ['bags', 8.4, -2.95, 90], ['bags', 17.2, -1.45, 90], ['wire', -10, -1.1, 4], ['wire', 0.9, -3.4, 0], ['wire', 10.8, -3.3, 176], ['body', -7.9, -3.4, 95], ['body', -4.1, -1.1, 80], ['body', 10.2, -1, 100],
    ['body', 18.8, -3, 20], ['rubble', -9.6, -2.2], ['rubble', 9.6, -2.2], ['bucket', 15.8, -3.6], ['wheelchair', 14, -2.6, 80], ['papers', 6, -1.2, 10],
  ]),
  ...list('gal1', [
    ['table', -4.4, -10.6, 0], ['stool', -4.9, -9.8, 20], ['stool', -3.6, -11.4, 60], ['stove', 7.6, -11.6, 270], ['bench', 0.6, -4.7, 180], ['crate', -11.6, -5.4, 90], ['crate', -11.6, -6.4, 94], ['barrel', 7.55, -5], ['wire', -3.3, -5.4, 4], ['shells', -11.4, -9.6, 90],
    ['relief0', 3.2, -14, 180], ['relief1', -8.4, -11.4, 0], ['rubble', -5.2, -12.6], ['rubble', 6.7, -10.2], ['body', -1.9, -12.9, 120], ['body', -6.2, -8, 180], ['wheelchair', -0.6, -10.6, 200], ['body', 6.4, -15.4, 80], ['papers', -5.6, -15.4, 20], ['bucket', 1.2, -10.1], ['arms', 5.6, -16.1, 0],
  ]),
  ...list('post', [
    ['table', -17.2, -7.8, 0], ['chair', -17.6, -8.6, 10], ['chair', -16.6, -7, 170], ['desk', -20.7, -4.9, 180], ['chair', -20.6, -5.8, 5], ['index', -12.7, -10.4, 270], ['clock', -14.3, -11.2, 0], ['stove', -12.75, -5.4, 270], ['shelf', -19, -11.18, 0], ['shelf', -20, -11.18, 0],
    ['bust', -21.6, -10.9, 130], ['lantern', -20.2, -4.95, 0, { y: 0.78, lit: false }], ['papers', -17, -7.8, 20, { y: 0.76 }], ['papers', -18.4, -5.9, 60], ['rocker', -21.2, -6.6, 80],
  ]),
  ...list('dorm', [
    ['bunk', -21.4, -18.9, 0], ['bunk', -19.6, -18.9, 0], ['bunk', -17.8, -18.9, 0], ['bunk', -21.4, -12.9, 180], ['bunk', -19.4, -12.9, 180], ['stove', -12.75, -17.4, 270], ['table', -16.4, -16.2, 90], ['bench', -15.4, -16.2, 270], ['stand', -18.7, -19.7, 0],
    ['body', -14.4, -13.4, 160], ['rubble', -19.4, -15.8], ['papers', -17.4, -14.6, 10], ['bucket', -13, -18.9], ['chair', -14.8, -12.2, 180],
  ]),
  ...list('gen', [
    ['engine', 12.4, -7.9, 0], ['board', 12.2, -11.22, 0], ['barrel', 8.8, -10.9], ['barrel', 9.5, -10.95], ['bench2', 11, -4.8, 180], ['crate', 16.6, -5.2, 90], ['bucket', 14.4, -8.8], ['rubble', 10.2, -9.2], ['stool', 13.6, -5.4, 10], ['body', 14.9, -9.4, 170],
  ]),
  ...list('mag', [
    ['shells', 18.6, -10.9, 0], ['shells', 20.2, -10.95, 0], ['shells', 24.6, -10.9, 0], ['shells', 25.5, -9.6, 270], ['crate', 25.5, -5.2, 90], ['crate', 24.6, -4.75, 180], ['crate', 24.7, -4.8, 170, { y: 0.5, scale: 0.8 }], ['arms', 17.8, -5.6, 90], ['shells', 21.6, -8.2, 90],
    ['barrel', 25.6, -8.3], ['body', 23.4, -7.2, 30],
  ]),
  ...list('count', [
    ['coins', 10.7, -17, 0], ['coins', 13.5, -17, 0], ['coins', 10.7, -14.8, 0], ['coins', 13.5, -14.8, 0], ['desk', 15.6, -18.6, 0], ['chair', 15.6, -17.9, 180], ['safe', 9, -18.9, 0], ['index', 8.66, -16.6, 90], ['clock', 16.8, -16, 270], ['lantern', 16.1, -18.6, 0, { y: 0.78, lit: true }],
    ['papers', 15.2, -18.5, 4, { y: 0.78 }],
  ]),
  ...list('deep', [
    ['machine', 0, -26.3, 0], ['chair', -1.3, -23.4, 176], ['chair', -0.45, -23.5, 182], ['chair', 0.45, -23.4, 178], ['chair', 1.3, -23.5, 184], ['chair', -1.3, -22.3, 180], ['chair', 0.5, -22.3, 172], ['chair', 1.35, -22.4, 186],
    ['candles', -2.3, -25.4, 0, { lit: true }], ['candles', 2.3, -25.4, 60, { lit: true }], ['geophone', -5.3, -25.8, 40], ['geophone', 5.2, -19.4, 200], ['table', 5.5, -25.6, 90], ['body', -0.5, -24.5, 180], ['body', 1.9, -21, 40], ['body', -5, -18.3, 100], ['rubble', 0, -21.4], ['papers', 1, -18.6, 30], ['wire', -4.8, -17.5, 6],
    ['relief3', -6, -22.8, 90], ['relief3', 6, -21.4, 270],
  ]),
]

const spots = [
  ['well', -2.9, 18.6, 'crate'], ['well', 3.6, 12.9, 'crate'], ['gal0', -7.8, 11.3, 'crate'], ['gal0', -3.9, 0.4, 'crate'], ['gal0', 0.5, 8.1, 'drawer'], ['kitchen', -5.6, 12.25, 'shelf'], ['kitchen', -4.68, 13.3, 'shelf'], ['kitchen', -7, 17.6, 'basket'], ['kitchen', -12.9, 16.9, 'basket'],
  ['aid', 12.7, 13, 'cupboard'], ['aid', 10.45, 17.7, 'drawer'], ['aid', 7.1, 13.1, 'drawer'], ['bunks', 18.6, 3.9, 'crate'], ['bunks', 9.1, 6.4, 'drawer'], ['bunks', 10.1, 0.35, 'drawer'], ['chapel', 27.3, 5.4, 'cupboard'], ['chapel', 27.5, 9.9, 'shelf'],
  ['road', -23.6, 7.7, 'crate'], ['road', -23.2, 10, 'basket'], ['road', -15.1, 16.5, 'crate'], ['gal1', -4.4, -10.6, 'drawer'], ['gal1', -11.6, -5.9, 'crate'], ['gal1', 5.6, -16.1, 'crate'], ['post', -20.7, -4.9, 'drawer'], ['post', -12.7, -10.4, 'drawer'], ['post', -19.5, -11.18, 'shelf'], ['post', -17.2, -7.8, 'drawer'],
  ['dorm', -18.7, -19.7, 'drawer'], ['dorm', -16.4, -16.2, 'drawer'], ['gen', 11, -4.8, 'drawer'], ['gen', 16.6, -5.2, 'crate'], ['gen', 9.1, -10.9, 'crate'], ['mag', 25, -5, 'crate'], ['mag', 17.8, -5.6, 'crate'], ['mag', 25.6, -8.3, 'crate'], ['count', 15.6, -18.6, 'drawer'], ['count', 8.66, -16.6, 'drawer'], ['deep', 5.5, -25.6, 'drawer'],
]

const lockers = [
  ['well', -3.77, 16.9, 90, 'berthier', 600], ['bunks', 18.77, 1.9, 270, 'trenchgun', 900], ['road', -23.77, 5.9, 90, 'mauser', 1000], ['strip', -0.9, -3.77, 0, 'mp18', 1300], ['gal1', 7.77, -9.1, 270, 'trenchgun', 900], ['dorm', -13.4, -19.77, 0, 'chauchat', 1500], ['mag', 23, -4.63, 180, 'lewis', 2600],
]
const tonics = [['kitchen', -9.2, 17.84, 180, 'ration', 1500], ['aid', 7.6, 17.84, 180, 'iron', 2000], ['chapel', 20, 0.16, 0, 'steady', 1500], ['post', -15.6, -11.24, 0, 'march', 1200]]
const hatches = [['gal0', 5.84, 7.1, 270], ['bunks', 6.56, 6.95, 90], ['strip', 12.6, -3.84, 0], ['gal1', -4.8, -16.24, 0], ['mag', 17.56, -10, 90]]
const phones = [['well', 3.94, 13.7, 270], ['road', -14.46, 13.6, 270], ['gal1', -11.94, -11.2, 90], ['gen', 14.6, -4.46, 180]]

const lamps = [
  ['gal1', -5.4, -10.2, 1], ['gal1', 5.9, -10.2, 1], ['gal1', -11, -15.2, 0], ['gal1', 0.4, -15.2, 1], ['post', -17.2, -7.8, 1], ['dorm', -16.4, -14.6, 0], ['dorm', -20, -16, 1], ['gen', 10.4, -6.2, 1], ['gen', 14.8, -7.2, 1], ['mag', 21.4, -6.4, 1], ['count', 12, -15.9, 1], ['count', 15.6, -17.4, 1],
  ['strip', -6, -2.2, 1], ['strip', 4.6, -2.2, 0], ['strip', 20, -2.2, 0], ['deep', 0, -18.2, 0],
]

export const quarry = {
  id: 'quarry', name: 'The chalk quarry',
  about: [
    'For two winters both armies lived in it, with a wall each and four metres between them. Then they put wire on the walls, on the inside.',
    'They let you down the well on a rope, and the rope came after you. Find three charges and blow the cart road open.',
  ],
  rooms, ways, holes, gaps, pillars, props, spots, lockers, tonics, hatches, phones, lamps,
  // The cart road, and what fell on it.
  shaft: { id: 'shaft', room: 'road', x0: -20.6, x1: -18, z0: 17, z1: 19.7, h: 3 },
  fall: true,
  start: { x: 0, z: 17.8, yaw: 0 },
  seat: { x: -7.4, z: 11, yaw: 0.62 },
  tracks: [{ room: 'road', x: -19.3, z0: 0.5, z1: 17 }],
  // From the charges to where you push.
  cable: [[-18.6, 16.7], [-15.2, 13.2], [-14.7, 7], [-12.6, 6.1], [-8.4, 6.2], [-6.7, 10.2], [-1.2, 10.8], [-1.1, 12.8], [-3.3, 13.1]],
  moon: [-0.1, 0.99, 0.08, 2.4],
  // It has a current of its own, until the road goes up.
  current: true,
  engine: { room: 'road', x: -19.3, z: 16.2 },
  machine: { room: 'deep', x: 0, z: -25.4 },
  cage: { room: 'road', x: -19.3, z: 16.2 },
  call: { room: 'well', x: -3.45, z: 13.1 },
  tuner: { room: 'count', x: 16.6, z: -13.5, turn: 270, price: 3000 },
  // Where everything you have paid ends up.
  till: { room: 'count', x: 12.1, z: -16.8 },
  first: [0, 1],
  fuses: [['kitchen', 'aid', 'bunks'], ['chapel', 'road'], ['gal1', 'post', 'dorm', 'gen', 'mag']],
  goal: {
    lacks: ['It takes three charges', 'It takes two more charges', 'It takes one more charge'], start: 'Lay the charges', stop: 'Stop the machine', call: 'Push the plunger', go: 'Climb out',
    find: 'Find three charges for the rockfall', some: 'Charges {n} of 3', ready: 'Lay the charges at the rockfall on the cart road', then: 'Push the plunger at the foot of the well', either: 'Push the plunger at the well. Or stop the machine in the deep gallery',
    coming: 'The dust settles in {n} s. Hold on.', here: 'The cart road is open. Get out.',
    found: ['A charge. Two more.', 'A charge. One more.', 'The third charge. The rockfall is on the cart road.'], started: 'They are laid. The wire runs back to the well.', called: 'The road is down, and so are the lamps. All of them heard it.', arrived: 'The dust has settled. There is air coming in.',
    out: 'You climb out over the stones. Behind you somebody goes on counting.', done: 'It is only a quarry now. You climb out, and nobody comes after you.',
  },
  by: { walker: 'One of them got you. He was wearing your badge.', stoker: 'The big one had been waiting behind the wall.' },
}
