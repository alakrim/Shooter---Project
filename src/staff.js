// How a squad takes a post and how a garrison keeps one, for both sides, and
// how the enemy commander decides between the two. battle.js moves the single
// man; this file tells him where the squad is in its task.
import { door, doors, garrisonPosts, homePost, outpost, outpostCount, raidPost, reach, turned, way, wayCount } from './bases.js'
import { clamp, cover, distance, move, objectives } from './navigation.js'

// --- what there is to hold ---------------------------------------------------
// Every place that can be fought over has four ways in, places to stand and a
// pole in the middle. The two posts are laid out by hand. For the quarry, the
// relay and the mill the same is read from the walls that are there.
const strongpoints = new Map()
export function strongpoint(name, side = 1) {
  const key = name + side
  if (strongpoints.has(key)) return strongpoints.get(key)
  let v
  if (name === homePost.name || name === raidPost.name) {
    const at = name === homePost.name ? homePost : raidPost
    v = { ...at, reach, ways: doors.map((_, i) => door(at.side, i)), posts: garrisonPosts(at.side), inner: insides.map(([dx, dz]) => ({ x: at.x + (at.side ? -dx : dx), z: at.z + (at.side ? -dz : dz) })) }
  } else {
    const at = objectives.find((o) => o.name === name)
    v = { ...at, side, reach: 7, ways: compass(at, side), posts: lookouts(at, side), inner: ring(at) }
  }
  strongpoints.set(key, v)
  return v
}
// Places inside the ring that are out of the line of a door.
const insides = [
  [0.4, -2.6],
  [-3.3, -0.6],
  [1.7, 3.3],
  [-1.3, 1.9],
  [4.3, 0.8],
  [-1.2, -2.6],
  [-4.4, 2.2],
  [2.1, -2.6],
  [3.4, 3.2],
  [-5, -1.2],
]
function compass(at, side) {
  const s = side ? 1 : -1 // where the attacker comes from
  return [
    ['front', 0, s],
    ['west side', -1, 0.25 * s],
    ['east side', 1, 0.25 * s],
    ['back', 0.3, -s],
  ].map(([name, dx, dz], i) => {
    const l = Math.hypot(dx, dz)
    const put = (r) => {
      const p = { x: at.x + (dx / l) * r, z: at.z + (dz / l) * r }
      move(p, 0, 0)
      return p
    }
    return { i, name, at: put(8), out: put(15), in: put(4.5) }
  })
}
function ring(at) {
  return Array.from({ length: 10 }, (_, i) => {
    const a = i * 2.4,
      p = { x: at.x + Math.sin(a) * (2 + (i % 4)), z: at.z + Math.cos(a) * (2 + (i % 4)) }
    move(p, 0, 0)
    return p
  })
}
// Behind every wall near the site there is a place to look over or round it.
function lookouts(at, side) {
  const found = []
  for (const c of cover) {
    const d = distance(c, at)
    if (d > 14 || d < 1.5) continue
    const out = Math.atan2(c.x - at.x, at.z - c.z),
      low = c.h < 1.6
    const wide = c.w >= c.d
    const spots = low
      ? [-0.28, 0.28].map((t) => (wide ? { x: c.x + t * c.w, z: c.z - Math.sign(c.z - at.z || 1) * (c.d / 2 + 0.63) } : { x: c.x - Math.sign(c.x - at.x || 1) * (c.w / 2 + 0.63), z: c.z + t * c.d }))
      : [-1, 1].map((t) => (wide ? { x: c.x + t * (c.w / 2 + 0.7), z: c.z - Math.sign(c.z - at.z || 1) * 0.5 } : { x: c.x - Math.sign(c.x - at.x || 1) * 0.5, z: c.z + t * (c.d / 2 + 0.7) }))
    for (const p of spots) {
      const q = { ...p }
      move(q, 0, 0)
      if (distance(p, q) > 0.05 || found.some((f) => distance(f, p) < 1.7)) continue
      // Most of them face the way the enemy has to come.
      const front = side ? Math.PI : 0,
        turn = Math.abs(Math.atan2(Math.sin(out - front), Math.cos(out - front)))
      const way = turn < 0.8 ? 0 : turn > 2.4 ? 3 : Math.sin(out) < 0 ? 1 : 2
      found.push({ x: p.x, z: p.z, yaw: out, door: way, parapet: low, turn })
    }
  }
  found.sort((a, b) => a.turn - b.turn)
  // One for each side in turn, so a small garrison still looks all round.
  const byWay = [0, 1, 2, 3].map((w) => found.filter((f) => f.door === w)),
    out = []
  for (let i = 0; out.length < found.length; i++) for (const w of [0, 2, 0, 1, 3]) if (byWay[w].length) out.push(byWay[w].shift())
  return out.map((p, i) => ({ ...p, i }))
}

// --- the enemy's plans -------------------------------------------------------
const attack = (way, how, late = 0) => ({ job: 'attack', way, how, late })
const feint = (late = 0) => ({ job: 'feint', way: 0, how: 'steady', late })
const watch = (place) => ({ job: 'watch', place })
const guard = { job: 'guard' },
  reserve = { job: 'reserve' },
  patrol = { job: 'patrol' }
// In order: rifles, raiders, guns, marksmen, reserve.
export const schemes = [
  { name: 'Pincers', about: 'came down two saps at once', teams: [attack(2, 'steady', 14), attack(1, 'quiet'), guard, watch(0), reserve] },
  { name: 'A noise in the middle', about: 'made a noise in the middle and sent the raiders round the west', teams: [feint(6), attack(3, 'quiet'), watch(0), guard, reserve] },
  { name: 'One hard blow', about: 'put three squads down the western sap', teams: [attack(1, 'steady', 16), attack(1, 'fast', 24), guard, watch(1), attack(1, 'steady', 26)] },
  { name: 'Let them come', about: 'waited behind the wire for us to come', counter: 120, teams: [watch(0), patrol, guard, watch(1), reserve] },
  { name: 'The long way round', about: 'sent the raiders the long way round the east', teams: [watch(1), attack(4, 'quiet'), guard, watch(0), attack(2, 'steady', 40)] },
  { name: 'Both flanks', about: 'came round both flanks', teams: [attack(4, 'steady'), attack(3, 'quiet'), guard, reserve, watch(1)] },
]
// The same for a side that only has a post to keep, and for one that only
// has a post to take.
const keepers = [
  { name: 'Garrison', about: 'kept to their post and sent a patrol along the wire', teams: [watch(1), patrol, guard, watch(0), reserve] },
  { name: 'Close watch', about: 'kept everyone close to the flag', teams: [guard, patrol, guard, watch(0), reserve] },
  { name: 'Forward pickets', about: 'put most of their men out in front', teams: [watch(1), watch(2), guard, watch(0), reserve] },
]
const waves = [
  { name: 'Wave after wave', about: 'came in waves', teams: [attack(0, 'steady'), attack(1, 'steady', 42), attack(0, 'steady', 6), attack(2, 'steady', 60), attack(2, 'fast', 84)] },
  { name: 'Quiet first', about: 'sent the raiders ahead in the dark', teams: [attack(2, 'steady', 38), attack(3, 'quiet'), attack(0, 'steady', 46), attack(1, 'steady', 40), attack(4, 'steady', 70)] },
  { name: 'All round', about: 'came from every side', teams: [attack(1, 'steady', 10), attack(4, 'quiet'), attack(0, 'steady', 34), attack(2, 'steady', 22), attack(3, 'steady', 16)] },
]
// Attackers form up behind their own lane, everybody else at his post.
export function scheme(rng, mode) {
  const roll = rng()
  const list = mode === 'hold' ? waves : mode === 'bases' ? schemes : keepers
  const index = Math.floor(roll * list.length)
  // Nobody lies beside the same lane two nights running.
  const beds = Array.from({ length: outpostCount }, (_, i) => ({ i, r: rng() })).sort((a, b) => a.r - b.r).map((v) => v.i)
  const orders = list[index].teams.map((model, role) => {
    const task = model.job === 'watch' ? { ...model, place: beds[model.place] } : model
    if (task.job !== 'attack' && task.job !== 'feint') return { x: [0, 14, 9, -12, 9][role], z: -40, tactic: 'Hold', task }
    const lane = way(1, task.way).points[0]
    return { x: clamp(lane.x + (role - 2) * 1.5, -60, 60), z: -31 - (role % 2) * 3, flag: homePost.name, via: [], wait: task.late, task }
  })
  return { orders, index, reserve: -1, screen: false, relief: 0, scheme: list[index] }
}
// A handful of men is not cut into five. Fewer squads, the ones that matter
// first: one to attack, one at the flag, then the rest of the plan.
export function crews(orders, count) {
  const k = clamp(Math.round(count / 4), Math.min(2, count), 5)
  if (k === 5) return orders
  const weight = ({ task }) => ({ attack: 2 + (task.late ?? 0) / 100, guard: 1.5, watch: 4, patrol: 3, feint: 5, reserve: 6 })[task.job]
  const sorted = [...orders].sort((a, b) => weight(a) - weight(b))
  const first = sorted.findIndex((o) => o.task.job === 'attack')
  if (first > 0) sorted.unshift(...sorted.splice(first, 1))
  return sorted.slice(0, k)
}

// --- before the whistle ------------------------------------------------------
const flagOf = (site, owner) => ({ name: site.name, site: site.site, x: site.x, z: site.z, reach: site.reach, side: owner, owner, meter: owner ? -1 : 1, held: [0, 0], alarm: 0, contested: false, inside: 0 })
export function brief(s, mode, place) {
  s.mode = mode
  s.quiet = true
  s.signal = [0, 0]
  s.fallen = [[], []]
  const theirs = strongpoint(place ?? raidPost.name, 1),
    ours = strongpoint(place ?? homePost.name, 0)
  s.flags = [...(mode === 'bases' || mode === 'hold' ? [flagOf(ours, 0)] : []), ...(mode === 'hold' ? [] : [flagOf(theirs, 1)])]
  s.teams = []
  const squads = new Map()
  for (const u of s.units) {
    const key = u.side * 100 + u.squad
    if (!squads.has(key)) squads.set(key, [])
    squads.get(key).push(u)
  }
  for (const men of squads.values()) s.teams.push(team(s, men))
  // Places in a post are handed out one squad after the other: the guns
  // first, whoever is told to wait at the flag last.
  for (const f of s.flags) {
    const taken = new Set()
    const place = strongpoint(f.name, f.side)
    for (const q of s.teams.filter((q) => q.side === f.side && q.job !== 'attack').sort((a, b) => rankOf(a) - rankOf(b))) garrison(s, q, place, taken)
  }
}
const rankOf = (q) => ({ guard: 0, hold: 1, reserve: 2 })[q.job] ?? 3
const alive = (s, q) => q.men.map((id) => s.units[id]).filter((u) => u.hp > 0)
const flagFor = (s, side) => s.flags.find((f) => f.side !== side)
const flagAt = (s, side) => s.flags.find((f) => f.side === side)

function team(s, men) {
  const u0 = men[0],
    side = u0.side,
    plan = u0.plan ?? {},
    task = plan.task
  const goal = flagFor(s, side)
  const attacks = task ? task.job === 'attack' : !!goal && plan.flag === goal.name
  const q = {
    side,
    k: u0.squad,
    men: men.map((u) => u.id),
    start: men.length,
    job: attacks && goal ? 'attack' : task ? (task.job === 'attack' ? 'reserve' : task.job) : 'hold',
    how: task?.how ?? plan.how ?? 'steady',
    signal: plan.wait === -1,
    phase: 'hold',
    since: 0,
    blown: false,
    task,
  }
  if (q.job === 'attack') route(s, q, men, plan)
  else if (q.job === 'feint') {
    // Down in the shell holes in the middle, making a lot of noise.
    q.phase = 'feint'
    const at = { x: side ? -4 : 4, z: side ? -3 : 3 }
    men.forEach((u, i) => {
      u.gx = at.x + (i - (men.length - 1) / 2) * 3.4
      u.gz = at.z + (i % 2) * (side ? -2 : 2)
      move({ x: u.gx, z: u.gz }, 0, 0, s.obstacles)
      const lane = way(side, 0).points[0]
      u.waypoints = [{ x: lane.x + ((i % 3) - 1) * 0.7, z: lane.z }]
      u.tactic = 'Advance'
      u.precise = false
      u.locked = true
    })
  }
  else if (q.job === 'watch') {
    const at = s.mode === 'take' ? picket(s.flags[0], task.place) : outpost(side, task.place)
    men.forEach((u, i) => station(s, u, at.x + (i - (men.length - 1) / 2) * 2.3, at.z))
  } else if (q.job === 'patrol') {
    const f = s.flags[0]
    q.beat = s.mode === 'take' ? [-1, 1].map((k) => ({ x: clamp(f.x + k * 17, -65, 65), z: f.z - 9 })) : [-1, 1].map((k) => ({ x: (side ? 9 : -9) + k * 27, z: side ? -33 : 33 }))
    if (s.rng() < 0.5) q.beat.reverse()
    q.phase = 'patrol'
    men.forEach((u, i) => station(s, u, q.beat[0].x + (i % 2) * 1.4, q.beat[0].z - (side ? 1 : -1) * i * 1.3))
  }
  // The reserve does not sit on the flag. It lies in the second trench, a
  // short run away, and comes when the bell rings.
  else if (q.job === 'reserve') {
    q.apart = true
    const at = s.mode === 'take' ? { x: clamp(s.flags[0].x, -50, 50), z: s.flags[0].z - 25 } : turned(side, { x: s.rng() < 0.5 ? -20 : 4, z: 31.6 })
    men.forEach((u, i) => station(s, u, at.x + (i - (men.length - 1) / 2) * 1.8, at.z - (i % 2) * (side ? 1 : -1)))
  }
  return q
}
// Pickets lie a stone's throw out from the place they watch over.
function picket(f, i) {
  const a = [-0.6, 0.6, -1.35, 1.35, -2.1, 2.1][i % 6]
  return { x: clamp(f.x + Math.sin(a) * 18, -66, 66), z: f.z + Math.cos(a) * 18 }
}
// Put a man somewhere before the battle and tell him to stay there.
function station(s, u, x, z) {
  u.x = x
  u.z = z
  move(u, 0, 0, s.obstacles)
  u.gx = u.x
  u.gz = u.z
  u.tactic = 'Hold'
  u.locked = true
  u.waypoints = []
}
// A route is a list of places everyone passes, ending where they gather.
function route(s, q, men, plan) {
  const goal = flagFor(s, q.side),
    site = strongpoint(goal.name, goal.side)
  let points
  if (q.task) {
    const w = way(q.side, q.task.way)
    const home = goal.name === homePost.name || goal.name === raidPost.name
    points = home ? w.points : w.points.slice(0, 1)
    q.door = home ? site.ways[w.door] : nearest(site, points.at(-1))
  } else {
    points = (plan.via ?? []).map((p) => ({ x: p.x, z: p.z }))
    q.door = nearest(site, points.at(-1) ?? men[0])
  }
  q.points = points
  q.phase = 'march'
  q.since = 0
  if (q.signal) {
    // They creep up to the bend in the arrow, or stay put, and wait there.
    q.phase = 'await'
    const wait = points[0]
    men.forEach((u, i) => {
      if (u.customOrder || u.followId !== undefined) return
      const at = wait ? { x: wait.x + ((i % 3) - 1) * 1.7, z: wait.z + Math.floor(i / 3) * (q.side ? -1.5 : 1.5) } : { x: u.x, z: u.z }
      move(at, 0, 0, s.obstacles)
      u.waypoints = []
      u.gx = at.x
      u.gz = at.z
      u.tactic = 'Hold'
      u.precise = false
      u.locked = true
      u.hush = true
      u.go = s.zero ?? 0
    })
    return
  }
  march(s, q, men, points)
}
const nearest = (site, from) => site.ways.reduce((a, b) => (distance(b.out, from) < distance(a.out, from) ? b : a))
function march(s, q, men, points) {
  const all = [...points, q.door.out]
  men.forEach((u, i) => {
    if (u.customOrder || u.followId !== undefined) return
    // One behind the other through a sap, a little apart in the open.
    const off = ((i % 3) - 1) * 0.62
    u.waypoints = all.slice(0, -1).map((p) => {
      const at = { x: p.x + off, z: p.z + ((i % 2) - 0.5) * 0.7 }
      move(at, 0, 0, s.obstacles)
      return at
    })
    const spot = gather(q.door, i)
    move(spot, 0, 0, s.obstacles)
    u.gx = spot.x
    u.gz = spot.z
    u.watch = null
    u.precise = false
    u.locked = true
    u.tactic = 'Advance'
    u.hush = q.how === 'quiet' && !q.blown
    u.hurry = q.how === 'fast'
    u.path = []
  })
}
function gather(d, i) {
  const back = Math.atan2(d.out.x - d.at.x, d.out.z - d.at.z)
  const side = ((i % 5) - 2) * 1.35,
    deep = Math.floor(i / 5) * 1.6 + (i % 2) * 0.5
  return { x: d.out.x + Math.cos(back) * side + Math.sin(back) * deep, z: d.out.z - Math.sin(back) * side + Math.cos(back) * deep }
}
// Men who belong to a post and have not been placed by hand take the walls.
export const within = (place, p) => distance(place, p) < (place.name === homePost.name || place.name === raidPost.name ? 15.5 : 11)
function garrison(s, q, place, taken) {
  if (q.job === 'watch' || q.job === 'patrol' || q.apart) return
  const men = alive(s, q).filter((u) => !u.customOrder && u.followId === undefined)
  for (const u of men) {
    if (u.watch) {
      const near = place.posts.find((p) => distance(p, u.watch) < 0.8)
      if (!near) continue
      taken.add(near.i)
      u.watch = { ...u.watch, parapet: near.parapet, door: near.door }
    }
  }
  const free = men.filter((u) => !u.watch && !u.placed && (q.job !== 'hold' || within(place, u)))
  // A man with a machine gun or a scope wants a parapet and a view.
  free.sort((a, b) => Number(b.role === 2 || b.role === 3) - Number(a.role === 2 || a.role === 3))
  for (const u of free) {
    const open = place.posts.filter((p) => !taken.has(p.i))
    if (!open.length) {
      const at = place.inner[(u.rank + q.k) % place.inner.length]
      station(s, u, at.x, at.z)
      continue
    }
    const post = (u.role === 2 || u.role === 3) && open.find((p) => p.parapet) ? open.find((p) => p.parapet) : q.job === 'hold' ? open.reduce((a, b) => (distance(a, u) + a.i * 0.4 < distance(b, u) + b.i * 0.4 ? a : b)) : open[0]
    taken.add(post.i)
    man(s, u, post, q.job !== 'hold')
  }
}
export function man(s, u, post, instantly) {
  if (instantly) station(s, u, post.x, post.z)
  u.gx = post.x
  u.gz = post.z
  u.tactic = 'Hold'
  u.locked = true
  u.precise = false
  u.waypoints = []
  u.watch = { x: post.x, z: post.z, yaw: post.yaw, low: false, parapet: post.parapet, door: post.door }
  if (instantly) u.yaw = post.yaw
}

// --- during the fight --------------------------------------------------------
// Called twice a second. `hands` are the men a player holds.
export function direct(s) {
  for (const q of s.teams) {
    const men = alive(s, q)
    if (!men.length) {
      if (q.phase !== 'gone') {
        q.phase = 'gone'
        q.since = s.tick
      }
      continue
    }
    const lead = men.find((u) => s.hands?.includes(u.id))
    const free = men.filter((u) => u !== lead && !u.customOrder && u.followId === undefined)
    // A squad that is told to attack goes with the player who leads it.
    const led = lead && q.job === 'attack' && !['await', 'broken'].includes(q.phase)
    free.forEach((u, i) => {
      if (!led || u.lead !== lead.id) u.lead = led && distance(u, lead) < 34 ? lead.id : undefined
      u.file = i
    })
    if (!q.blown && q.how === 'quiet' && men.some((u) => u.suppression > 0.3 || u.hp < u.maxHp || u.seen > s.tick - 15)) expose(s, q, men)
    if (led) follow(s, q, free, lead)
    else {
      if (drills.includes(q.phase)) contact(s, q, free)
      if (!q.fight) stages[q.phase]?.(s, q, free, men)
    }
  }
  if (s.tick % 45 === 0) staff(s, 1)
  if (s.auto && s.tick % 45 === 15) staff(s, 0)
}
// Meeting the enemy on the way: half the squad goes to ground and keeps
// their heads down, the other half works round to one side. A squad that is
// told to hold somewhere stays there and only fires.
const drills = ['march', 'patrol', 'hold']
function contact(s, q, men) {
  if (q.fight) {
    const f = q.fight
    const c = freshest(s, q, men, 26)
    if (c) Object.assign(f, { x: c.x, z: c.z, last: s.tick })
    for (const u of men) if (u.task && distance(u, u.task) < 2.4) u.task = distance(u.task, f) < 4 ? null : { x: f.x, z: f.z }
    if (s.tick - f.last > 130 || s.tick - f.since > 700 || men.length < 2) {
      q.fight = null
      q.calm = s.tick + 150
      for (const u of men) {
        u.task = null
        u.pin = 0
        u.path = []
      }
    }
    return
  }
  if (men.length < 3 || s.tick < (q.calm ?? 0) || men.some((u) => u.hush)) return
  if (q.phase === 'hold' && (q.job !== 'watch' || !q.side)) return
  const c = freshest(s, q, men, 28)
  if (!c) return
  const x = men.reduce((n, u) => n + u.x, 0) / men.length,
    z = men.reduce((n, u) => n + u.z, 0) / men.length,
    d = distance(c, { x, z })
  if (d < 7) return
  const ax = (c.x - x) / d,
    az = (c.z - z) / d
  const sides = [1, -1].map((k) => {
    const p = { x: c.x - ax * 3 + az * 13 * k, z: c.z - az * 3 - ax * 13 * k }
    const out = Math.abs(p.x) > 68 || Math.abs(p.z) > 63
    move(p, 0, 0, s.obstacles)
    const known = s.intel[q.side].filter((v) => s.tick - v.tick < 240 && distance(v, p) < 11).length
    return { p, cost: known * 6 + (out ? 30 : 0) + distance(p, men[men.length - 1]) * 0.1 }
  })
  const best = sides[0].cost <= sides[1].cost ? sides[0] : sides[1]
  q.fight = { x: c.x, z: c.z, since: s.tick, last: s.tick }
  const light = men.filter((u) => u.role !== 2 && u.role !== 3).sort((a, b) => distance(a, best.p) - distance(b, best.p))
  const go = new Set(best.cost < 24 ? light.slice(0, Math.ceil((men.length - 1) / 2)) : [])
  men.forEach((u, i) => {
    u.path = []
    if (go.has(u)) u.task = { x: best.p.x + ((i % 3) - 1) * 1.6, z: best.p.z + (i % 2) * 1.4 }
    else u.pin = s.tick + 300
  })
}
// The newest thing anybody in this squad can point at.
function freshest(s, q, men, range) {
  let best = null
  for (const c of s.intel[q.side]) {
    if (s.tick - c.tick > 60 || (best && c.tick <= best.tick)) continue
    if (men.some((u) => distance(u, c) < range && (c.by === u || !c.by || distance(u, c.by) < 14))) best = c
  }
  return best
}
// A squad on its hands and knees that sees a sentry first goes round him.
function avoid(s, q, men) {
  if (s.tick < (q.turned ?? 0) || (q.detours ?? 0) > 3) return
  const lead = men[0],
    next = lead?.waypoints[0]
  if (!next) return
  const c = freshest(s, q, men, 30)
  if (!c) return
  const l = Math.max(1, distance(lead, next)),
    ax = (next.x - lead.x) / l,
    az = (next.z - lead.z) / l
  const along = clamp((c.x - lead.x) * ax + (c.z - lead.z) * az, 0, l),
    off = (c.x - lead.x) * -az + (c.z - lead.z) * ax
  const gap = distance(c, { x: lead.x + ax * along, z: lead.z + az * along })
  if (gap > 15 || along < 2) return
  const k = off > 0 ? -1 : 1
  const p = { x: clamp(c.x - az * 19 * k, -66, 66), z: clamp(c.z + ax * 19 * k, -63, 63) }
  if (distance(p, c) < 14) return
  q.turned = s.tick + 240
  q.detours = (q.detours ?? 0) + 1
  for (const u of men) {
    const at = { x: p.x + (u.id % 3) * 0.7, z: p.z + (u.id % 2) * 0.8 }
    move(at, 0, 0, s.obstacles)
    if (distance(u, next) < 8) u.waypoints.shift()
    u.waypoints.unshift(at)
    u.path = []
  }
}
// Somebody saw them. No more creeping.
function expose(s, q, men) {
  q.blown = true
  for (const u of men) u.hush = false
}
const enter = (s, q, phase) => {
  q.phase = phase
  q.since = s.tick
  q.first = 0
}
const stages = {
  await(s, q, men) {
    if (!s.signal[q.side]) return
    enter(s, q, 'march')
    for (const u of men) u.go = s.tick
    march(s, q, men, q.points.slice(1))
  },
  // Keep them looking the wrong way until the bell rings, then join in.
  feint(s, q, men, all) {
    const f = flagFor(s, q.side)
    for (const u of men) if (!u.waypoints.length && distance(u, { x: u.gx, z: u.gz }) < 4) u.pin = s.tick + 60
    if (!f || (!f.inside && s.tick - (s.zero ?? 0) < 2700)) return void tooFew(s, q, men, all)
    q.job = 'attack'
    for (const u of men) u.pin = 0
    route(s, q, men, {})
  },
  march(s, q, men, all) {
    if (all.every((u) => s.tick < u.go)) return
    if (men.some((u) => u.hush)) avoid(s, q, men)
    if (tooFew(s, q, men, all)) return
    const there = men.filter((u) => !u.waypoints.length && distance(u, q.door.out) < 8.5)
    if (!there.length) return
    q.first ||= s.tick
    if (there.length >= men.length * 0.6 || s.tick - q.first > 270 || hot(s, there)) form(s, q, men)
  },
  // Get your breath, wait for the others, split in two.
  form(s, q, men, all) {
    if (tooFew(s, q, men, all)) return
    const ready = men.filter((u) => distance(u, { x: u.gx, z: u.gz }) < 3.2).length
    const others = s.teams.some((o) => o !== q && o.side === q.side && o.job === 'attack' && o.phase === 'march' && !o.signal && remaining(s, o) < 34)
    const waited = s.tick - q.since
    if (hot(s, men) || (ready >= men.length * 0.7 && waited > 45 && (!others || waited > 330)) || waited > 420) storm(s, q, men)
  },
  storm(s, q, men) {
    const f = flagFor(s, q.side)
    if (men.some((u) => distance(u, f) < f.reach)) enter(s, q, 'take')
    else if (s.tick - q.since > 600) storm(s, q, men)
  },
  take(s, q, men) {
    const f = flagFor(s, q.side),
      site = strongpoint(f.name, f.side)
    if (!men.some((u) => distance(u, f) < f.reach + 3)) return storm(s, q, men)
    men.forEach((u, i) => {
      if (u.waypoints.length || distance(u, f) > f.reach + 1.5) return
      // Hold what you took, one man on every way in.
      const w = site.ways[(i + q.k) % site.ways.length]
      if (!u.hunt) u.face = Math.atan2(w.in.x - u.x, u.z - w.in.z)
    })
    hunt(s, q, men, f)
  },
  // Too few left to go on. Back to our own wire, and hold that.
  broken(s, q, men) {
    if (s.tick - q.since < 900 || men.length < 3 || s.teams.some((o) => o !== q && o.side === q.side && o.phase === 'broken' && o.k < q.k)) return
  },
  hold(s, q, men, all) {
    const f = flagAt(s, q.side)
    if (!f) return
    const ringing = f.inside || (f.alarm && s.tick - f.alarm < 90)
    // Out in front they hold their ground unless nobody else can come.
    const near = men.filter((u) => distance(u, f) < (q.job === 'watch' ? 0 : 46))
    // It takes a moment to know what the bell means, and to get up.
    if (!ringing) q.called = 0
    else q.called ||= s.tick + (q.apart ? 75 : 15)
    if (ringing && s.tick >= q.called && (near.length || !s.teams.some((o) => o.side === q.side && ['guard', 'reserve', 'hold'].includes(o.job) && alive(s, o).length))) {
      enter(s, q, 'counter')
      counter(s, q, men, f)
      return
    }
    // A listening post that has lost half its men goes home while it can.
    if (q.job === 'watch' && all.length <= q.start / 2 && q.start > 1) {
      q.job = 'guard'
      const place = strongpoint(f.name, f.side),
        taken = new Set(s.units.filter((u) => u.hp && u.side === q.side && u.watch).flatMap((u) => place.posts.filter((p) => distance(p, u.watch) < 0.8).map((p) => p.i)))
      for (const u of men) {
        const post = place.posts.find((p) => !taken.has(p.i))
        if (!post) break
        taken.add(post.i)
        man(s, u, post, false)
      }
      return
    }
    listen(s, q, men)
  },
  patrol(s, q, men, all) {
    const f = flagAt(s, q.side)
    if (f?.inside) {
      enter(s, q, 'counter')
      counter(s, q, men, f)
      return
    }
    if (all.some((u) => u.target >= 0)) return
    q.leg ??= 0
    const to = q.beat[(q.leg + 1) % 2]
    const lead = men[0]
    if (!lead) return
    if (distance(lead, to) < 3) {
      q.arrived ||= s.tick
      if (s.tick - q.arrived > 150) {
        q.leg++
        q.arrived = 0
      }
      return
    }
    men.forEach((u, i) => {
      const goal = { x: to.x + (i % 2) * 1.4, z: to.z - (q.side ? 1 : -1) * i * 1.3 }
      move(goal, 0, 0, s.obstacles)
      u.gx = goal.x
      u.gz = goal.z
      u.stroll = true
    })
  },
  counter(s, q, men) {
    const f = flagAt(s, q.side)
    if (f.inside) {
      q.since = s.tick
      if ((s.tick / 15) % 6 < 1) counter(s, q, men, f)
      clear(s, q, men, f)
      hunt(s, q, men, f)
      return
    }
    if (s.tick - q.since < 210) return
    // Quiet again. Back to where everyone stood.
    for (const u of men) {
      u.holdUntil = undefined
      u.storm = false
      u.hunt = null
      u.face = undefined
      if (!u.home) continue
      u.gx = u.home.x
      u.gz = u.home.z
      u.watch = u.home.watch
      u.waypoints = []
      u.tactic = 'Hold'
    }
    enter(s, q, q.beat ? 'patrol' : 'hold')
  },
}
const hot = (s, men) => men.some((u) => u.suppression > 0.35 || (u.target >= 0 && distance(s.units[u.target], u) < 9))
function remaining(s, q) {
  const men = alive(s, q)
  return men.length ? Math.min(...men.map((u) => u.waypoints.reduce((a, p) => ({ p, d: a.d + distance(a.p, p) }), { p: u, d: 0 }).d)) : 0
}
function tooFew(s, q, men, all) {
  if (all.length > q.start * 0.4 || q.start < 3 || !men.length) return false
  if (!men.some((u) => u.alertUntil > s.tick)) return false
  enter(s, q, 'broken')
  const lane = q.task ? way(q.side, q.task.way).points[0] : null
  const back = { x: lane?.x ?? clamp(men[0].x, -55, 55), z: q.side ? -20.5 : 20.5 }
  men.forEach((u, i) => {
    u.waypoints = []
    u.gx = back.x + (i - men.length / 2) * 2
    u.gz = back.z
    move({ x: u.gx, z: u.gz }, 0, 0, s.obstacles)
    u.tactic = 'Hold'
    u.hush = u.storm = u.hurry = false
    u.pullback = s.tick + 420
    u.path = []
  })
  s.fallen[q.side].push({ x: men[0].x, z: men[0].z, tick: s.tick })
  return true
}
// Half the squad goes to a second way in, if one is near enough.
function form(s, q, men) {
  enter(s, q, 'form')
  const f = flagFor(s, q.side),
    site = strongpoint(f.name, f.side)
  const other = site.ways.filter((w) => w !== q.door).reduce((a, b) => (distance(b.out, q.door.out) < distance(a.out, q.door.out) ? b : a))
  q.other = men.length >= 4 && distance(other.out, q.door.out) < 30 ? other : null
  men.forEach((u, i) => {
    u.second = !!q.other && i % 2 === 1
    if (!u.second) return
    const spot = gather(q.other, i >> 1)
    move(spot, 0, 0, s.obstacles)
    u.gx = spot.x
    u.gz = spot.z
    u.path = []
  })
}
function storm(s, q, men) {
  enter(s, q, 'storm')
  const f = flagFor(s, q.side),
    site = strongpoint(f.name, f.side)
  men.forEach((u, i) => {
    const d = u.second ? q.other : q.door
    u.storm = true
    u.hush = false
    u.tactic = 'Advance'
    u.waypoints = distance(u, f) < distance(d.in, f) + 1 ? [] : [{ ...d.in }]
    const slot = site.inner[(i + q.k * 3) % site.inner.length]
    u.gx = slot.x
    u.gz = slot.z
    u.path = []
    // The first man at each door sends something in ahead of him.
    if (i < 2) u.throwAt = { x: d.in.x + (f.x - d.in.x) * 0.45, z: d.in.z + (f.z - d.in.z) * 0.45, until: s.tick + 45 }
  })
}
function counter(s, q, men, f) {
  const site = strongpoint(f.name, f.side)
  men.forEach((u, i) => {
    u.home ??= { x: u.gx, z: u.gz, watch: u.watch }
    u.probe = null
    // One man in three keeps his door. More of them may be coming.
    if (u.watch && i % 3 === 2 && within(site, u)) return
    u.watch = null
    u.storm = true
    u.tactic = 'Advance'
    const w = nearest(site, u),
      slot = site.inner[(i + q.k * 2) % site.inner.length]
    u.waypoints = within(site, u) ? [] : [{ ...w.in }]
    u.gx = slot.x
    u.gz = slot.z
    u.path = []
  })
}
// Nobody walks in on a man with a rifle one at a time. A grenade goes over
// the wall first, and those outside wait at the door until there are two.
function clear(s, q, men, f) {
  const site = strongpoint(f.name, f.side)
  const foes = s.units.filter((t) => t.hp && t.side !== q.side && distance(t, f) < f.reach + 1)
  if (!foes.length) return
  if (s.tick > (f.bombed ?? 0)) {
    const arm = men.find((u) => u.frag && !u.throwAt && distance(u, f) > 7.5 && distance(u, f) < 19)
    if (arm) {
      f.bombed = s.tick + 200
      // He knows where the pole is, not where the man beside it lies.
      const t = foes[0]
      arm.throwAt = { x: (f.x + t.x) / 2, z: (f.z + t.z) / 2, until: s.tick + 60 }
    }
  }
  for (const u of men) {
    if (!u.waypoints.length || !u.storm || within(site, u)) continue
    const w = nearest(site, u)
    if (distance(u, w.out) > 7) continue
    const mates = men.filter((v) => distance(v, w.out) < 9).length
    u.holdUntil ??= s.tick + 90
    if (mates < 2 && s.tick < u.holdUntil) u.pin = s.tick + 16
  }
}
// Two men in one ring cannot hide from each other for long.
function hunt(s, q, men, f) {
  const foes = s.units.filter((t) => t.hp && t.side !== q.side && distance(t, f) < f.reach + 1.5)
  for (const u of men) {
    u.hunt = null
    if (!foes.length || u.target >= 0 || u.waypoints.length || u.watch) continue
    if (distance(u, f) > f.reach + 6) continue
    const t = foes.reduce((a, b) => (distance(a, u) < distance(b, u) ? a : b))
    u.hunt = { x: t.x, z: t.z }
  }
}
// A noise nobody can explain. One man goes to look, the rest stay.
function listen(s, q, men) {
  if (men.some((u) => u.probe)) return
  const ear = men.find((u) => u.heard && s.tick - u.heard.tick < 60 && s.tick - u.heard.tick > 20 && u.target < 0 && u.role !== 2 && s.tick > (u.probed ?? 0))
  if (!ear || men.length < 2 || distance(ear, ear.heard) > 22) return
  ear.probe = { x: ear.heard.x, z: ear.heard.z, until: s.tick + 420 }
  ear.probed = s.tick + 900
}
// With a player in front the squad has no plan of its own: it does what he
// does, two files behind him. Until he steps up to a way in. Then they go
// past him, two at a time, the first ones with a grenade.
function follow(s, q, men, lead) {
  const f = flagFor(s, q.side),
    site = strongpoint(f.name, f.side)
  const door = nearest(site, lead)
  const near = distance(lead, f)
  if (q.phase !== 'take' && q.phase !== 'storm') q.phase = 'march'
  if (q.phase === 'march' && (near < f.reach + 1 || distance(lead, door.at) < 3.4)) {
    q.door = door
    enter(s, q, 'storm')
    men.forEach((u, i) => {
      if (distance(u, lead) > 24) return
      const slot = site.inner[(i + 1) % site.inner.length]
      u.storm = true
      u.hush = false
      u.tactic = 'Advance'
      u.watch = null
      u.waypoints = distance(u, f) < distance(door.in, f) + 1 ? [] : [{ ...door.in }]
      u.gx = slot.x
      u.gz = slot.z
      u.path = []
      if (i < 2) u.throwAt = { x: door.in.x + (f.x - door.in.x) * 0.45, z: door.in.z + (f.z - door.in.z) * 0.45, until: s.tick + 45 }
    })
  }
  if (q.phase !== 'march') {
    hunt(s, q, men, f)
    // He has pulled back. So do they.
    if (near < (within(site, lead) ? 99 : 22) || s.tick - q.since < 240) return
    q.phase = 'march'
    for (const u of men) u.hunt = null
  }
  q.door = door
  for (const u of men) {
    if (u.lead === undefined) continue
    u.waypoints = []
    u.tactic = 'Advance'
    u.watch = null
    u.storm = false
    u.hurry = !!lead.sprinting
    u.hush = lead.crouch && !q.blown
  }
  // Lie low for a while and the other side loses you again.
  if (lead.crouch && q.blown && !men.some((u) => u.alertUntil > s.tick) && lead.suppression < 0.05 && !(lead.seen > s.tick - 300)) q.blown = false
}

// --- the enemy commander -----------------------------------------------------
// He knows what his own men know: who is left, where they were hit, whether
// his bell is ringing. Never where the others are.
function staff(s, side) {
  const goal = flagFor(s, side),
    home = flagAt(s, side)
  if (!goal) return
  const cmd = (s.staffs ??= [{}, {}])[side]
  const teams = s.teams.filter((q) => q.side === side && alive(s, q).length)
  const busy = teams.filter((q) => q.job === 'attack' && !['broken'].includes(q.phase))
  if (busy.length) {
    cmd.idle = s.tick
    return
  }
  const time = s.tick - (s.zero ?? 0),
    late = time > s.limits.time * 30 * 0.6
  const patience = (s.command.scheme?.counter ?? 34) * 30
  cmd.idle ??= 0
  if (s.tick - cmd.idle < (late ? 600 : patience)) return
  if (home?.inside) return
  // A side knows how many of the others it has put down. Weaker than they
  // are, he stays behind his walls and lets them come. Stronger, he sends
  // all he can spare, by the ways that have cost the fewest men so far.
  const men = (q) => alive(s, q).length
  const total = teams.reduce((n, q) => n + men(q), 0),
    odds = total / Math.max(1, s.alive[1 - side])
  // Too weak for that he still lets nobody sleep: a few men, very quietly.
  const probe = home && odds < (late ? 0.9 : 1.1)
  if (probe && (total < 7 || s.tick - cmd.idle < 1800)) return
  let spare = probe ? 1 : Math.max(1, Math.round(total * clamp(0.3 + 0.25 * odds, 0.5, 0.8)))
  const order = [...teams].sort((a, b) => willing(b) - willing(a))
  const cost = (i) => way(side, i).points.reduce((n, p) => n + s.fallen[side].filter((d) => distance(d, p) < 13).length, 0)
  const ways = Array.from({ length: wayCount }, (_, i) => ({ i, c: cost(i) + s.rng() * 1.4 })).sort((a, b) => a.c - b.c)
  let sent = 0
  for (const q of order) {
    if (spare < men(q) && sent) break
    if (q.job === 'guard' && sent) break
    q.job = 'attack'
    q.task = { job: 'attack', way: ways[sent % 2].i, how: q.k === 1 || probe ? 'quiet' : 'steady' }
    q.how = q.task.how
    q.blown = q.signal = false
    q.start = men(q)
    for (const u of alive(s, q)) {
      u.home = u.probe = u.hunt = u.watch = null
      u.storm = u.stroll = false
      u.face = undefined
      u.go = s.tick + sent * 150
    }
    route(s, q, alive(s, q), {})
    spare -= men(q)
    if (++sent >= 3) break
  }
  cmd.idle = s.tick
}
const willing = (q) => ({ patrol: 5, broken: 4, watch: 3, reserve: 2, hold: 2, guard: 1 })[q.phase === 'broken' ? 'broken' : q.job] ?? 0

// New orders by runner in the middle of it. The squad drops what it was
// doing. An arrow into the ring of their flag is an attack like any other.
export function reorder(s, side, k, order) {
  const q = s.teams.find((t) => t.side === side && t.k === k)
  const men = q ? alive(s, q).filter((u) => !s.hands?.includes(u.id)) : []
  if (!men.length) return false
  for (const u of men) {
    u.watch = u.home = u.probe = u.hunt = u.task = u.throwAt = u.nest = u.shelter = u.detour = u.rest = null
    u.precise = u.customOrder = u.placed = u.storm = u.stroll = u.hush = u.hurry = false
    u.action = u.followId = u.face = u.preferLow = undefined
    u.pin = u.pullback = 0
    u.go = s.tick
    u.path = []
  }
  Object.assign(q, { task: null, how: order.how ?? q.how, blown: false, signal: false, start: men.length, fight: null, beat: null, detours: 0, plan: order })
  const goal = flagFor(s, side),
    ours = flagAt(s, side)
  if (goal && order.flag === goal.name) {
    q.job = 'attack'
    route(s, q, men, order)
    return true
  }
  q.job = 'hold'
  q.phase = 'hold'
  const via = order.via ?? [],
    end = via.at(-1)
  const place = end && ours && strongpoint(ours.name, side)
  men.forEach((u, i) => {
    const at = end ? { x: end.x + (i - (men.length - 1) / 2) * 1.9, z: end.z + (i % 2) * 1.2 } : { x: u.x, z: u.z }
    move(at, 0, 0, s.obstacles)
    u.gx = at.x
    u.gz = at.z
    u.tactic = 'Hold'
    u.locked = true
    u.waypoints = via.slice(0, -1).map((p) => ({ x: p.x + ((i % 3) - 1) * 0.7, z: p.z }))
  })
  if (place && within(place, end)) {
    const taken = new Set(s.units.filter((u) => u.hp && u.side === side && u.watch).flatMap((u) => place.posts.filter((p) => distance(p, u.watch) < 0.8).map((p) => p.i)))
    for (const u of men) {
      const open = place.posts.filter((p) => !taken.has(p.i))
      if (!open.length) break
      const post = open.reduce((a, b) => (distance(a, u) + a.i * 0.4 < distance(b, u) + b.i * 0.4 ? a : b))
      taken.add(post.i)
      man(s, u, post, false)
    }
  }
  return true
}

// The whistle. Everybody who was told to wait for it goes, and everybody on
// the other side within earshot knows that something is coming.
export function whistle(s, side, u) {
  if (!s.teams || s.signal[side] || !s.teams.some((q) => q.side === side && q.phase === 'await')) return false
  s.signal[side] = s.tick
  s.events.push({ kind: 'whistle', side, id: u?.id ?? 0, x: u?.x ?? 0, z: u?.z ?? 0 })
  return true
}
export const waiting = (s, side) => s.teams?.filter((q) => q.side === side && q.phase === 'await' && alive(s, q).length).length ?? 0
