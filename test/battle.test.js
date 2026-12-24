import { height } from '../src/ground.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { advance, sight, assign, create, move, wall, roles, weapons } from '../src/battle.js'
import { basePlan } from '../src/orders.js'

test('all five roles deploy in groups of five, one player, no enemy or dead swaps', () => {
  const s = create(basePlan(), 17)
  assert.equal(s.units.length, 50)
  for (const side of [0, 1])
    for (let role = 0; role < roles.length; role++)
      assert.equal(s.units.filter((u) => u.role === role && u.side === side).length, 5)
  const p = assign(s)
  assert.ok(p >= 0 && p < 25)
  for (const u of s.units) if (!u.side && u.id !== p) u.hp = 0
  assert.equal(assign(s, [p]), -1)
  assert.equal(assign(s), p)
})

test('parapets stop bodies and low shots, standing shots clear sandbags', () => {
  const p = { x: 45, z: 16 }
  move(p, 0, -1.3)
  assert.ok(p.z >= 14.8)
  assert.equal(wall(45, 0.9 + height(45, 14), 16, 0, 0, -1, 6), 1.5)
  assert.equal(wall(45, 1.55 + height(45, 14), 16, 0, 0, -1, 6), 6)
})

test('manual trigger hits an enemy, respects fire delay and reloads', () => {
  const s = create(basePlan(), 71)
  const p = s.units[0],
    victim = s.units[25]
  Object.assign(p, { x: 0, z: 5, cd: 0 })
  Object.assign(victim, { x: sight.offset(1), z: -3, hp: 20 })
  // Aim down the current sight line at the chest, including the slope here.
  const pitch = Math.atan((height(victim.x, victim.z) - height(p.x, p.z) - 0.17 - sight.rise(false)) / (p.z - victim.z))
  const control = { 0: { x: 0, z: 0, pitch, yaw: 0, zoom: true, fire: true } }
  advance(s, control)
  assert.equal(victim.hp, 0)
  assert.equal(s.alive[1], 24)
  assert.equal(p.kills, 1)
  const full = weapons[p.weapon].magazine
  advance(s, control)
  assert.equal(p.ammo, full - 1)
  Object.assign(control[0], { fire: false, reload: true })
  advance(s, control)
  assert.ok(p.load > 0.25)
  control[0].reload = false
  for (let i = 0; i < 60; i++) advance(s, control)
  assert.equal(p.ammo, full)
})

test('medics restore injured allies within five metres', () => {
  const s = create(basePlan(), 11)
  const p = s.units[20],
    t = s.units[21]
  t.hp = 44
  Object.assign(t, { x: p.x + 2, z: p.z })
  s.tick = 29
  advance(s)
  assert.equal(t.hp, 54)
  assert.equal(t.aid, 30)
  assert.equal(p.hp, 100)
})

test('seeded battles differ, finish, and preserve troop counts', () => {
  const ends = []
  for (const seed of [0, 451, 902]) {
    const s = create(basePlan(), seed)
    while (s.winner === -1 && s.tick < 10800) advance(s)
    assert.ok(s.winner >= 0)
    for (const side of [0, 1]) {
      assert.equal(s.alive[side], s.units.filter((u) => u.side === side && u.hp > 0).length)
    }
    for (const u of s.units) assert.ok(Number.isFinite(u.x + u.z))
    ends.push([s.tick, ...s.units.map((u) => u.kills)].join())
  }
  assert.equal(new Set(ends).size, 3)
})
