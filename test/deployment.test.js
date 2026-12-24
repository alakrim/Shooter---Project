import test from 'node:test'
import assert from 'node:assert/strict'
import { advance, create, step } from '../src/battle.js'
import { distance, field, move, objectives, raidPost } from '../src/navigation.js'
import { basePlan, goals, holdPlan, manArrow, raidPlan, setArrow, stand, takePlan } from '../src/orders.js'
import { match, valid } from '../src/match.js'
import { snapshot, receive } from '../src/protocol.js'
import { validPacket } from '../src/lan.js'

const theirs = goals('bases')
// A plan with a bend in every arrow.
function bent() {
  const orders = basePlan()
  for (const p of orders) if (p.flag) setArrow(p, raidPost, { x: p.x, z: 4 }, theirs)
  return orders
}

test('red does not read player orders', () => {
  const red = create(basePlan(), 17).units.slice(25)
  for (const orders of [bent(), basePlan().map((p) => setArrow(p, null)), basePlan().map((p) => setArrow(p, { x: p.x, z: 10 }, null, theirs))]) {
    assert.ok(valid(orders))
    assert.deepEqual(create(orders, 17).units.slice(25), red)
  }
})
test('every plan on the table sends its squads where the arrows point', () => {
  for (const [mode, place, orders] of [['raid', null, raidPlan()], ['hold', null, holdPlan()], ...objectives.flatMap((o) => [['hold', o.name, holdPlan(25, o.name)], ['take', o.name, takePlan(25, o.name)]])]) {
    const s = create(orders, 17, 25, { mode, place })
    for (const q of s.teams.filter((q) => !q.side)) {
      const goal = s.flags.find((f) => f.side)
      assert.equal(q.job, orders[q.k].flag ? 'attack' : 'hold')
      if (q.job === 'attack') assert.ok(distance(q.door.out, goal) < 24)
    }
  }
})
test('deployment limits, finite map points and the one bend are enforced by co-op', () => {
  const orders = basePlan()
  const point = { x: field.deployX, z: -field.rear }
  setArrow(orders[2], point, { x: -19, z: 5 }, theirs)
  assert.ok(valid(orders))
  for (const via of [[point, point, point], [null], [{ x: 0, z: Infinity }], [{ x: NaN, z: 1 }], [{ x: 500, z: 0 }], {}]) {
    orders[2].via = via
    assert.equal(valid(orders), false)
  }
  const v = { x: 0, z: 0 }
  move(v, 1000, -1000)
  assert.deepEqual(v, { x: field.x, z: -field.z })
})
test('a plan from the other device cannot put a man out of bounds, behind the wrong flag or against a rule', () => {
  const spoil = (change) => {
    const orders = JSON.parse(JSON.stringify(basePlan()))
    assert.ok(valid(orders))
    change(orders[0], orders)
    return valid(orders)
  }
  const watch = { x: -48, z: 35, yaw: 1 }
  assert.ok(spoil((p) => (p.slots[0].watch = watch)))
  assert.ok(spoil((p) => (p.slots[0].order = manArrow({ x: 3, z: 9 }, { x: 5, z: 20 }, theirs))))
  assert.ok(spoil((p) => (p.slots[0].order = manArrow(raidPost, null, theirs))))
  for (const change of [
    (p) => (p.slots[0].dz = -30),
    (p) => (p.slots[0].dx = 'far'),
    (p) => (p.slots[0].watch = { ...watch, x: 99 }),
    (p) => (p.slots[0].watch = { ...watch, z: 88 }),
    (p) => (p.slots[0].watch = { ...watch, yaw: Infinity }),
    (p) => (p.slots[0].order = {}),
    (p) => (p.slots[0].order = null),
    (p) => (p.slots[0].order = { flag: 'A' }),
    (p) => (p.slots[0].order = { target: { x: 200, z: 0 } }),
    (p) => (p.slots[0].order = { flag: 'D', via: [{ x: 0 }] }),
    (p) => (p.slots.length = 0) || delete p.slots,
    (p) => (p.flag = 'Q'),
    (p) => delete p.flag,
    (p) => (p.tactic = 'unsupported'),
    (p) => (p.wait = 13),
    (p) => (p.how = 'loudly'),
    (p, all) => all.pop(),
  ])
    assert.equal(spoil(change), false, String(change))
})
test('manual travel and swaps keep the next waypoint in sync with a guest', () => {
  const orders = bent()
  const host = create(orders, 31),
    guest = create(orders, 39)
  const u = host.units[2]
  const [, ...rest] = u.waypoints
  Object.assign(u, u.waypoints[0])
  advance(host, { 2: { x: 0, z: 0, yaw: 0, pitch: 0 } })
  assert.deepEqual(u.waypoints, rest)
  const state = snapshot(host)
  receive(guest, state)
  receive(guest, state)
  assert.deepEqual(guest.units[2].waypoints, rest)
  const packet = match(orders).initial()[1]
  assert.equal(validPacket(packet, true), true)
  packet.state.turns[2] = -2
  assert.equal(validPacket(packet, true), false)
})
test('a man with his own orders leaves the squad for them, by the bend, and stays there', () => {
  const orders = basePlan(10)
  const [there, back] = orders[2].slots
  Object.assign(there, stand(orders[2], -6, 0))
  there.order = manArrow({ x: -40, z: 20 }, { x: -30, z: 30 }, theirs)
  const s = create(orders, 23, 10)
  const [runner, guard] = s.units.filter((u) => !u.side && u.squad === 2)
  assert.equal(runner.waypoints.length, 1)
  for (const u of s.units) if (u !== runner && u !== guard) u.hp = 0
  s.alive = [2, 1]
  for (let i = 0; i < 40 / step; i++) advance(s)
  assert.ok(distance(runner, there.order.target) < 1, 'he is where the arrow points')
  assert.ok(distance(guard, { x: orders[2].x + back.dx, z: orders[2].z + back.dz }) < 1.5, 'the other one never left')
})
test('a routed hold reaches the last stop and stays', () => {
  const orders = basePlan()
  orders[0] = { ...orders[0], x: -60, z: 34 }
  setArrow(orders[0], { x: -65, z: 10 }, { x: -66, z: 21 }, theirs)
  const s = create(orders, 17)
  const unit = s.units[2]
  for (const u of s.units) if (u !== unit) u.hp = 0
  for (let i = 0; i < 50 / step; i++) advance(s)
  assert.equal(unit.waypoints.length, 0)
  assert.ok(distance(unit, { x: unit.gx, z: unit.gz }) < 1)
  assert.ok(distance(unit, orders[0].via[1]) < 6)
})
