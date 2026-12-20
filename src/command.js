import { opposing, distance, move, clamp, walkable } from './navigation.js'

// Spawn indices refer to the five marks on the orders map. Each row gives
// rifle, assault, MG, marksman and reserve orders, in that order.
export const operations = [
  {
    name: 'Quarry envelopment',
    priority: 'ABC',
    teams: [
      [1, 'B', [-7, -18]],
      [3, 'A', [-60, -12], [-59, 6]],
      [4, 'A', [-42, -13]],
      [2, 'B', [21, -11]],
      [0, 'C'],
    ],
  },
  {
    name: 'Mill defence',
    priority: 'CBA',
    teams: [
      [1, 'B', [7, -19]],
      [0, 'C', [54, -14]],
      [2, 'C', [48, -5]],
      [3, 'A', [-52, -10]],
      [4, 'A'],
    ],
  },
  {
    name: 'Relay assault',
    priority: 'BCA',
    teams: [
      [0, 'C', [46, -18]],
      [1, 'B', [-8, -13], [-8, 2]],
      [2, 'B', [27, -15]],
      [4, 'A', [-42, -9]],
      [3, 'A'],
    ],
  },
  {
    name: 'Double flank',
    priority: 'ACB',
    teams: [
      [3, 'A', [-54, -17]],
      [0, 'C', [60, -9], [58, 1]],
      [4, 'A', [-39, -13]],
      [2, 'C', [37, -15]],
      [1, 'B'],
    ],
  },
  {
    name: 'Eastern hook',
    priority: 'CAB',
    teams: [
      [4, 'A', [-40, -15]],
      [2, 'C', [35, -14], [35, 0]],
      [0, 'C', [49, -12]],
      [3, 'A', [-56, -8]],
      [1, 'B'],
    ],
  },
]
export function opening(rng) {
  const index = Math.floor(rng() * operations.length)
  const posts = opposing()
  const orders = operations[index].teams.map(([i, flag, ...via], role) => {
    const p = { ...posts[i], flag, via: via.map(([x, z]) => ({ x, z })) }
    if (role === 4) p.via = [{ x: clamp(p.x, -42, 42), z: -19 }]
    if (role >= 2) p.tactic = 'Hold'
    return p
  })
  return { orders, index, reserve: -1, screen: false, relief: 0 }
}

// Squad decisions use public flag ownership and friendly casualties. No
// access to opposing deployments, hidden locations or weapon targets.
export function command(s) {
  const cmd = s.command,
    priority = operations[cmd.index].priority
  const red = s.units.filter((u) => u.side === 1 && u.hp && u.kind !== 'risen')
  const held = s.flags.filter((f) => f.owner === 1)
  const field = s.flags.filter((f) => f.owner !== 1)
  if (!field.length || !red.length) return
  function send(team, flag) {
    team.forEach((u, i) => {
      u.tactic = 'Advance'
      u.order = flag.name
      u.waypoints.length = u.path.length = 0
      u.gx = flag.x + ((i % 5) - (Math.min(5, team.length) - 1) / 2) * 1.62
      u.gz = flag.z - 1 - (i % 2) * 1.33 - (i >= 5 ? 2.45 : 0)
      u.committed = true
    })
  }
  if (cmd.reserve === -1) {
    const pressured = s.flags.some((f) => f.meter > 0.1) || red.length < s.counts[1] - (s.risen ?? 0)
    if (!pressured && s.tick < 720) return
    const reserve = red.filter((u) => u.role === 4)
    if (!reserve.length) return
    function urgency(f) {
      const infantry = red.filter((u) => u.order === f.name && u.role < 2).length
      return (
        (f.meter > 0 ? 16 : 0) +
        (infantry === 0 ? 8 : 0) -
        priority.indexOf(f.name) * 5 -
        distance(f, reserve[0]) * 0.35
      )
    }
    const target = field.sort((a, b) => urgency(b) - urgency(a))[0]
    cmd.reserve = s.flags.indexOf(target)
    send(reserve, target)
    return
  }
  if (s.tick < 1080 || s.tick < cmd.relief + 360) return
  // If a line collapses, bring its nearest uncommitted gun team forward.
  // Leave one soldier behind at a secured position when strength permits.
  for (const name of priority) {
    const f = field.find((f) => f.name === name)
    if (!f || red.some((u) => u.order === name && u.tactic !== 'Hold')) continue
    const anchors = red.filter((u) => u.tactic === 'Hold' && !u.committed && (u.role === 2 || u.role === 3))
    if (!anchors.length) return
    const first = anchors.sort((a, b) => distance(a, f) - distance(b, f))[0]
    const squad = anchors.filter((u) => u.role === first.role)
    if (squad.length >= 3) squad.pop()
    send(squad, f)
    cmd.relief = s.tick
    return
  }
  if (held.length === 1 && s.tick >= 1350) {
    const guards = red.filter((u) => !u.committed && u.order === held[0].name && u.role < 2)
    if (guards.length < 2) return
    const target = field.sort((a, b) => distance(a, held[0]) - distance(b, held[0]))[0]
    send(guards.slice(1), target)
    cmd.relief = s.tick
  }
}

// A short bound to the sheltered face of a nearby obstacle. No global
// search or path rebuild for cover a soldier cannot reach directly.
export function shelter(u, target, obstacles) {
  let best = 5.5,
    site
  for (const c of obstacles) {
    if (Math.abs(c.x - u.x) > 7 || Math.abs(c.z - u.z) > 7) continue
    const point = {
      x: clamp(u.x, c.x - c.w * 0.42, c.x + c.w * 0.42),
      z: clamp(u.z, c.z - c.d * 0.42, c.z + c.d * 0.42),
    }
    if (c.w >= c.d) point.z = c.z + Math.sign(c.z - target.z) * (c.d / 2 + 0.63)
    else point.x = c.x + Math.sign(c.x - target.x) * (c.w / 2 + 0.63)
    move(point, 0, 0, obstacles)
    const cost = distance(u, point)
    if (cost < best && !walkable(target, point, [c]) && walkable(u, point, obstacles)) {
      best = cost
      site = point
    }
  }
  return site
}
