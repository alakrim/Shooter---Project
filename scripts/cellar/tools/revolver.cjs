const { go } = require('./kit.cjs')
// at rest, aiming, and through a reload
const still = "s.dead.length = 0; "
module.exports = { w: 1200, h: 560, scale: 1.5, steps: [
  go("clean(); quiet(); s.dead.length = 0; s.time = 5; look(-1.6, 12.2, -1.57, -0.02); g.pass(1.2)"), 300, 'pic',
  go("s.p.guns[0].ammo = 1; s.p.load = 2.4; g.pass(2.4 * 0.24)"), 200, 'pic',
  go("g.pass(2.4 * 0.07)"), 100, 'pic',
  go("g.pass(2.4 * 0.29)"), 100, 'pic',
] }
