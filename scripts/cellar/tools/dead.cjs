const { go } = require('./kit.cjs')
// Whole bodies in the corridor, front, back. SET=runner,dodger
const steps = [go("clean(); quiet(); s.time = 5; look(-6, 7, 1.57, -0.25); g.pass(0.6)")]
for (const kind of (process.env.SET ?? 'walker,runner').split(',')) {
  for (const turn of [0, 3.14]) steps.push(go(`s.dead.length = 0; const u = put('${kind}', p.x + ${kind === 'stoker' ? 2.9 : 2.3}, p.z, -Math.PI / 2 + ${turn}, { seed: ${turn ? 0.13 : 0.77} }); const x = u.x, z = u.z; g.pass(1.1, () => { u.x = x; u.z = z; u.vx = u.vz = 0; u.yaw = -Math.PI / 2 + ${turn}; u.cd = 9; u.state = 'hunt'; p.hp = 100; p.x = -6; p.z = 7; view.hands.group.visible = false })`), 50, 'pic')
}
module.exports = { w: 840, h: 480, scale: 1.5, steps }
