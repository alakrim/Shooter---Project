import test from 'node:test'
import assert from 'node:assert/strict'
import { advance, armsLength, create, distance, heir, inReach, lowering, mateWait } from '../src/battle.js'
import { door, doors, garrisonPosts, homePost, lanes, raidPost, tangled, way, wayCount, wire, works } from '../src/bases.js'
import { cover, pathTo, walkable } from '../src/navigation.js'
import { basePlan, goals, settle } from '../src/orders.js'
import { schemes, waiting } from '../src/staff.js'
import { whistle } from '../src/staff.js'

const quiet = { x: 0, z: 0, yaw: 0, pitch: 0 }
const battle = (seed = 3, size = 25, orders = basePlan(size)) => create(orders, seed, size, { mode: 'bases', commander: size / 5 })
// Two men alone on the field, everybody else gone.
function duel(gap = 12) {
  const s = battle()
  const a = s.units[0],
    b = s.units[25]
  for (const u of s.units) if (u !== a && u !== b) u.hp = 0
  s.alive = [1, 1]
  s.obstacles = []
  s.teams = []
  Object.assign(b, { x: 0, z: 0, gx: 0, gz: 0, yaw: Math.PI, tactic: 'Hold', cd: 0, watch: null, waypoints: [], role: 0 })
  Object.assign(a, { x: 0, z: gap, yaw: 0, cd: 0 })
  return { s, a, b }
}

test('each side has a post with its flag, turned round for the other, and four doors a man can walk through', () => {
  assert.equal(works(0).length, works(1).length)
  for (const side of [0, 1]) {
    const flag = side ? raidPost : homePost
    for (let i = 0; i < doors.length; i++) {
      const d = door(side, i)
      assert.ok(walkable(d.out, d.at, cover), `${d.name} ${side} outside`)
      const path = pathTo(d.out, flag, cover)
      assert.ok(distance(path.at(-1), flag) < 0.2)
      // Nobody can shoot at the pole from outside a door.
      assert.equal(walkable(d.out, flag, cover), false)
    }
    for (const p of garrisonPosts(side)) assert.ok(distance(p, flag) < 14)
  }
})

test('the wire is slow, and every way through it is a lane', () => {
  for (const w of wire) assert.ok(tangled((w.x0 + w.x1) / 2, w.z))
  for (let i = 0; i < wayCount; i++)
    for (const side of [0, 1]) for (const p of way(side, i).points) assert.equal(tangled(p.x, p.z), false)
  const mid = wire.find((w) => w.side === 0 && w.x1 - w.x0 > 8)
  const gaps = lanes({ x: (mid.x0 + mid.x1) / 2, z: 30 }, { x: (mid.x0 + mid.x1) / 2, z: 5 })
  assert.equal(gaps.length, 2)
  assert.ok(gaps.every((p) => !tangled(p.x, p.z)))
  const { s, a } = duel(30)
  s.units[25].hp = 1
  Object.assign(s.units[25], { x: 60, z: -60 })
  Object.assign(a, { x: (mid.x0 + mid.x1) / 2, z: mid.z + 0.9 })
  const run = { ...quiet, z: 1, sprint: true }
  for (let i = 0; i < 30; i++) advance(s, { 0: run })
  assert.equal(a.sprinting, false)
  assert.ok(mid.z + 0.9 - a.z < 1.6)
  assert.ok(a.loud > 10)
})

test('a crouching man is noticed later than a walking one, and nobody is noticed at once', () => {
  const after = (input, calm = true) => {
    const { s, b } = duel(13)
    b.alertUntil = calm ? -1 : 1e9
    for (let i = 1; i < 200; i++) {
      s.units[0].z = 13
      s.units[0].x = 0
      advance(s, { 0: { ...quiet, ...input } })
      if (b.target === 0) return i
    }
    return 200
  }
  const upright = after({ z: 1 }),
    low = after({ z: 1, crouch: true })
  assert.ok(upright > 15, 'seen after ' + upright)
  assert.ok(low > upright * 1.3, low + ' against ' + upright)
  assert.ok(after({ z: 1 }, false) < upright)
})

test('running is heard behind a man’s back, creeping is not', () => {
  const heard = (input) => {
    const { s, a, b } = duel(-8)
    a.yaw = Math.PI
    for (let i = 0; i < 40; i++) {
      Object.assign(a, { x: 0, z: -8 })
      advance(s, { 0: { ...quiet, yaw: Math.PI, ...input } })
      if (b.heard) return true
    }
    return false
  }
  assert.equal(heard({ z: 1, sprint: true }), true)
  assert.equal(heard({ z: 1, crouch: true }), false)
})

test('a blade from behind is silent and final, from the front it is a fight', () => {
  const { s, a, b } = duel(1.2)
  b.yaw = 0
  Object.assign(b, { suppression: 0 })
  assert.equal(inReach(s, a), b)
  s.teams = [{ side: 0, k: 9, men: [], job: 'hold', phase: 'gone', since: 0 }]
  advance(s, { 0: { ...quiet, fire: true }, 25: { ...quiet, yaw: 0 } })
  assert.equal(b.hp, 0)
  assert.ok(s.events.some((e) => e.kind === 'stab' && e.id === 0))
  assert.equal(s.events.some((e) => e.kind === 'shot'), false)
  const two = duel(1.2)
  two.s.teams = s.teams
  two.b.yaw = Math.PI
  advance(two.s, { 0: { ...quiet, fire: true }, 25: { ...quiet, yaw: Math.PI } })
  assert.ok(two.b.hp > 0 && two.b.hp < two.b.maxHp)
  assert.ok(armsLength < 2)
})

test('squads told to wait start on the whistle, and the whistle is blown once', () => {
  const orders = basePlan(25)
  orders[0].wait = -1
  const s = battle(5, 25, orders)
  const rifles = s.teams.find((q) => !q.side && q.k === 0)
  assert.equal(rifles.phase, 'await')
  assert.equal(waiting(s, 0), 1)
  for (let i = 0; i < 90; i++) advance(s)
  assert.equal(rifles.phase, 'await')
  assert.equal(whistle(s, 0, s.units[5]), true)
  assert.equal(whistle(s, 0, s.units[5]), false)
  for (let i = 0; i < 30; i++) advance(s)
  assert.equal(rifles.phase, 'march')
  assert.equal(waiting(s, 0), 0)
})

test('squads left at home man the parapet and the doors, each man his own place', () => {
  for (const size of [15, 25, 50]) {
    const orders = basePlan(size)
    const home = orders.filter((o) => o.tactic === 'Hold' && distance(o, homePost) < 12)
    const places = home.flatMap((o) => o.slots.filter((v) => v.watch).map((v) => v.watch))
    assert.ok(places.length >= Math.min(garrisonPosts(0).length, home.length * (size / 5)))
    for (const [i, p] of places.entries()) for (const q of places.slice(i + 1)) assert.ok(distance(p, q) > 1)
    // Moved out in front, the same men stand in the open again.
    home[0].z = 24
    settle(orders)
    assert.ok(home[0].slots.every((v) => !v.watch))
  }
})

test('there is no win in sitting still: with both flags up at first light nobody has won', () => {
  const s = battle(8)
  s.tick = s.limits.time * 30 - 1
  advance(s)
  assert.equal(s.winner, 2)
  assert.deepEqual(goals('bases'), [raidPost])
})

test('either flag can end the battle, and the bell is only heard on the side that owns it', () => {
  for (const side of [0, 1]) {
    const s = battle(9)
    const f = s.flags.find((v) => v.side !== side)
    const man = s.units.find((u) => u.side === side)
    for (const u of s.units) if (u.side !== side) Object.assign(u, { x: 60, z: 60 - (u.id % 25) })
    const inputs = Object.fromEntries(s.units.map((u) => [u.id, { ...quiet }]))
    Object.assign(man, { x: f.x, z: f.z })
    advance(s, inputs)
    assert.deepEqual(s.events.filter((e) => e.kind === 'alarm').map((e) => e.side), [1 - side])
    for (let i = 1; i < lowering(s); i++) advance(s, inputs)
    assert.equal(s.winner, side)
  }
})

test('the enemy commander has several plans, and every one of them keeps somebody at his flag', () => {
  assert.ok(schemes.length >= 6)
  const seen = new Set()
  for (let seed = 0; seed < 60; seed++) {
    const s = battle(seed * 79190113)
    seen.add(s.command.scheme.name)
    assert.ok(s.units.filter((u) => u.side && distance(u, raidPost) < 15).length >= 4, s.command.scheme.name)
  }
  assert.equal(seen.size, schemes.length)
})

test('a mate from the same squad goes on at once, another squad has to be found', () => {
  const s = create(basePlan(), 41, 25, { mode: 'bases' })
  s.units[3].hp = 0
  const first = heir(s, 3)
  assert.ok(first.own && first.wait === mateWait)
  assert.equal(s.units[first.id].squad, s.units[3].squad)
  for (const u of s.units) if (!u.side && u.squad === s.units[3].squad) u.hp = 0
  const second = heir(s, 3)
  assert.ok(!second.own && second.wait > mateWait * 5)
  assert.ok(s.units[second.id].hp && !s.units[second.id].side)
  for (const u of s.units) if (!u.side) u.hp = 0
  assert.equal(heir(s, 3), null)
})

test('the squad that is to make a noise in the middle lies in the middle, not at home', () => {
  let s
  for (let seed = 1; !s?.teams.some((q) => q.job === 'feint'); seed++) s = battle(seed)
  const q = s.teams.find((q) => q.job === 'feint')
  for (const u of s.units) if (!u.side) Object.assign(u, { go: 1e9, x: u.x, z: 50, gx: u.x, gz: 50, watch: null, waypoints: [], tactic: 'Hold' })
  for (let i = 0; i < 1200; i++) advance(s)
  assert.equal(q.phase, 'feint')
  const men = q.men.map((id) => s.units[id]).filter((u) => u.hp)
  assert.ok(men.length && men.every((u) => Math.abs(u.z) < 9))
})
