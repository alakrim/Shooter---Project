import test from 'node:test'
import assert from 'node:assert/strict'
import { advance, create, distance, sizes } from '../src/battle.js'
import { objectives, raidPost } from '../src/navigation.js'
import { manArrow, openingPlan, raidPlan, setArrow } from '../src/orders.js'
import { command } from '../src/command.js'

test('the rear post sits beyond all spawn points at every strength and has two flanking routes', () => {
  for (const size of sizes) {
    const s = create(raidPlan(size), 612, size, { raid: true })
    assert.deepEqual(s.flags.map((f) => f.name), ['D'])
    assert.equal(s.flags[0].owner, 1)
    assert.ok(s.units.every((u) => u.z > raidPost.z + 7))
    const attackers = s.units.filter((u) => !u.side && distance({ x: u.gx, z: u.gz }, raidPost) < 7)
    assert.ok(attackers.some((u) => u.waypoints[0].x < -15))
    assert.ok(attackers.some((u) => u.waypoints[0].x > 35 && u.go > 0))
    assert.ok(s.units.some((u) => u.side && u.watch))
  }
})

test('old flag locations are ordinary ground in a raid, and still active in a single battle', () => {
  for (const o of objectives) {
    assert.equal(setArrow({}, o, null, true).tactic, 'Hold')
    assert.equal(manArrow(o, null, true).action, 'defend')
    assert.equal(setArrow({}, o).flag, o.name)
    assert.equal(manArrow(o).flag, o.name)
  }
  assert.equal(create(openingPlan(), 5).flags.length, 3)
})

test('a patrol crosses the rear trench, then the reserves respond only to the post alarm', () => {
  const s = create(raidPlan(5), 1, 5, { raid: true })
  const patrol = s.units[6]
  const reserve = s.units[9]
  s.tick = 480
  command(s)
  assert.ok(patrol.gx * patrol.x < 0)
  assert.equal(reserve.gz, reserve.z)
  s.flags[0].alarm = s.tick
  command(s)
  assert.equal(reserve.gz, reserve.z)
  s.tick += 60
  command(s)
  for (const u of [patrol, reserve]) {
    assert.ok(distance({ x: u.gx, z: u.gz }, raidPost) < 7)
    assert.equal(u.watch, null)
  }
})

test('one or more raiders need eight seconds, a defender pauses capture, and leaving loses ground', () => {
  const s = create(raidPlan(5), 1, 5, { raid: true })
  const f = s.flags[0]
  const inputs = s.units.map(() => ({ x: 0, z: 0, yaw: 0, pitch: 0 }))
  const wait = (ticks) => {
    for (let i = 0; i < ticks; i++) advance(s, inputs)
  }
  const stand = (id, offset) => Object.assign(s.units[id], { x: f.x + offset, z: f.z })
  stand(0, -2)
  stand(1, 2)
  wait(120)
  assert.equal(s.score[0], 50)
  stand(5, 0)
  wait(20)
  assert.ok(f.contested)
  assert.equal(s.score[0], 50)
  stand(5, 20)
  stand(0, -20)
  stand(1, -22)
  wait(10)
  assert.equal(f.held[0], 100)
  stand(0, 0)
  wait(139)
  assert.equal(s.winner, -1)
  wait(1)
  assert.equal(s.winner, 0)
  assert.equal(f.owner, 0)
})

test('a raid requires the post even with all defenders down, and defenders win on timeout', () => {
  const s = create(raidPlan(5), 4, 5, { raid: true })
  for (const u of s.units) if (u.side) u.hp = 0
  s.alive[1] = 0
  advance(s)
  assert.equal(s.winner, -1)
  s.tick = s.limits.time * 30 - 1
  advance(s)
  assert.equal(s.winner, 1)
})

test('the first approach is quiet and a single alarm opens the next artillery window', async () => {
  const { firstShell, shellTick } = await import('../src/battle.js')
  const s = create(raidPlan(5), 1, 5, { raid: true })
  const inputs = s.units.map(() => ({ x: 0, z: 0, yaw: 0, pitch: 0 }))
  s.tick = firstShell - 51
  advance(s, inputs)
  assert.equal(s.impact, null)
  const f = s.flags[0]
  Object.assign(s.units[0], { x: f.x, z: f.z })
  advance(s, inputs)
  assert.equal(s.events.filter((e) => e.kind === 'alarm').length, 1)
  s.tick = shellTick(1) - 51
  advance(s, inputs)
  assert.equal(s.events.filter((e) => e.kind === 'alarm').length, 0)
  assert.ok(s.impact)
})
