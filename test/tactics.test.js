import test from 'node:test'
import assert from 'node:assert/strict'
import { advance, create, plan, firstShell, visible, smokeRadius } from '../src/battle.js'
import { pathTo, preview, walkable, cover, route, move, distance } from '../src/navigation.js'
import { snapshot, receive } from '../src/protocol.js'

test('pinned flags override proximity and flank draws a traversable side route', () => {
  const orders = plan()
  const p = orders[1]
  assert.equal(route(p).name, 'B')
  p.flag = 'A'
  p.tactic = 'Flank'
  const s = create(orders, 33)
  const squad = s.units.slice(5, 10)
  const line = preview(p)
  assert.equal(line.at(-1).x, -48)
  assert.ok(line.some((pt) => pt.z < 0))
  assert.ok(squad.every((u) => u.order === 'A' && u.waypoints.length === 2))
  for (let i = 1; i < line.length; i++) assert.ok(walkable(line[i - 1], line[i]))
})

test('hold maintains the assigned post and released soldiers return to position', () => {
  const orders = plan()
  orders[2].tactic = 'Hold'
  const s = create(orders, 0)
  const guard = s.units[12],
    start = { x: guard.x, z: guard.z }
  for (let i = 0; i < 35; i++) advance(s, { 12: { x: 1, z: 0, pitch: 0, yaw: 0 } })
  assert.ok(distance(guard, start) > 2)
  for (let i = 0; i < 70; i++) advance(s)
  assert.ok(distance(guard, start) < 1)
  assert.equal(preview(orders[2]).length, 1)
})

test('a shell breaches cover in this match and updates the client collision map', () => {
  const a = create(),
    b = create(),
    remote = create()
  const barrier = cover.find((c) => c.x === 45 && c.z === 14)
  const start = { x: 45, z: 17 },
    goal = { x: 45, z: 11 }
  assert.ok(pathTo(start, goal).length > 1)
  a.tick = firstShell - 1
  a.impact = { x: 45, z: 14 }
  advance(a)
  assert.ok(a.destroyed.includes(barrier.id))
  assert.equal(pathTo(start, goal, a.obstacles).length, 1)
  assert.equal(b.obstacles.length, cover.length)
  assert.ok(!walkable(start, goal, b.obstacles))
  receive(remote, JSON.parse(JSON.stringify(snapshot(a))))
  assert.ok(walkable(start, goal, remote.obstacles))
  const through = { x: 45, z: 15 }
  move(through, 0, -1, remote.obstacles)
  assert.equal(through.z, 14)
})

test('smoke is consumed once and obstructs aim but has no bullet collision', () => {
  const s = create(plan(), 17)
  const shooter = s.units[0],
    victim = s.units[25]
  const command = { x: 0, z: 0, yaw: 0, pitch: 0, smoke: true }
  Object.assign(shooter, { x: 0, z: 8 })
  advance(s, { 0: command })
  assert.equal(shooter.smoke, 0)
  for (let i = 0; i < 45; i++) advance(s, { 0: command })
  assert.equal(s.screens.length, 1)
  const cloud = s.screens[0]
  assert.ok(smokeRadius(s, cloud) > 4)
  Object.assign(shooter, { x: 0, z: 1, cd: 0 })
  Object.assign(victim, { x: 0, z: -5, hp: 100 })
  assert.ok(visible(shooter, victim))
  assert.ok(!visible(shooter, victim, s))
  advance(s, { 0: { ...command, fire: true, pitch: -0.05, zoom: true } })
  assert.ok(victim.hp < 100)
  s.tick = cloud.birth + 270
  assert.ok(visible(shooter, victim, s))
})
