const { go } = require('./kit.cjs')
// Every loading, moment by moment. SET=trenchgun,berthier
const at = { trenchgun: [0.3, 0.57, 0.68, 0.77, 0.9, 1.2], berthier: [0.3, 0.52, 1.0, 1.25, 1.55, 1.95], mp18: [0.42, 0.7, 0.95, 1.5, 1.8, 2.3], chauchat: [0.45, 0.85, 1.1, 1.8, 2.2, 2.9], lewis: [0.5, 0.85, 1.2, 2.1, 2.6, 3.4] }
const steps = [go("clean(); quiet(); s.dead.length = 0; s.time = 5; look(-1.6, 12.2, -1.57, -0.06); g.pass(0.5)"), 100]
for (const id of (process.env.SET ?? 'trenchgun,berthier').split(',')) {
  const load = { trenchgun: .52, berthier: 2.5, mp18: 2.7, chauchat: 3.4, lewis: 4.2 }[id]
  steps.push(go(`p.guns[1] = { id: '${id}', ammo: 0, spare: 90 }; p.slot = 1; p.swap = 0; p.load = 0; g.pass(1.4); p.load = ${load}`))
  let t = 0
  for (const q of at[id]) { steps.push(go(`g.pass(${(q - t).toFixed(3)})`), 60, 'pic'); t = q }
  steps.push(go("p.slot = 0; p.load = 0; g.pass(0.4)"))
}
module.exports = { w: 800, h: 450, scale: 1.25, steps }
