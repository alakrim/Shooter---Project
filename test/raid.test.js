import test from 'node:test'
import assert from 'node:assert/strict'
import { advance, create, distance, lowering, sizes } from '../src/battle.js'
import { objectives, raidPost } from '../src/navigation.js'
import { goals, manArrow, openingPlan, raidPlan, setArrow } from '../src/orders.js'

const quiet = { x: 0, z: 0, yaw: 0, pitch: 0 }
const everyone = (s) => Object.fromEntries(s.units.map((u) => [u.id, { ...quiet }]))
const raid = (size = 5, seed = 1) => create(raidPlan(size), seed, size, { mode: 'raid' })

test('a raid has one flag, a garrison round it and a way in from both sides at every strength', () => {
  for (const size of sizes) {
    const s = raid(size, 612)
    assert.deepEqual(s.flags.map((f) => f.name), ['D'])
    assert.equal(s.flags[0].owner, 1)
    const attackers = s.teams.filter((q) => !q.side && q.job === 'attack')
    assert.equal(attackers.length, 3)
    const first = attackers.map((q) => s.units[q.men[0]].waypoints[0].x)
    assert.ok(Math.min(...first) < -15 && Math.max(...first) > 35)
    // Somebody is on the parapet, and nobody but the garrison is inside.
    assert.ok(s.units.some((u) => u.side && u.watch && distance(u, raidPost) < 14))
    assert.ok(s.units.every((u) => u.side || distance(u, raidPost) > 60))
  }
})

test('old flag locations are ordinary ground in a raid, and still active in a single battle', () => {
  for (const o of objectives) {
    assert.equal(setArrow({}, o, null, goals('raid')).tactic, 'Hold')
    assert.equal(manArrow(o, null, goals('raid')).action, 'defend')
    assert.equal(setArrow({}, o).flag, o.name)
    assert.equal(manArrow(o).flag, o.name)
  }
  assert.equal(setArrow({}, raidPost, null, goals('raid')).flag, raidPost.name)
  assert.equal(create(openingPlan(), 5).flags.length, 3)
})

test('the patrol walks its beat, and the bell brings the reserve to the flag', () => {
  const s = raid(25)
  for (const u of s.units) if (!u.side) Object.assign(u, { x: -40 + (u.id % 5) * 2, z: 50, gx: -40, gz: 50, go: 1e9, waypoints: [] })
  const patrol = s.units[s.teams.find((q) => q.side && q.job === 'patrol').men[0]]
  const reserve = s.teams.find((q) => q.side && q.job === 'reserve').men.map((id) => s.units[id])
  const from = patrol.x
  for (let i = 0; i < 600; i++) advance(s)
  assert.ok(Math.abs(patrol.x - from) > 12)
  assert.ok(reserve.every((u) => distance(u, raidPost) > 12 && distance(u, raidPost) < 40))
  Object.assign(s.units[0], { x: raidPost.x, z: raidPost.z, hp: 1e6 })
  for (let i = 0; i < 120; i++) advance(s, { 0: { ...quiet } })
  assert.ok(s.flags[0].alarm)
  assert.ok(reserve.some((u) => u.storm && distance({ x: u.gx, z: u.gz }, raidPost) < 7))
})

test('a flag comes down in a few seconds alone beside it, a defender stops one man, not two, and leaving loses ground', () => {
  const s = raid()
  const f = s.flags[0],
    inputs = everyone(s),
    need = lowering(s)
  const wait = (ticks) => {
    for (let i = 0; i < ticks; i++) advance(s, inputs)
  }
  const stand = (id, offset) => Object.assign(s.units[id], { x: f.x + offset, z: f.z })
  for (const u of s.units) if (u.side) Object.assign(u, { x: 60, z: -60 + u.id })
  stand(0, -2)
  stand(1, 2)
  wait(need / 2)
  // Two men do not pull a rope faster than one.
  assert.equal(s.score[0], 50)
  stand(1, -22)
  stand(5, 0)
  wait(20)
  assert.ok(f.contested)
  assert.equal(s.score[0], 50)
  // One man in a corner does not save it from two.
  stand(1, 2)
  wait(10)
  assert.ok(!f.contested)
  assert.equal(f.held[0], need / 2 + 10)
  f.held[0] = need / 2
  stand(5, 20)
  stand(0, -20)
  stand(1, -22)
  wait(10)
  assert.equal(f.held[0], need / 2 - 20)
  stand(0, 0)
  wait(need / 2 + 19)
  assert.equal(s.winner, -1)
  wait(1)
  assert.equal(s.winner, 0)
  assert.equal(f.owner, 0)
})

test('a raid is over when nobody is left to keep the post, and the garrison wins when it gets light', () => {
  const s = raid(5, 4)
  s.tick = s.limits.time * 30 - 1
  advance(s)
  assert.equal(s.winner, 1)
  const t = raid(5, 4)
  for (const u of t.units) if (u.side) u.hp = 0
  t.alive[1] = 0
  advance(t)
  assert.equal(t.winner, 0)
})

test('the guns stay silent until somebody has been heard, and the bell rings once', async () => {
  const { firstShell, shellTick } = await import('../src/battle.js')
  const s = raid()
  const inputs = everyone(s)
  s.tick = firstShell - 51
  advance(s, inputs)
  assert.equal(s.impact, null)
  const f = s.flags[0]
  Object.assign(s.units[0], { x: f.x, z: f.z })
  advance(s, inputs)
  assert.equal(s.events.filter((e) => e.kind === 'alarm').length, 1)
  s.tick = shellTick(1) - 51
  f.last = s.tick
  advance(s, inputs)
  assert.equal(s.events.filter((e) => e.kind === 'alarm').length, 0)
  assert.ok(s.impact)
})
