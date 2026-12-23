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
  'frag',
  'recoil',
  'moveYaw',
  'jam',
  'heat',
  'overheat',
  'sprinting',
  'stamina',
  'exhausted',
  'notice',
  'heed',
  'stab',
]
export const flagNames = 'ABCDH'
export function snapshot(s) {
  const round = (n) => (typeof n === 'number' ? Math.round(n * 1000) / 1000 : n)
  return {
    tick: s.tick,
    // Reveal the enemy plan only in the final debrief.
    operation: s.winner === -1 ? undefined : [s.command.index, s.command.reserve],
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
    // Orders are shared at join. Only the current destination and the
    // number of outstanding turns can change. Red routes stay private.
    routes: s.units.slice(0, s.counts[0]).map((u) => [u.order ? flagNames.indexOf(u.order) : -1, u.waypoints.length]),
    teams: s.teams?.filter((q) => !q.side).map((q) => [q.job, q.phase]),
    units: s.units.map((u) => fields.map((k) => round(u[k]))),
  }
}
export function receive(s, { units, ...rest }) {
  if (rest.operation) {
    s.command.index = rest.operation[0]
    s.command.reserve = rest.operation[1]
  }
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
  const ours = s.teams?.filter((q) => !q.side) ?? []
  rest.teams?.forEach(([job, phase], i) => ours[i] && Object.assign(ours[i], { job, phase }))
  rest.routes.forEach(([flag, left], i) => {
    const u = s.units[i]
    u.order = flagNames[flag]
    if (u.waypoints.length > left) u.waypoints.splice(0, u.waypoints.length - left)
  })
  units.forEach((v, i) => fields.forEach((key, j) => (s.units[i][key] = v[j])))
}
