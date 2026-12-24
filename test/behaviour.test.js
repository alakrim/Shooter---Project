import test from 'node:test'
import assert from 'node:assert/strict'
import { advance, create, step, distance } from '../src/battle.js'
import { basePlan } from '../src/orders.js'
import { raidPost } from '../src/navigation.js'

// Soldiers should never stand upright in the open doing nothing for long:
// they find cover near their post, crouch, watch, or move to the next task.
test('bots rarely stand frozen and upright in the open', () => {
  let samples = 0,
    frozen = 0,
    sheltered = 0,
    throws = 0
  for (let i = 0; i < 6; i++) {
    const s = create(basePlan(), (i * 7919 + 13) >>> 0, 25)
    const still = new Map()
    while (s.winner === -1 && s.tick < 3600) {
      advance(s)
      for (const e of s.events) if (e.kind === 'throw') throws++
      if (s.tick % 15) continue
      for (const u of s.units) {
        if (!u.hp) continue
        const last = still.get(u.id)
        const moved =
          !last || Math.hypot(u.x - last.x, u.z - last.z) > 0.4 || Math.abs(u.yaw - last.yaw) > 0.3
        if (moved) still.set(u.id, { x: u.x, z: u.z, yaw: u.yaw, t: s.tick })
        const idle = moved ? 0 : (s.tick - last.t) * step
        samples++
        if (u.nest && distance(u, u.nest) < 1) sheltered++
        if (idle >= 5 && u.target < 0 && !u.crouch) frozen++
      }
    }
  }
  assert.ok(frozen / samples < 0.02, 'frozen ' + ((100 * frozen) / samples).toFixed(1) + '%')
  assert.ok(sheltered / samples > 0.06, 'sheltered ' + ((100 * sheltered) / samples).toFixed(1) + '%')
  assert.ok(throws > 0, 'bots use grenades')
})

// Orders from the map are kept: a squad told to hold stays on its ground, and
// one with an arrow into their flag goes there by the bend in the arrow.
test('bots keep the orders given on the map', () => {
  const orders = basePlan()
  const bend = { x: 33, z: -15 }
  const s = create(orders, 4242, 25)
  const holding = s.units.filter((u) => !u.side && u.squad === 2)
  const sent = s.units.filter((u) => !u.side && u.squad === 0)
  assert.deepEqual([orders[0].flag, orders[2].tactic], [raidPost.name, 'Hold'])
  let closest = Infinity
  for (let i = 0; i < 2400 && s.winner === -1; i++) {
    advance(s)
    closest = Math.min(closest, ...sent.filter((u) => u.hp).map((u) => distance(u, bend)))
  }
  for (const u of holding) if (u.hp > 0) assert.ok(distance(u, orders[2]) < 14, 'holder strayed')
  assert.ok(closest < 4, 'the squad never came by the bend')
})
