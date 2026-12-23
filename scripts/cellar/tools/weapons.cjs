const { go } = require('./kit.cjs')
// Each weapon at the hip and at the eye.
const guns = ['trenchgun', 'berthier', 'mp18', 'chauchat', 'lewis']
const steps = [go("clean(); quiet(); s.dead.length = 0; s.time = 5; look(-1.6, 12.2, -1.57, -0.02); g.pass(0.8)"), 200, 'pic', go("c.aim = true; g.pass(0.7)"), 100, 'pic', go("c.aim = false")]
for (const id of guns) steps.push(go(`p.guns[1] = { id: '${id}', ammo: 5, spare: 20 }; p.slot = 1; p.swap = 0; g.pass(1.6)`), 200, 'pic', go("c.aim = true; g.pass(0.7)"), 100, 'pic', go("c.aim = false; p.slot = 0; g.pass(0.2)"))
module.exports = { w: 900, h: 420, scale: 1.5, steps }
