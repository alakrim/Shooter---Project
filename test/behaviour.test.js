import test from 'node:test'
import assert from 'node:assert/strict'
import { advance, create, plan, step, distance } from '../src/battle.js'

// Soldiers should never stand upright in the open doing nothing for long:
// they find cover near their post, crouch, watch, or move to the next task.
test('bots rarely stand frozen and upright in the open', () => {
  let samples = 0,
    frozen = 0,
    sheltered = 0,
    throws = 0
  for (let i = 0; i < 6; i++) {
    const s = create(plan(), (i * 7919 + 13) >>> 0, 25)
    const still = new Map()
    while (s.winner === -1 && s.tick < 2400) {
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
  assert.ok(frozen / samples < 0.08, 'frozen ' + ((100 * frozen) / samples).toFixed(1) + '%')
  assert.ok(sheltered / samples > 0.04, 'sheltered ' + ((100 * sheltered) / samples).toFixed(1) + '%')
  assert.ok(throws > 0, 'bots use grenades')
})

// Orders from the map are kept: a holding squad stays on its ground, and a
// squad pinned to a flag goes for that flag rather than the nearest one.
test('bots keep the orders given on the map', () => {
  const orders = plan()
  orders[0] = { ...orders[0], tactic: 'Hold' }
  orders[1] = { ...orders[1], tactic: 'Advance', flag: 'C' }
  const s = create(orders, 4242, 25)
  const holding = s.units.filter((u) => u.side === 0 && u.squad === 0)
  const pinned = s.units.filter((u) => u.side === 0 && u.squad === 1)
  const startDistance = Math.min(...pinned.map((u) => Math.hypot(u.x - 48, u.z + 7)))
  for (let i = 0; i < 900 && s.winner === -1; i++) advance(s)
  for (const u of holding)
    if (u.hp > 0) assert.ok(Math.hypot(u.x - orders[0].x, u.z - orders[0].z) < 14, 'holder strayed')
  const alive = pinned.filter((u) => u.hp > 0)
  if (alive.length) {
    const closest = Math.min(...alive.map((u) => Math.hypot(u.x - 48, u.z + 7)))
    assert.ok(closest < startDistance - 15, 'pinned squad did not move on C')
  }
  for (const u of pinned) assert.equal(u.order, 'C')
})

// The dead hunt by sound: a rifle shot nearby wakes a lying body and draws it.
test('gunfire wakes the dead lying nearby and they come for the living', () => {
  const s = create(
    {
      blue: [{ order: { x: 0, z: 40, tactic: 'Hold' }, members: [{ role: 0 }, { role: 0 }] }, ...Array.from({ length: 4 }, () => ({ order: { x: 0, z: 45, tactic: 'Hold' }, members: [] }))],
      enemy: { count: 2, risen: 3, lying: 3 },
    },
    9,
  )
  const dead = s.units.filter((u) => u.kind === 'risen')
  const shooter = s.units[0]
  dead.forEach((u, i) => {
    u.x = shooter.x - 4 + i * 4
    u.z = shooter.z - 18
    u.gx = u.x
    u.gz = u.z
  })
  assert.ok(dead.every((u) => u.dormant))
  for (let i = 0; i < 20; i++) advance(s)
  assert.ok(dead.every((u) => u.dormant), 'quiet soldiers 18 m away do not wake them')
  shooter.target = -1
  const input = { fire: true, yaw: Math.PI, pitch: 0, x: 0, z: 0 }
  for (let i = 0; i < 100; i++) advance(s, { [shooter.id]: input })
  assert.ok(dead.some((u) => !u.dormant), 'gunfire woke the dead')
  const woke = dead.filter((u) => !u.dormant)
  const before = woke.map((u) => distance(u, shooter))
  for (let i = 0; i < 120; i++) advance(s, { [shooter.id]: { x: 0, z: 0, yaw: Math.PI, pitch: 0 } })
  woke.forEach((u, i) => assert.ok(!u.hp || distance(u, shooter) < before[i], 'risen closed in'))
})
