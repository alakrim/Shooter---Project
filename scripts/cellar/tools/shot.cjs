const { go } = require('./kit.cjs')
// What the gun does after a shot. SET=trenchgun,berthier
const at = { trenchgun: [0.03, 0.2, 0.3, 0.42, 0.55, 0.75], berthier: [0.03, 0.32, 0.45, 0.6, 0.75, 0.95], mp18: [0.02, 0.05, 0.1], chauchat: [0.03, 0.1, 0.2], lewis: [0.02, 0.06, 0.12] }
const steps = [go("clean(); quiet(); s.dead.length = 0; s.time = 5; look(-1.6, 12.2, -1.57, -0.06); g.pass(0.5)"), 100]
for (const id of (process.env.SET ?? 'trenchgun,berthier').split(',')) {
  steps.push(go(`p.guns[1] = { id: '${id}', ammo: 5, spare: 90 }; p.slot = 1; p.swap = 0; p.load = 0; g.pass(1.4)`))
  steps.push(go("c.fire = true; g.pass(0.02); c.fire = false"))
  let t = 0
  for (const q of at[id]) { steps.push(go(`g.pass(${(q - t).toFixed(3)})`), 60, 'pic'); t = q }
  steps.push(go("p.slot = 0; p.load = 0; g.pass(0.4)"))
}
module.exports = { w: 800, h: 450, scale: 1.25, steps }
