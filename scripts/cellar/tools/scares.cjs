const { go } = require('./kit.cjs')
const A = [
  // The lamp fails; when it is back he stands there and points.
  go("clean(); quiet(); s.time = 5; s.dead.length = 0; s.round = 2; look(-9, 7, 1.57, 0.02); g.pass(0.6); s.p.dark = 1.7; s.out = 1.7; s.fear.act = { kind: 'dark', t: 0 }; g.pass(1.0)"), 50, 'pic',
  go("g.pass(0.78); return [s.nine?.state, s.p.dark]"), 50, 'pic', go("g.pass(0.35); return s.nine?.state"), 50, 'pic', go("g.pass(0.8); return [s.nine?.state ?? 'gone', s.p.dark]"), 50, 'pic',
  // A face behind the boards.
  go("s.nine = null; s.fear.act = null; s.p.dark = 0; s.dead.length = 0; const H = s.holes.findIndex((v, i) => v.boards > 1); return [H, s.holes.map((h) => h.boards).join()]"),
  go("look(2.2, 13.4, Math.PI - 0.1, -0.02); s.holes[0].boards = 3; g.pass(0.7); return Math.round(p.x*10)/10 + ' ' + Math.round(p.z*10)/10"), 50, 'pic',
]
const B = [
  // Something above.
  go("clean(); quiet(); s.time = 5; s.dead.length = 0; look(-9, 7, 1.57, 0.5); g.pass(0.6); s.fear.act = { kind: 'above', t: 0, x: p.x + 0.4, z: p.z, dx: 1, dz: 0, at: 0, n: 3 }; g.pass(1.0)"), 50, 'pic',
  // A door that falls shut, one that opens.
  go("s.fear.act = null; look(-8, 7.2, 0, 0); g.pass(0.5); const w = s.doors[9]; return JSON.stringify([w.open, w.barred, w.swing])"),
  go("look(-13.5, 1, -1.57, 0); s.fear.act = { kind: 'cell', t: 0, id: 17, left: 6, at: 0 }; g.pass(0.9); return s.doors[17].locked"), 50, 'pic',
  // The wheelchair that comes to you.
  go("s.fear.act = null; const q = s.chairs[0]; look(q.x - Math.sin(q.turn) * -2.6, q.z + Math.cos(q.turn) * 2.6, 0, -0.2); c.yaw = Math.atan2(q.x - p.x, p.z - q.z); g.pass(0.5); q.vx = (p.x - q.x) * 0.45; q.vz = (p.z - q.z) * 0.45; g.pass(0.5); return JSON.stringify([q, p.x, p.z])"), 50, 'pic',
  go("g.pass(0.9)"), 50, 'pic',
]
module.exports = { w: 840, h: 400, scale: 1.5, steps: process.env.SET === 'a' ? A : B }
