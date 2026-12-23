import test from 'node:test'
import assert from 'node:assert/strict'
import { advance, create, step, roles } from '../src/battle.js'
import { formations } from '../src/formations.js'
import { distance, preview, walkable, field, plan, move } from '../src/navigation.js'
import { match, valid } from '../src/match.js'
import { snapshot, receive } from '../src/protocol.js'
import { validPacket } from '../src/lan.js'

test('each plan plots clear paths from valid positions, and red does not read player orders', () => {
  const red = create(plan(), 17).units.slice(25)
  for (const preset of formations) {
    const orders = preset.orders()
    assert.ok(valid(orders))
    const s = create(orders, 17)
    assert.deepEqual(s.units.slice(25), red)
    orders.forEach((p, i) => {
      const path = preview(p, roles[i].hold)
      for (let j = 1; j < path.length; j++)
        assert.ok(walkable(path[j - 1], path[j]), preset.name + ' ' + roles[i].name)
      const soldier = s.units[i * 5 + 2]
      assert.ok(distance(path.at(-1), { x: soldier.gx, z: soldier.gz }) < 0.6)
      if (p.via?.length || p.flag) assert.equal(soldier.locked, true)
    })
  }
  const a = formations[1].orders()
  a[0].via[0].x = 0
  assert.notEqual(formations[1].orders()[0].via[0].x, 0)
})
test('new deployment limits, finite map points and two-turn limit are enforced by co-op', () => {
  const orders = plan()
  const point = { x: field.deployX, z: -field.rear }
  orders[0] = { x: -field.deployX, z: field.rear, via: [point, { x: -19, z: 5 }] }
  assert.ok(valid(orders))
  for (const via of [
    [point, point, point],
    [null],
    [{ x: 0, z: Infinity }],
    [{ x: NaN, z: 1 }],
    [{ x: 500, z: 0 }],
    {},
  ]) {
    orders[0].via = via
    assert.equal(valid(orders), false)
  }
  const v = { x: 0, z: 0 }
  move(v, 1000, -1000)
  assert.deepEqual(v, { x: field.x, z: -field.z })
})
test('manual travel and swaps keep the next waypoint in sync with a guest', () => {
  const orders = formations[1].orders()
  const host = create(orders, 31),
    guest = create(orders, 39)
  const u = host.units[2]
  const second = u.waypoints[1]
  Object.assign(u, u.waypoints[0])
  advance(host, { 2: { x: 0, z: 0, yaw: 0, pitch: 0 } })
  assert.deepEqual(u.waypoints, [second])
  const state = snapshot(host)
  receive(guest, state)
  receive(guest, state)
  assert.deepEqual(guest.units[2].waypoints, [second])
  const packet = match(orders).initial()[1]
  assert.equal(validPacket(packet, true), true)
  packet.state.routes[2][1] = -2
  assert.equal(validPacket(packet, true), false)
})
test('a routed hold reaches the last stop and does not rotate away from it', () => {
  const orders = plan()
  orders[0] = {
    x: -66,
    z: 34,
    tactic: 'Hold',
    via: [
      { x: -66, z: 21 },
      { x: -65, z: 10 },
    ],
  }
  const s = create(orders, 17)
  const unit = s.units[2]
  for (const u of s.units) if (u !== unit) u.hp = 0
  for (let i = 0; i < 50 / step; i++) advance(s)
  assert.equal(unit.waypoints.length, 0)
  assert.ok(distance(unit, orders[0].via[1]) < 1)
})
test('only the mobile reserve of an unpinned squad can leave a captured flag', () => {
  const orders = plan()
  orders[1].flag = 'B'
  const s = create(orders, 4)
  s.tick = 1440 - 7
  for (const flag of s.flags.slice(0, 2)) {
    flag.owner = 0
    flag.meter = 1
  }
  for (let i = 0; i < 9; i++) advance(s)
  assert.equal(s.units[2].order, 'C')
  assert.equal(s.units[0].order, 'A')
  assert.equal(s.units[7].order, 'B')
  assert.equal(s.flags[0].held[0], 9)
  assert.ok(Math.abs(s.score[0] - 18 * step) < 1e-8)
})
