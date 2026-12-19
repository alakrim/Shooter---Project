import { cover } from './navigation.js'
// Positional wire format. Send input only upstream, health and hits belong to the host.
export const fields = [
  'x',
  'z',
  'yaw',
  'hp',
  'walking',
  'cycle',
  'crouch',
  'death',
  'ammo',
  'load',
  'suppression',
  'aid',
  'cd',
  'kills',
  'smoke',
  'recoil',
  'moveYaw',
]
export function snapshot(s) {
  const round = (n) => (typeof n === 'number' ? Math.round(n * 1000) / 1000 : n)
  return {
    tick: s.tick,
    alive: s.alive,
    score: s.score,
    flags: s.flags,
    winner: s.winner,
    impact: s.impact,
    dust: s.dust,
    screens: s.screens,
    destroyed: s.destroyed,
    units: s.units.map((u) => fields.map((k) => round(u[k]))),
  }
}
export function receive(s, { units, ...rest }) {
  if (rest.destroyed.length !== s.destroyed.length)
    s.obstacles = cover.filter((c) => !rest.destroyed.includes(c.id))
  for (const key of ['tick', 'alive', 'score', 'flags', 'winner', 'impact', 'dust', 'screens', 'destroyed'])
    s[key] = rest[key]
  units.forEach((v, i) => fields.forEach((key, j) => (s.units[i][key] = v[j])))
}
