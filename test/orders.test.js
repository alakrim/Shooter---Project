import test from 'node:test'
import assert from 'node:assert/strict'
import { create, lead, plan, advance, weapons, distance } from '../src/battle.js'
import { valid } from '../src/match.js'
import { sprintFactor } from '../src/arsenal.js'
import { watchAt } from '../src/watch.js'
import { firingLanes, pixel, groundPoint, mapTilt } from '../src/recon.js'
import { newCampaign, currentPlan, setup } from '../src/campaign.js'

function runCourse() {
  const s = create(plan(), 17, 5),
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
  const s = create(plan(), 17),
    p = s.units[0]
  Object.assign(p, { x: 45, z: 14.82 })
  for (let i = 0; i < 30; i++) advance(s, { 0: { x: 0, z: 1, yaw: 0, pitch: 0, sprint: true } })
  assert.equal(p.stamina, 1)
})
test('individual orders override a squad route and hold the specified stance and bearing', () => {
  const orders = plan()
  const watch = watchAt({ x: -48, z: 35 }, 1.04, true)
  orders[0].via = [{ x: -18, z: 8 }]
  orders[0].slots = [{ dx: 1, dz: 0, watch }]
  assert.ok(valid(orders))
  const s = create(orders, 17, 10),
    [a, b] = s.units
  assert.equal(a.waypoints.length, 0)
  assert.ok(b.waypoints.length > 0)
  for (let i = 0; i < 205; i++) advance(s)
  assert.ok(distance(a, watch) < 0.2)
  assert.ok(a.crouch)
  assert.ok(Math.abs(a.yaw - watch.yaw) < 0.05)
  assert.ok(distance(b, watch) > 5)
  for (const invalid of [{ x: 99 }, { z: 88 }, { yaw: Infinity }, { low: 'yes' }]) {
    orders[0].slots[0].watch = { ...watch, ...invalid }
    assert.ok(!valid(orders))
  }
  orders[0].slots = [{ dx: 0, dz: -30 }]
  assert.ok(!valid(orders))
})

test('the 3D projection round-trips taps on crater floors, ridges and trench walls', () => {
  const view = { x: 0, z: 0, w: 144, h: 132, tilt: mapTilt }
  for (let z = -49; z < 52; z += 0.89)
    for (let x = -66; x < 66; x += 1.67) {
      const pos = { x, z }
      const picked = groundPoint(view, ...pixel(view, pos))
      assert.ok(distance(picked, pos) < 0.004, JSON.stringify({ pos, picked }))
    }
})
test('live acquisition and the guard overlay agree about a parapet and a rear approach', () => {
  const watch = { x: 22, z: -14.12, yaw: 0, low: false }
  const view = { x: 22, z: -19, w: 4, h: 4, tilt: 0 }
  for (const [yaw, low, seen] of [
    [0, false, true],
    [0, true, false],
    [Math.PI, false, false],
  ]) {
    const point = { ...watch, yaw, low }
    const lane = firingLanes(point, 0, 9, view, 0)
    assert.equal(!!lane.cells[40], seen)
    const orders = plan()
    orders[0].slots = [{ dx: 0, dz: 0, watch: point }]
    const s = create(orders, 91, 5)
    const [guard] = s.units,
      enemy = s.units[5]
    Object.assign(guard, { ...point, crouch: low })
    Object.assign(enemy, { x: 22, z: -19 })
    s.tick = 7
    advance(s, { 5: { x: 0, z: 0, pitch: 0, yaw: Math.PI } })
    assert.equal(guard.target, seen ? 5 : -1)
    lead(s, 0)
    assert.equal(guard.crouch, low)
    assert.equal(guard.yaw, yaw)
  }
})
test('campaign muster keeps a named soldier’s post even when the squad has a different destination', () => {
  const c = newCampaign(441)
  const plan = currentPlan(c)
  const [id, post] = Object.entries(plan.posts)[0]
  post.watch = watchAt({ x: -36, z: 22 }, -0.45, true)
  const copy = JSON.parse(JSON.stringify(c))
  const s = create(setup(copy), 34)
  const guard = s.units.find((u) => u.ref === Number(id))
  assert.deepEqual(guard.watch, post.watch)
  assert.equal(guard.tactic, 'Hold')
})
