import test from 'node:test'
import assert from 'node:assert/strict'
import { create, advance, sizes, roles, distance } from '../src/battle.js'
import { match } from '../src/match.js'
import { basePlan } from '../src/orders.js'
import { validPacket } from '../src/lan.js'
import { receive } from '../src/protocol.js'
import { report } from '../src/report.js'

test('all ten match sizes can host, join, swap and report the correct squad totals', () => {
  for (const size of sizes) {
    const game = match(basePlan(size), size)
    const [host, guest] = game.initial()
    const s = create(host.start, 7, host.state.size, { mode: host.state.mode })
    assert.ok(validPacket(guest, true))
    assert.equal(validPacket(guest, true, size + 5), false)
    assert.deepEqual(host.state.alive, [size, size])
    assert.ok(host.id < size && guest.id < size && host.id !== guest.id)
    game.input(0, { id: host.id, swap: true })
    game.input(1, { id: guest.id, frag: true, smoke: true, crouch: true, zoom: true })
    game.tick()
    const packet = game.tick()[0]
    assert.ok(validPacket(packet, false, size))
    assert.notEqual(packet.id, host.id)
    assert.notEqual(packet.id, guest.id)
    receive(s, JSON.parse(JSON.stringify(packet.state)))
    assert.equal(s.grenades.length, 1)
    assert.equal(s.screens.length, 1)
    assert.ok(s.units[guest.id].crouch)
    assert.equal(s.units[guest.id].frag, 0)
    assert.equal(s.units.length, size * 2)
    s.winner = 0
    const squad = size / roles.length
    assert.equal(report(s, 0).split(squad + ' of ' + squad + '</td>').length - 1, 5)
    packet.state.units.pop()
    assert.ok(!validPacket(packet, false, size))
  }
})
test('grenade fuse, blast cover and inventory are authoritative', () => {
  const s = create(basePlan(), 17)
  const u = s.units[0],
    victim = s.units[25],
    hidden = s.units[26]
  Object.assign(u, { x: 0, z: 30 })
  const controls = { 0: { x: 0, z: 0, yaw: 0, pitch: -0.17, frag: true } }
  for (let i = 0; i < 51; i++) advance(s, controls)
  assert.equal(s.grenades.length, 1)
  const g = s.grenades[0]
  assert.ok(distance(g, u) > 6)
  Object.assign(victim, { x: g.x + 0.8, z: g.z })
  Object.assign(hidden, { x: g.x - 2, z: g.z })
  s.obstacles = [{ x: g.x - 1, z: g.z, w: 0.25, d: 4, top: 9 }]
  advance(s, controls)
  assert.equal(s.grenades.length, 0)
  assert.equal(victim.hp, 0)
  assert.equal(u.kills, 1)
  assert.equal(hidden.hp, 100)
  assert.ok(s.events.some((e) => e.kind === 'shell' && e.frag))
})
test('a close wall stops a thrown grenade', () => {
  const s = create(basePlan(), 17)
  Object.assign(s.units[0], { x: 0, z: 32 })
  s.obstacles = [{ x: 0, z: 30, w: 4, d: 1, top: 5 }]
  for (let i = 0; i < 40; i++) advance(s, { 0: { x: 0, z: 0, yaw: 0, pitch: 0, frag: true } })
  assert.ok(s.grenades[0].z >= 30.5)
})
