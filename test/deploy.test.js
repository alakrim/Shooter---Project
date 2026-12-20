import test from 'node:test'
import assert from 'node:assert/strict'
import { shapes, formation, settle, spacings } from '../src/deploy.js'
import { create, plan, advance } from '../src/battle.js'
import { field } from '../src/navigation.js'
import { valid } from '../src/match.js'

test('every drill formation gives each soldier a distinct spot inside the deployment zone', () => {
  const anchor = { x: -20, z: 40 }
  for (const name of Object.keys(shapes))
    for (const { gap } of spacings)
      for (const n of [1, 5, 10]) {
        const spots = formation(name, anchor, n, gap)
        assert.equal(spots.length, n)
        for (const o of spots) {
          const x = anchor.x + o.dx,
            z = anchor.z + o.dz
          assert.ok(Math.abs(x) <= field.deployX && z >= field.front && z <= field.rear, name)
        }
        const keys = new Set(spots.map((o) => Math.round(o.dx * 4) + ',' + Math.round(o.dz * 4)))
        assert.ok(keys.size >= Math.ceil(n * 0.8), name + ' ' + n)
      }
  // Drops outside the zone are pulled back to its edge.
  const edge = settle({ x: 60, z: 30 }, 30, -20)
  assert.ok(60 + edge.dx <= field.deployX && 30 + edge.dz >= field.front)
})

test('skirmish soldiers start exactly where they were placed and hold there', () => {
  const orders = plan()
  orders[0].tactic = 'Hold'
  orders[0].slots = formation('Wedge', orders[0], 5, 2)
  assert.ok(valid(orders))
  const s = create(orders, 77, 25)
  const squad = s.units.filter((u) => u.side === 0 && u.squad === 0)
  squad.forEach((u, i) => {
    assert.ok(Math.hypot(u.x - (orders[0].x + orders[0].slots[i].dx), u.z - (orders[0].z + orders[0].slots[i].dz)) < 0.6)
  })
  for (let i = 0; i < 150; i++) advance(s)
  for (const [i, u] of squad.entries())
    if (u.hp > 0) assert.ok(Math.hypot(u.gx - (orders[0].x + orders[0].slots[i].dx), u.gz - (orders[0].z + orders[0].slots[i].dz)) < 1.5)
  orders[1].slots = Array.from({ length: 11 }, () => ({ dx: 0, dz: 0 }))
  assert.ok(!valid(orders), 'too many slots')
})
