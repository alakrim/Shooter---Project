import test from 'node:test'
import assert from 'node:assert/strict'
import { advance, create, dispatch, leaderless, runnerTime } from '../src/battle.js'
import { arrowOf, arrowOfMan, basePlan, drills, inRing, manArrow, muster, observed, resize, sentence, setArrow, settle, waits } from '../src/orders.js'
import { distance, field, homePost, objectives } from '../src/navigation.js'
import { valid } from '../src/match.js'
import { sizes } from '../src/battle.js'

test('an arrow means the same thing after it is written down and read back', () => {
  const at = { x: 0, z: 40 }
  for (const o of objectives) {
    const order = setArrow({ ...at }, { x: o.x + 2, z: o.z - 3 }, { x: 5, z: 20 }, objectives)
    assert.equal(order.tactic, 'Advance')
    assert.equal(order.flag, o.name)
    const a = arrowOf(order)
    assert.equal(a.flag, o.name)
    assert.ok(a.bend)
    assert.match(sentence(a), new RegExp(o.site))
  }
  const hold = setArrow({ ...at }, { x: 12, z: 17.5 }, null, objectives)
  assert.equal(hold.tactic, 'Hold')
  assert.equal(arrowOf(hold).flag, null)
  assert.ok(Math.hypot(arrowOf(hold).to.x - 12, arrowOf(hold).to.z - 17.5) < 2)
  assert.equal(arrowOf(setArrow({ ...at }, null)), null)
  const man = manArrow({ x: objectives[1].x, z: objectives[1].z }, null, objectives)
  assert.equal(arrowOfMan(man, at).flag, objectives[1].name)
  assert.equal(inRing({ x: 200, z: 0 }, objectives), undefined)
})
test('every drill keeps every man apart and on our side of the wire, at any strength', () => {
  for (const name of Object.keys(drills))
    for (const n of [1, 2, 5, 10]) {
      const at = { x: -20, z: 42 },
        slots = muster(at, n, name)
      slots.forEach((a, i) => {
        assert.ok(Math.abs(at.x + a.dx) <= field.deployX && at.z + a.dz >= field.front && at.z + a.dz <= field.rear)
        for (const b of slots.slice(i + 1)) assert.ok(Math.hypot(a.dx - b.dx, a.dz - b.dz) > 0.6, name + ' ' + n)
      })
    }
})
test('the opening plan is legal at every strength and men start where they were put', () => {
  const orders = basePlan(sizes[0])
  for (const n of sizes) {
    settle(resize(orders, n))
    assert.ok(valid(orders), 'size ' + n)
    const s = create(orders, 9, n)
    for (const u of s.units.filter((v) => !v.side)) {
      const o = orders[u.squad]
      // With every loophole taken the rest stand round the pole.
      if (o.tactic === 'Hold' && !o.via && !u.watch) assert.ok(distance(u, homePost) < 9)
      else assert.ok(o.slots.some((v) => Math.hypot(o.x + v.dx - u.x, o.z + v.dz - u.z) < 0.7))
    }
  }
  orders[0].wait = 13
  assert.ok(!valid(orders), 'only agreed start times')
  orders[0].wait = waits[1]
  assert.ok(valid(orders))
})
test('nobody moves or fires before the whistle, and a held squad waits its turn', () => {
  const orders = basePlan(25)
  const s = create(orders, 31, 25, { zero: 4, commander: 5 })
  const from = s.units.map((u) => ({ x: u.x, z: u.z, ammo: u.ammo }))
  const gone = (squad) => Math.max(...s.units.filter((u) => !u.side && u.squad === squad && u.hp).map((u) => Math.hypot(u.x - from[u.id].x, u.z - from[u.id].z)))
  for (let i = 0; i < s.zero; i++) advance(s)
  for (const u of s.units) {
    // Theirs may still shuffle about behind their own walls.
    assert.ok(Math.hypot(u.x - from[u.id].x, u.z - from[u.id].z) < (u.side ? 4 : 0.8))
    assert.equal(u.ammo, from[u.id].ammo)
  }
  for (let i = 0; i < 300; i++) advance(s)
  assert.ok(gone(1) > 8, 'first wave ' + gone(1))
  assert.ok(gone(0) < 4, 'second wave ' + gone(0))
})
test('the seconds before the whistle do not come out of the battle', () => {
  const s = create(basePlan(5), 3, 5, { zero: 4 })
  s.limits.time = 2
  for (let i = 0; i < s.zero + 59; i++) advance(s)
  assert.equal(s.winner, -1)
  advance(s)
  assert.notEqual(s.winner, -1)
})
test('orders travel at the speed of a runner and die with the officer', () => {
  const s = create(basePlan(25), 5, 25, { zero: 0, commander: 5 })
  assert.equal(s.units[5].officer, true)
  assert.equal(runnerTime(s, 1), 0)
  const far = runnerTime(s, 0)
  assert.ok(far > 8 && far < 40, 'runner ' + far)
  const delay = dispatch(s, 0, { tactic: 'Hold' })
  assert.equal(delay, far)
  let heard = -1
  for (let i = 0; i < 45 * 30 && heard < 0; i++) {
    advance(s)
    if (s.events.some((e) => e.kind === 'orders' && e.squad === 0)) heard = i
  }
  assert.ok(Math.abs(heard - far * 30) < 4)
  assert.ok(s.units.filter((u) => !u.side && u.squad === 0 && u.hp).every((u) => u.tactic === 'Hold'))

  s.units[5].hp = 0
  s.units[5].death = s.tick
  advance(s)
  assert.ok(leaderless(s, 0))
  assert.equal(dispatch(s, 4, { tactic: 'Hold' }), -1)
  const events = []
  for (let i = 0; i < 240; i++) {
    advance(s)
    events.push(...s.events.filter((e) => e.kind === 'command' && !e.side))
  }
  assert.equal(events.length, 1)
  assert.ok(!leaderless(s, 0))
})
test('the observer reports some of the enemy, a photograph shows all of them', () => {
  const s = create(basePlan(25), 77, 25)
  const some = observed(s, 77),
    all = observed(s, 77, true)
  assert.ok(some.length >= 1 && some.length < all.length)
  assert.equal(all.reduce((n, g) => n + g.men.length, 0), 25)
  assert.deepEqual(observed(s, 77).map((g) => g.text), some.map((g) => g.text))
})
