import test from 'node:test'
import assert from 'node:assert/strict'
import { create, lead, advance, weapons, distance, identified } from '../src/battle.js'
import { sprintFactor } from '../src/arsenal.js'
import { inArc } from '../src/watch.js'
import { newCampaign, currentPlan, setup } from '../src/campaign.js'
import { basePlan, setArrow, stand } from '../src/orders.js'

function runCourse() {
  const s = create(basePlan(), 17, 5),
    p = s.units[0]
  Object.assign(p, { x: 66, z: 54 })
  s.obstacles = []
  const drive = (frames, keys = {}) => {
    for (let i = 0; i < frames; i++)
      advance(s, { 0: { yaw: 0, pitch: 0, x: 0, z: 1, sprint: true, ...keys } })
  }
  return { p, drive }
}
test('rifle sprint ramps up, exhausts, then recovers at rest', () => {
  const { p, drive } = runCourse()
  drive(1)
  assert.equal(p.sprinting, false)
  const v = -p.vz
  drive(30)
  assert.ok(p.sprinting && -p.vz > v * 2 && p.stamina < 1)
  drive(119)
  assert.ok(p.exhausted && !p.sprinting)
  drive(75, { z: 0 })
  assert.ok(!p.exhausted && !p.walking && p.stamina > 0.37)
  drive(10)
  assert.ok(p.sprinting)
})
test('heavy guns, a solid wall, ADS, lateral steps and crouching prevent sprint', () => {
  const heavy = runCourse()
  heavy.p.weapon = weapons.findIndex((w) => !sprintFactor(w))
  heavy.drive(30)
  assert.equal(heavy.p.stamina, 1)
  for (const action of [{ zoom: true }, { x: 1, z: 0 }, { fire: true }, { crouch: true }, { z: -1 }]) {
    const { p, drive } = runCourse()
    drive(14)
    assert.ok(p.sprinting)
    drive(1, action)
    assert.ok(!p.sprinting)
  }
  const s = create(basePlan(), 17),
    p = s.units[0]
  Object.assign(p, { x: 45, z: 14.82 })
  for (let i = 0; i < 30; i++) advance(s, { 0: { x: 0, z: 1, yaw: 0, pitch: 0, sprint: true } })
  assert.equal(p.stamina, 1)
})
test('a man at a loophole stays there, looking out, when his squad moves up', () => {
  const orders = basePlan(10)
  const watch = { x: -48, z: 35, yaw: 1.04 }
  setArrow(orders[4], { x: -20, z: 18 }, null, [])
  Object.assign(orders[4], { x: -44, z: 38 })
  orders[4].slots = [{ ...stand(orders[4], -4, -3), watch, hand: true }, { dx: 2, dz: 0, hand: true }]
  const s = create(orders, 17, 10),
    [a, b] = s.units.filter((u) => !u.side && u.squad === 4)
  assert.equal(a.waypoints.length, 0)
  for (let i = 0; i < 205; i++) advance(s)
  assert.ok(distance(a, watch) < 0.2)
  assert.ok(Math.abs(a.yaw - watch.yaw) < 0.6)
  assert.ok(distance(b, watch) > 9)
})

test('a guard sees over a parapet standing, not kneeling, and never behind his back', () => {
  const point = { x: 22, z: -14.12 }
  for (const [yaw, crouch, seen] of [
    [0, false, true],
    [0, true, false],
    [Math.PI, false, false],
  ]) {
    const s = create(basePlan(5), 91, 5)
    const [guard] = s.units,
      enemy = s.units[5]
    s.teams = []
    for (const u of s.units) if (u !== guard && u !== enemy) u.hp = 0
    Object.assign(guard, { ...point, gx: point.x, gz: point.z, watch: { ...point, yaw }, yaw, crouch, tactic: 'Hold', waypoints: [] })
    Object.assign(enemy, { x: 22, z: -19 })
    assert.equal(identified(guard, enemy, s) && inArc(yaw, 0, -4.88), seen)
    s.tick = 7
    for (let i = 0; i < 40 && guard.target === -1 && !crouch; i++) advance(s, { 5: { x: 0, z: 0, pitch: 0, yaw: Math.PI } })
    assert.equal(guard.target, seen ? 5 : -1)
    lead(s, 0)
    assert.equal(guard.yaw, yaw)
  }
})
test('campaign muster keeps a named soldier’s post even when the squad has a different destination', () => {
  const c = newCampaign(441)
  const plan = currentPlan(c)
  const [id, post] = Object.entries(plan.posts)[0]
  post.watch = { x: -36, z: 22, yaw: -0.45 }
  const copy = JSON.parse(JSON.stringify(c))
  const s = create(setup(copy), 34)
  const guard = s.units.find((u) => u.ref === Number(id))
  assert.deepEqual(guard.watch, post.watch)
  assert.equal(guard.tactic, 'Hold')
})
