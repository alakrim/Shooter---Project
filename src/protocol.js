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
    units: s.units.map((u) => fields.map((k) => round(u[k]))),
  }
}
export function receive(s, { units, ...rest }) {
  Object.assign(s, rest)
  units.forEach((v, i) => fields.forEach((key, j) => (s.units[i][key] = v[j])))
}
