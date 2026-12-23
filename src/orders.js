// What an arrow on the relief map means. One rule for squads and for single
// men, in the menus and in the middle of a battle:
//   an arrow into a ring is an attack on that flag,
//   an arrow anywhere else is "go there and hold",
//   no arrow is "stay where you are".
import { clamp, distance, field, homePost, move, objectives, raidPost, route } from './navigation.js'
import { strongpoint } from './staff.js'
import { later, t } from './words.js'

const round = (v) => Math.round(v * 100) / 100
const reach = 8.5
// Seconds after the whistle. -1 waits for a second one, blown by hand.
export const waits = [0, 20, -1]
// What an arrow can be pointed at depends on the battle. Two posts on the
// field: their flag. One place to take: that place. Otherwise the ridge.
export const goals = (mode, place) =>
  mode === 'hold' ? [] : mode === 'take' ? objectives.filter((o) => o.name === place) : mode === 'bases' || mode === 'raid' ? [raidPost] : objectives
// The flags that matter in a battle, ours first.
export function flagsOf(mode, place) {
  const site = objectives.find((o) => o.name === place)
  if (mode === 'bases') return [homePost, raidPost]
  if (mode === 'raid') return [raidPost]
  if (mode === 'take') return [{ ...site, side: 1 }]
  if (mode === 'hold') return [site ? { ...site, side: 0 } : homePost]
  return objectives
}
export const inRing = (p, targets = objectives) => targets.find((o) => distance(o, p) < reach)
export const keep = (p) => ({ x: round(clamp(p.x, -field.deployX, field.deployX)), z: round(clamp(p.z, -field.rear, field.rear)) })
function clear(p) {
  const out = keep(p)
  move(out, 0, 0)
  return keep(out)
}

// The arrow drawn for a squad order, or null when it holds.
export function arrowOf(order) {
  const via = order.via ?? []
  if (order.tactic === 'Hold') {
    const to = via.at(-1)
    return to ? { to, bend: via.length > 1 ? via[0] : null, flag: null } : null
  }
  const f = route(order)
  return { to: { x: f.x, z: f.z }, bend: via[0] ?? null, flag: f.name }
}
export function setArrow(order, to, bend = null, targets = objectives) {
  delete order.flag
  delete order.via
  if (!to) {
    order.tactic = 'Hold'
    return order
  }
  const f = inRing(to, targets)
  if (f) {
    order.flag = f.name
    order.tactic = 'Advance'
    if (bend) order.via = [clear(bend)]
  } else {
    order.tactic = 'Hold'
    order.via = [...(bend ? [clear(bend)] : []), clear(to)]
  }
  return order
}
// The same for one man. A directive replaces what his squad does.
export function arrowOfMan(directive, at) {
  if (!directive || (!directive.action && !directive.flag && !directive.target && !directive.via)) return null
  const via = directive.via ?? []
  const f = directive.flag && [...objectives, raidPost].find((o) => o.name === directive.flag)
  if (f && directive.action !== 'defend') return { to: { x: f.x, z: f.z }, bend: via[0] ?? null, flag: f.name }
  const to = directive.target ?? via.at(-1)
  return to && distance(to, at) > 1.5 ? { to, bend: directive.target ? (via[0] ?? null) : (via.length > 1 ? via[0] : null), flag: null } : null
}
export function manArrow(to, bend = null, targets = objectives) {
  if (!to) return { action: 'defend' }
  const f = inRing(to, targets)
  return {
    action: f ? 'move' : 'defend',
    ...(f ? { flag: f.name } : { target: clear(to) }),
    ...(bend ? { via: [clear(bend)] } : {}),
  }
}

// Plain words for the same thing.
const places = [
  { name: 'our flag', move: later('Moving up to hold our flag'), near: (p) => atPost(p) },
  { name: 'our second line', move: later('Moving up to hold our second line'), near: (p) => p.z > 27 },
  { name: 'our front trench', move: later('Moving up to hold our front trench'), near: (p) => p.z > 15 },
  { name: 'no man’s land', move: later('Moving up to hold no man’s land'), near: (p) => p.z > -15 },
  { name: 'their front trench', move: later('Moving up to hold their front trench'), near: (p) => p.z > -27 },
  { name: 'their second line', move: later('Moving up to hold their second line'), near: () => true },
]
const spot = (p) => places.find((v) => v.near(p))
export const placeOf = (p) => spot(p).name
const taking = { A: later('Taking the Quarry'), B: later('Taking the Relay'), C: later('Taking the Mill') }
export function sentence(arrow, from = null, place = null) {
  if (!arrow) return from && atPost(from, place) ? t('Guarding the flag, one man to each door and the rest on the wall') : t('Holding where they stand')
  if (arrow.flag === raidPost.name) return t('Going for their flag')
  if (arrow.flag) return t(taking[arrow.flag])
  return t(spot(arrow.to).move)
}

// Drill formations for a squad of any size, offsets from its centre.
const middle = (i, n) => i - (n - 1) / 2
export const drillNames = [later('Line'), later('Wedge'), later('File'), later('Pairs')]
export const drills = {
  Line: (i, n) => [middle(i, n) * 2.2, (i % 2) * 0.7],
  Wedge: (i) => [(i % 2 ? -1 : 1) * Math.ceil(i / 2) * 1.9, Math.ceil(i / 2) * 1.5],
  File: (i, n) => [(i % 2) * 1.5 - 0.75, middle(i, n) * 1.35],
  Pairs: (i, n) => [middle(Math.floor(i / 2), Math.ceil(n / 2)) * 4.4 + (i % 2) * 1.4, (i % 2) * 0.9],
}
// Keep a man on our side of the wire and out of the masonry. A place we are
// told to hold further forward is ours to stand in too.
export function zone(p, place = null) {
  const site = place && objectives.find((o) => o.name === place)
  if (site && p.z < field.front && p.z > site.z - 22) {
    const d = Math.max(0.1, distance(p, site)),
      k = Math.min(1, 14 / d)
    p.x = site.x + (p.x - site.x) * k
    p.z = site.z + (p.z - site.z) * k
    return p
  }
  p.x = clamp(p.x, -field.deployX, field.deployX)
  p.z = clamp(p.z, field.front, field.rear)
  return p
}
export function stand(order, dx, dz, place = null) {
  const p = zone({ x: order.x + dx, z: order.z + dz }, place)
  move(p, 0, 0)
  zone(p, place)
  return { dx: round(p.x - order.x), dz: round(p.z - order.z) }
}
export function muster(order, count, name = 'Line', place = null) {
  return Array.from({ length: count }, (_, i) => stand(order, ...drills[name](i, count), place))
}

// The skirmish plan you find on the table: three squads go for a flag each,
// the guns and marksmen cover them from the fire trench.
export const squadNames = [later('Rifles'), later('Raiders'), later('Gunners'), later('Marksmen'), later('Bearers')]
// One man of each.
export const manNames = [later('Rifle'), later('Raider'), later('Gunner'), later('Marksman'), later('Bearer')]
export function openingPlan(perSide = 25) {
  const n = perSide / 5
  const squad = (x, z, drill, to, bend, wait) => {
    const order = setArrow({ x, z }, to, bend)
    if (wait) order.wait = wait
    order.slots = muster(order, n, drill)
    return order
  }
  return [
    squad(-44, 38, 'Line', { x: -48, z: 7 }),
    squad(-14, 38, 'Wedge', { x: 0, z: 0 }, { x: -9, z: 15 }),
    squad(4, 38, 'Pairs', { x: 0, z: 0 }),
    squad(25, 35.5, 'Pairs', { x: 31, z: 6 }),
    squad(49, 38, 'Line', { x: 48, z: -7 }),
  ]
}
// Around a flag of ours men do not stand in a line. They take the parapet and
// the doors, best places first, and what is left over stands at the pole.
export function atPost(p, place = null) {
  const site = place && objectives.find((o) => o.name === place)
  return site ? distance(p, site) < 9 : Math.abs(p.x - homePost.x) < 13.5 && Math.abs(p.z - homePost.z - 0.4) < 10
}
function garrison(order, count, taken, place) {
  const { posts } = strongpoint(place ?? homePost.name, 0)
  return Array.from({ length: count }, () => {
    const open = posts.filter((p) => !taken.has(p.i))
    if (!open.length) return null
    const p = open.reduce((a, b) => (distance(a, order) + a.i * 0.5 <= distance(b, order) + b.i * 0.5 ? a : b))
    taken.add(p.i)
    return { dx: round(p.x - order.x), dz: round(p.z - order.z), watch: { x: round(p.x), z: round(p.z), yaw: round(p.yaw), low: false } }
  })
}
// Every squad that keeps the flag, told where to stand. Called when a plan is
// made and whenever a squad moves in or out. A man put somewhere by hand, or
// with orders of his own, stays where he is.
export function settle(orders, place = null) {
  const taken = new Set()
  for (const order of orders) {
    const slots = order.slots ?? []
    const free = slots.map((v) => !v.hand && !v.order && (v.auto || !v.watch))
    if (order.tactic !== 'Hold' || order.via?.length || !atPost(order, place)) {
      if (slots.some((v) => v.auto))
        muster(order, slots.length, 'Line', place).forEach((v, i) => {
          if (!free[i]) return
          delete slots[i].watch
          delete slots[i].auto
          Object.assign(slots[i], v)
        })
      continue
    }
    const site = place ? objectives.find((o) => o.name === place) : homePost
    const posts = garrison(order, free.filter(Boolean).length, taken, place)
    slots.forEach((slot, i) => {
      if (!free[i]) return
      const post = posts.shift()
      if (post) return Object.assign(slot, post, { auto: true })
      delete slot.watch
      delete slot.auto
      Object.assign(slot, stand(order, site.x - order.x + (i % 4) * 1.5 - 2, site.z - order.z + 1.6 + Math.floor(i / 4) * 1.5, place))
    })
  }
  return orders
}
// The plan on the table for a battle between two posts: raiders creep round
// the left, rifles wait on the right for the whistle, the marksmen watch the
// wire, the guns and the bearers keep our own flag.
export function basePlan(perSide = 25) {
  const n = perSide / 5
  const squad = (x, z, drill, to, bend, extra) => {
    const order = Object.assign(setArrow({ x, z }, to, bend, [raidPost]), extra)
    order.slots = muster(order, n, drill)
    return order
  }
  return settle([
    squad(24, 33, 'Pairs', raidPost, { x: 33, z: -15 }, { wait: 20 }),
    squad(-31, 33, 'File', raidPost, { x: -23, z: -17 }, { how: 'quiet' }),
    squad(-11.5, 41, 'Line', null),
    squad(2, 30, 'Pairs', { x: 3, z: 18.6 }),
    squad(-8, 50, 'Line', null),
  ])
}
// A raid: nobody comes for our flag, so more of them can go for theirs.
export function raidPlan(perSide = 25) {
  const orders = basePlan(perSide)
  const n = perSide / 5
  const put = (i, x, z, drill, to, bend, extra) => {
    const order = Object.assign(setArrow({ x, z }, to, bend, [raidPost]), extra)
    order.slots = muster(order, n, drill)
    orders[i] = order
  }
  put(2, 6, 32, 'Line', { x: 5, z: 17.5 })
  put(3, -14, 32, 'Pairs', { x: -14, z: 17.5 })
  put(4, 42, 33, 'File', raidPost, { x: 44, z: -40 }, { how: 'quiet' })
  return orders
}
// Everything they have is coming for our flag, and nobody goes for theirs.
// With a place to keep in the middle of the field everybody is in it.
export function holdPlan(perSide = 25, place = null) {
  const n = perSide / 5
  const site = place && objectives.find((o) => o.name === place)
  if (site)
    return settle(
      [[-3, -3], [3, -3], [0, -4], [4, 2], [-2, 3]].map(([dx, dz]) => {
        const order = setArrow({ x: round(site.x + dx), z: round(site.z + dz) }, null)
        order.slots = muster(order, n, 'Line', place)
        return order
      }),
      place,
    )
  const squad = (x, z, drill, to) => {
    const order = setArrow({ x, z }, to, null, [])
    order.slots = muster(order, n, drill)
    return order
  }
  return settle([squad(20, 30, 'Pairs', { x: 23, z: 19.4 }), squad(-33, 36, 'Line', null), squad(-11.5, 41, 'Line', null), squad(1, 30, 'Pairs', { x: 3, z: 18.6 }), squad(-8, 50, 'Line', null)])
}
// A place of theirs: rifles make themselves seen on one side, raiders come in
// on the other, the guns and marksmen cover both from the fire trench.
export function takePlan(perSide = 25, place = 'B') {
  const n = perSide / 5,
    f = objectives.find((o) => o.name === place)
  const squad = (x, z, drill, to, bend, extra) => {
    const order = Object.assign(setArrow({ x: round(x), z }, to, bend, [f]), extra)
    order.slots = muster(order, n, drill)
    return order
  }
  return [
    squad(f.x - 14, 31, 'Pairs', f, { x: f.x - 16, z: f.z + 6 }, { wait: 20 }),
    squad(f.x > 30 ? 62.5 : f.x + 22, 31, 'File', f, { x: Math.min(65, f.x + 18), z: f.z - 5 }, { how: 'quiet' }),
    squad(f.x, 30, 'Line', { x: f.x, z: 19 }),
    squad(f.x - 6, 31, 'Pairs', { x: f.x - 6, z: 19 }),
    squad(f.x + 6, 34, 'Line', f, null, { wait: 20 }),
  ]
}
export const planFor = { bases: basePlan, raid: raidPlan, hold: holdPlan, take: takePlan }
// Change the strength of a plan without disturbing the men already placed.
export function resize(orders, perSide) {
  const n = perSide / 5
  for (const order of orders) {
    const have = order.slots ?? []
    const more = muster(order, n)
    order.slots = Array.from({ length: n }, (_, i) => have[i] ?? stand(order, more[i].dx, more[i].dz + 2.4))
  }
  return orders
}

// Before a battle the observer in the front sap has seen part of the enemy.
// Two groups out of five: enough to plan around, never enough to be sure.
const arms = [
  [later('One rifleman'), later('{n} riflemen')],
  [later('One raider'), later('{n} raiders')],
  [later('One man with a machine gun'), later('{n} men with a machine gun')],
  [later('One marksman'), later('{n} marksmen')],
  [later('One man in reserve'), later('{n} men in reserve')],
]
// Where on the other side of the wire, the way a man with field glasses would
// put it.
function whereabouts(p) {
  const flag = distance(p, raidPost)
  const side = p.x < -20 ? 0 : p.x > 20 ? 1 : 2
  if (flag < 14) return t('at their flag')
  if (p.z < -27) return [t('behind their lines, on the left'), t('behind their lines, on the right'), t('behind their lines, in the middle')][side]
  if (p.z < -15) return [t('in their front trench, on the left'), t('in their front trench, on the right'), t('in their front trench, in the middle')][side]
  const site = objectives.reduce((a, b) => (distance(a, p) < distance(b, p) ? a : b))
  return t({ A: later('near the quarry'), B: later('near the relay'), C: later('near the mill') }[site.name])
}
const words = ['No', 'One', later('Two'), later('Three'), later('Four'), later('Five'), later('Six'), later('Seven'), later('Eight'), later('Nine'), later('Ten')]
export function observed(s, seed, all = false) {
  const squads = []
  for (const u of s.units) if (u.side) (squads[u.squad] ??= []).push(u)
  const known = squads.filter(Boolean)
  // Guns are the easiest thing to spot; the second group is luck.
  const order = known.map((men, i) => ({ men, k: ((seed >>> 3) * 31 + i * 17) % 11 })).sort((a, b) => a.k - b.k)
  return (all ? order : order.slice(0, Math.min(2, Math.max(1, known.length - 1)))).map(({ men }) => {
    const x = men.reduce((t, u) => t + u.x, 0) / men.length,
      z = men.reduce((t, u) => t + u.z, 0) / men.length
    const what = t(arms[men[0].role][men.length === 1 ? 0 : 1], { n: words[men.length] ? t(words[men.length]) : men.length })
    return { men, x, z, text: t('{what} {where}', { what, where: whereabouts({ x, z }) }) }
  })
}
