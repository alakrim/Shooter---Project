import test from 'node:test'
import assert from 'node:assert/strict'
import { create, advance, plan, sizes, distance } from '../src/battle.js'
import { valid } from '../src/match.js'
import { formations } from '../src/formations.js'
import { newCampaign, currentPlan, setup } from '../src/campaign.js'
import {
  defaultSkirmishPlan,
  resizeSlots,
  wouldCycleFollow,
  validDirective,
  describeOrder,
  previewSoldierPath,
} from '../src/tactics.js'
import { watchAt } from '../src/watch.js'

test('defaultSkirmishPlan and all formations validate across every match size 5..50', () => {
  for (const size of sizes) {
    const p = defaultSkirmishPlan(size)
    assert.ok(valid(p), 'defaultSkirmishPlan invalid for size ' + size)
    const s = create(p, 42, size)
    assert.equal(s.counts[0], size)
    assert.equal(s.counts[1], size)
  }
  for (const f of formations) {
    const p = f.orders(25)
    assert.ok(valid(p), f.name + ' invalid')
    const s = create(p, 77, 25)
    assert.equal(s.counts[0], 25)
  }
})

test('individual directive validation enforces bounds, waypoint limits, actions, and follow targets', () => {
  assert.ok(
    validDirective(
      {
        action: 'move',
        flag: 'A',
        via: [
          { x: -30, z: 30 },
          { x: -35, z: 20 },
          { x: -40, z: 10 },
          { x: -45, z: 5 },
        ],
        target: { x: -48, z: 7 },
        follow: { squad: 0, member: 1 },
        low: true,
        label: 'POINT',
      },
      false,
    ),
  )
  // 5 waypoints exceeds max 4
  assert.equal(
    validDirective({
      via: [
        { x: 0, z: 0 },
        { x: 1, z: 0 },
        { x: 2, z: 0 },
        { x: 3, z: 0 },
        { x: 4, z: 0 },
      ],
    }),
    false,
  )
  assert.equal(validDirective({ action: 'charge' }), false)
  assert.equal(validDirective({ target: { x: 200, z: 0 } }), false)
  assert.equal(validDirective({ follow: { squad: 5, member: 0 } }, false), false)
  assert.equal(validDirective({ follow: { squad: 0, member: 10 } }, false), false)
  assert.equal(validDirective({ follow: { ref: 3 } }, true), true)
  assert.equal(validDirective({ follow: { ref: -1 } }, true), false)
})

test('wouldCycleFollow detects self-follow and multi-node cycles', () => {
  const map = new Map([
    ['a', 'b'],
    ['b', 'c'],
  ])
  const get = (k) => map.get(k) ?? null
  assert.equal(wouldCycleFollow('a', 'a', get), true)
  assert.equal(wouldCycleFollow('c', 'a', get), true)
  assert.equal(wouldCycleFollow('b', 'a', get), true)
  assert.equal(wouldCycleFollow('d', 'a', get), false)
})

test('follow escort shadows a living leader and adapts gracefully when leader falls', () => {
  const orders = plan()
  orders[0].tactic = 'Hold'
  orders[0].slots = [
    { dx: 0, dz: 0, order: { action: 'move', via: [{ x: -48, z: 18 }], target: { x: -48, z: 12 } } },
    { dx: 2, dz: 1, order: { follow: { squad: 0, member: 0 } } },
  ]
  assert.ok(valid(orders))
  const s = create(orders, 11, 10)
  const leader = s.units[0],
    follower = s.units[1]
  // Clear enemies so the test focuses purely on movement & follow logic.
  for (const u of s.units) if (u.side === 1) u.hp = 0
  s.obstacles = []
  assert.equal(follower.followId, leader.id)
  for (let i = 0; i < 160; i++) advance(s)
  assert.ok(distance(follower, leader) < 5, 'follower stayed close to moving leader')
  // Leader falls -> follower gracefully drops followId instead of freezing/crashing.
  leader.hp = 0
  advance(s)
  assert.equal(follower.followId, undefined)
})

test('four-stop individual route, retreat fallback, suppress fire, and heal escort work in live combat', () => {
  const orders = plan()
  orders[0].slots = [
    {
      dx: 0,
      dz: 0,
      order: {
        action: 'move',
        via: [
          { x: -40, z: 32 },
          { x: -30, z: 24 },
          { x: -20, z: 16 },
          { x: -10, z: 12 },
        ],
        target: { x: 0, z: 10 },
      },
    },
    {
      dx: 3,
      dz: 0,
      order: { action: 'retreat', target: { x: -50, z: 50 }, low: true },
    },
  ]
  assert.ok(valid(orders))
  const s = create(orders, 23, 10)
  const [runner, retreater] = s.units
  assert.equal(runner.waypoints.length, 4)
  assert.equal(retreater.action, 'retreat')
  assert.equal(retreater.preferLow, true)
  for (const u of s.units) if (u.side === 1) u.hp = 0
  s.obstacles = []
  for (let i = 0; i < 240; i++) advance(s)
  assert.ok(distance(retreater, { x: -50, z: 50 }) < 1.2, 'retreating soldier reached rally point')
  assert.ok(retreater.crouch, 'retreating soldier crouched in cover')
  assert.ok(runner.waypoints.length < 4, 'runner progressed through custom 4-stop route')

  // Suppressing rifleman holds firing post and fires harassing rounds toward clear lane
  const supOrders = plan()
  supOrders[0].slots = [
    { dx: 0, dz: 0, order: { action: 'suppress', target: { x: 0, z: -2 } } },
  ]
  const s2 = create(supOrders, 5, 5)
  const gun = s2.units[0]
  assert.ok(Math.abs(gun.gz - supOrders[0].z) < 1, 'suppressing soldier keeps firing vantage instead of rushing target')
  s2.obstacles = []
  for (const u of s2.units) if (u.side === 1) u.hp = 0
  Object.assign(gun, { x: 0, z: 10, gx: 0, gz: 10, yaw: 0, cd: 0, readyAt: 0 })
  for (let i = 0; i < 90; i++) advance(s2)
  assert.ok(gun.shots > 0, 'explicit suppress order fires toward target lane')

  // Medic heal directive seeks out a wounded ally across 20 m
  const medOrders = plan()
  medOrders[4].slots = [{ dx: 0, dz: 0, order: { action: 'heal' } }]
  const s3 = create(medOrders, 9, 5)
  const medic = s3.units[4],
    hurt = s3.units[0]
  s3.obstacles = []
  for (const u of s3.units) if (u.side === 1) u.hp = 0
  Object.assign(medic, { x: 0, z: 38, gx: 0, gz: 38 })
  Object.assign(hurt, { x: 14, z: 38, gx: 14, gz: 38, hp: 50, tactic: 'Hold' })
  for (let i = 0; i < 180; i++) advance(s3)
  assert.ok(hurt.hp > 50, 'medic crossed to heal wounded ally')
})

test('campaign setup resolves follow links by soldier ref and preserves individual directives', () => {
  const c = newCampaign(123)
  const cp = currentPlan(c)
  const [idA, idB] = Object.keys(cp.posts).map(Number)
  cp.posts[idA].watch = watchAt({ x: -25, z: 32 }, 0.25, true)
  cp.posts[idA].order = { action: 'defend', low: true }
  cp.posts[idB].order = { action: 'heal', follow: { ref: idA } }
  const s = create(setup(c), 44)
  const uA = s.units.find((u) => u.ref === idA)
  const uB = s.units.find((u) => u.ref === idB)
  assert.equal(uA.action, 'defend')
  assert.equal(uB.action, 'heal')
  assert.equal(uB.followId, uA.id)
})

test('resizeSlots trims cleanly and strips dangling follow links', () => {
  const p = defaultSkirmishPlan(50)
  p[0].slots[0].order = { follow: { squad: 0, member: 8 } }
  resizeSlots(p, 5)
  assert.equal(p[0].slots.length, 1)
  assert.equal(p[0].slots[0].order?.follow, undefined)
  assert.ok(valid(p))
})

test('describeOrder and previewSoldierPath format callouts and cover-aware paths cleanly', () => {
  const sq = { x: -46, z: 42, flag: 'A', tactic: 'Advance' }
  const desc = describeOrder(
    { order: { follow: { squad: 0, member: 0 } } },
    sq,
    0,
    () => 'MILLER',
  )
  assert.equal(desc.text, 'FOLLOW MILLER')
  const pv = previewSoldierPath(
    { x: -46, z: 42 },
    { order: { action: 'move', via: [{ x: -40, z: 25 }], target: { x: -48, z: 7 } } },
    sq,
    0,
    [{ x: -46, z: 42 }],
  )
  assert.ok(pv.points.length >= 2)
  assert.equal(pv.style, 'custom')
})
