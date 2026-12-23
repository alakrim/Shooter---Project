const { go } = require('./kit.cjs')
const steps = [go("clean(); quiet(); s.dead.length = 0; s.time = 5; look(-1.6, 12.2, -1.57, -0.06); g.pass(0.5)"), 60]
const key = (code, down) => `for (const t of [window, document]) t.dispatchEvent(new KeyboardEvent('${down ? 'keydown' : 'keyup'}', { code: '${code}' }))`
for (const id of process.env.SET.split(',')) {
  steps.push(go(`p.guns[1] = { id: '${id}', ammo: 5, spare: 90 }; p.slot = 1; p.swap = 0; p.load = 0; look(-1.6, 12.2, -1.57, -0.06); g.pass(1); p.swing = 0.62`))
  for (const t of [0.06, 0.05, 0.05, 0.05, 0.06, 0.08]) steps.push(go(`g.pass(${t})`), 50, 'pic')

}
module.exports = { w: 800, h: 450, scale: 1, steps }
