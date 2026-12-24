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
  'cd',
  'kills',
  'smoke',
  'frag',
  'recoil',
  'moveYaw',
  'jam',
  'overheat',
  'sprinting',
  'stamina',
  'exhausted',
  'notice',
  'heed',
  'stab',
]
export function snapshot(s) {
  const round = (n) => (typeof n === 'number' ? Math.round(n * 1000) / 1000 : n)
  return {
    tick: s.tick,
    mode: s.mode,
    size: s.size,
    alive: s.alive,
    score: s.score,
    flags: s.flags,
    winner: s.winner,
    impact: s.impact,
    dust: s.dust,
    screens: s.screens,
    grenades: s.grenades,
    destroyed: s.destroyed,
    // Orders are shared at join. Only the number of turns left on the way can
    // change. Red routes stay private.
    turns: s.units.slice(0, s.counts[0]).map((u) => u.waypoints.length),
    teams: s.teams.filter((q) => !q.side).map((q) => [q.job, q.phase]),
    units: s.units.map((u) => fields.map((k) => round(u[k]))),
  }
}
export function receive(s, { units, ...rest }) {
  if (rest.destroyed.length !== s.destroyed.length)
    s.obstacles = cover.filter((c) => !rest.destroyed.includes(c.id))
  for (const key of [
    'tick',
    'alive',
    'score',
    'flags',
    'winner',
    'impact',
    'dust',
    'screens',
    'grenades',
    'destroyed',
  ])
    s[key] = rest[key]
  const ours = s.teams.filter((q) => !q.side)
  rest.teams.forEach(([job, phase], i) => ours[i] && Object.assign(ours[i], { job, phase }))
  rest.turns.forEach((left, i) => {
    const { waypoints } = s.units[i]
    if (waypoints.length > left) waypoints.splice(0, waypoints.length - left)
  })
  units.forEach((v, i) => fields.forEach((key, j) => (s.units[i][key] = v[j])))
}
