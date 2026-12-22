// What an arrow on the relief map means. One rule for squads and for single
// men, in the menus and in the middle of a battle:
//   an arrow into a ring is an attack on that flag,
//   an arrow anywhere else is "go there and hold",
//   no arrow is "stay where you are".
import { clamp, distance, field, move, objectives, raidPost, route } from './navigation.js'

const round = (v) => Math.round(v * 100) / 100
const reach = 8.5
export const waits = [0, 20, 40]
export const inRing = (p) => objectives.find((o) => distance(o, p) < reach)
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
export function setArrow(order, to, bend = null, raid = false) {
  delete order.flag
  delete order.via
  if (!to) {
    order.tactic = 'Hold'
    return order
  }
  // Raid orders are precise holds. The three front-line sites are inactive.
  const f = !raid && inRing(to)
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
  const f = directive.flag && objectives.find((o) => o.name === directive.flag)
  if (f && directive.action !== 'defend') return { to: { x: f.x, z: f.z }, bend: via[0] ?? null, flag: f.name }
  const to = directive.target ?? via.at(-1)
  return to && distance(to, at) > 1.5 ? { to, bend: directive.target ? (via[0] ?? null) : (via.length > 1 ? via[0] : null), flag: null } : null
}
export function manArrow(to, bend = null, raid = false) {
  if (!to) return { action: 'defend' }
  const f = !raid && inRing(to)
  return {
    action: f ? 'move' : 'defend',
    ...(f ? { flag: f.name } : { target: clear(to) }),
    ...(bend ? { via: [clear(bend)] } : {}),
  }
}

// Plain words for the same thing.
const places = [
  { name: 'our second line', near: (p) => p.z > 27 },
  { name: 'our front trench', near: (p) => p.z > 15 },
  { name: 'no man’s land', near: (p) => p.z > -15 },
  { name: 'their front trench', near: (p) => p.z > -27 },
  { name: 'their second line', near: () => true },
]
export const placeOf = (p) => places.find((v) => v.near(p)).name
export function sentence(arrow) {
  if (!arrow) return 'Holding where they stand'
  if (arrow.flag) return 'Taking the ' + objectives.find((o) => o.name === arrow.flag).site
  return 'Moving up to hold ' + placeOf(arrow.to)
}

// Drill formations for a squad of any size, offsets from its centre.
const middle = (i, n) => i - (n - 1) / 2
export const drills = {
  Line: (i, n) => [middle(i, n) * 2.2, (i % 2) * 0.7],
  Wedge: (i) => [(i % 2 ? -1 : 1) * Math.ceil(i / 2) * 1.9, Math.ceil(i / 2) * 1.5],
  File: (i, n) => [(i % 2) * 1.5 - 0.75, middle(i, n) * 1.35],
  Pairs: (i, n) => [middle(Math.floor(i / 2), Math.ceil(n / 2)) * 4.4 + (i % 2) * 1.4, (i % 2) * 0.9],
}
// Keep a man on our side of the wire and out of the masonry.
export function stand(order, dx, dz) {
  const zone = (p) => {
    p.x = clamp(p.x, -field.deployX, field.deployX)
    p.z = clamp(p.z, field.front, field.rear)
    return p
  }
  const p = zone({ x: order.x + dx, z: order.z + dz })
  move(p, 0, 0)
  zone(p)
  return { dx: round(p.x - order.x), dz: round(p.z - order.z) }
}
export function muster(order, count, name = 'Line') {
  return Array.from({ length: count }, (_, i) => stand(order, ...drills[name](i, count)))
}

// The skirmish plan you find on the table: three squads go for a flag each,
// the guns and marksmen cover them from the fire trench.
export const squadNames = ['Rifles', 'Raiders', 'Gunners', 'Marksmen', 'Bearers']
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
// Rifles draw attention on the left. Raiders cut behind the sentries,
// supported by a gun line and a delayed second approach from the mill.
export function raidPlan(perSide = 25) {
  const orders = openingPlan(perSide)
  setArrow(orders[0], { x: -47, z: 6 }, null, true)
  setArrow(orders[1], raidPost, { x: -25, z: -37 }, true)
  setArrow(orders[2], { x: 5, z: 18 }, null, true)
  setArrow(orders[3], { x: 32, z: 10 }, null, true)
  setArrow(orders[4], raidPost, { x: 43, z: -43 }, true)
  orders[4].wait = 20
  return orders
}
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
  ['rifleman', 'riflemen'],
  ['raider', 'raiders'],
  ['man with a machine gun', 'men with a machine gun'],
  ['marksman', 'marksmen'],
  ['man in reserve', 'men in reserve'],
]
const words = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten']
export function observed(s, seed, all = false) {
  const squads = []
  for (const u of s.units) if (u.side) (squads[u.squad] ??= []).push(u)
  const known = squads.filter(Boolean)
  // Guns are the easiest thing to spot; the second group is luck.
  const order = known.map((men, i) => ({ men, k: ((seed >>> 3) * 31 + i * 17) % 11 })).sort((a, b) => a.k - b.k)
  return (all ? order : order.slice(0, Math.min(2, Math.max(1, known.length - 1)))).map(({ men }) => {
    const x = men.reduce((t, u) => t + u.x, 0) / men.length,
      z = men.reduce((t, u) => t + u.z, 0) / men.length
    const site = objectives.reduce((a, b) => (Math.abs(a.x - x) < Math.abs(b.x - x) ? a : b))
    return { men, x, z, text: (words[men.length] ?? men.length) + ' ' + arms[men[0].role][men.length === 1 ? 0 : 1] + ' behind the ' + site.site }
  })
}
