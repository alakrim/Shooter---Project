const { go } = require('./kit.cjs')
const hold = "view.hands.group.visible = false"
const still = (u, sec) => `const x = u.x, z = u.z, w = u.yaw; g.pass(${sec}, () => { u.x = x; u.z = z; u.yaw = w; u.cd = 9; p.hp = 100; p.x = -6; p.z = 7; ${hold} })`
const steps = [go("clean(); quiet(); s.time = 5; s.dead.length = 0; look(-6, 7, 1.57, -0.12); g.pass(0.6)")]
// Shot where it hurts, then a look at it.
const shoot = (kind, gun, pitch, yaw, d, seed, times = 1) => steps.push(
  go(`s.dead.length = 0; p.guns[1] = { id: '${gun}', ammo: 6, spare: 9 }; p.slot = 1; p.load = 0; look(-6, 7, 1.57, -0.12); const u = put('${kind}', p.x + ${d}, p.z, -Math.PI / 2, { seed: ${seed}, hp: 900 }); u.limb = { head: 60, armL: 60, armR: 60, legL: 60, legR: 60 }; ${still('u', 1.2)}`),
  go(`const u = s.dead[0], a = Object.fromEntries(s.anatomy(u).map((q) => [q[0], q[1]])), t = a['${pitch}'] ?? a.chest; c.yaw = Math.atan2(t[0] - p.x, p.z - t[2]); c.pitch = Math.atan2(t[1] - 1.62, Math.hypot(t[0] - p.x, t[2] - p.z)); for (let i = 0; i < ${times}; i++) { g.pass(0.02); c.fire = true; g.pass(0.03); c.fire = false; ${still('u', 0.5).replaceAll('const ', 'var ')}; p.cd = 0 } return [u.gone, u.hp, u.state, Object.keys(a).join()]`),
  50, 'pic')
if (process.env.SET === 'a') { shoot('walker', 'berthier', 'chest', 0, 1.7, 0.77, 2); shoot('walker', 'berthier', 'armR', 0, 1.7, 0.77, 2); shoot('runner', 'trenchgun', 'head', 0, 1.7, 0.5); shoot('dodger', 'berthier', 'chest', 0, 1.7, 0.4, 2) }
else { shoot('walker', 'trenchgun', 'legL', 0, 2.0, 0.3, 2); shoot('runner', 'berthier', 'armL', 0, 1.8, 0.4, 2); shoot('stoker', 'lewis', 'chest', 0, 2.4, 0.4, 5) }
module.exports = { w: 840, h: 480, scale: 1.5, steps }
