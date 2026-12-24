import test from 'node:test'
import assert from 'node:assert/strict'
import { advance, sight, create, wall, cover, firstShell } from '../src/battle.js'
import { collapse, groundAt } from '../src/casualty.js'
import { Marks, strikeFace } from '../src/impacts.js'
import { height } from '../src/ground.js'
import { audio } from '../src/sound.js'
import { match } from '../src/match.js'
import { basePlan } from '../src/orders.js'
import { validPacket } from '../src/lan.js'

test('the bullet, the wound and the LAN event agree on the point of impact', () => {
  const s = create(basePlan(), 71),
    p = s.units[0],
    victim = s.units[25]
  Object.assign(p, { x: 0, z: 5, cd: 0 })
  Object.assign(victim, { x: sight.offset(1), z: -3, hp: 20 })
  // Aim down the current sight line at the chest, including the slope here.
  const pitch = Math.atan((height(victim.x, victim.z) - height(p.x, p.z) - 0.17 - sight.rise(false)) / (p.z - victim.z))
  advance(s, { 0: { x: 0, z: 0, pitch, yaw: 0, zoom: true, fire: true } })
  const [shot, hit] = s.events
  assert.ok(hit.dead)
  assert.equal(hit.tick, victim.death)
  assert.equal(hit.yaw, victim.yaw)
  assert.ok(Math.abs(hit.y + height(hit.x, hit.z) - shot.ey) < 1e-6)
  assert.ok(Math.abs(hit.x - hit.dz * hit.offset - shot.ex) < 1e-6)
  assert.ok(Math.abs(hit.z + hit.dx * hit.offset - shot.ez) < 1e-6)
  const room = match(basePlan())
  const packet = { ...(room.tick() ?? room.tick())[1], events: s.events }
  assert.ok(validPacket(JSON.parse(JSON.stringify(packet)), false))
  for (const field of ['offset', 'power', 'dx', 'dz', 'yaw', 'tick']) {
    assert.ok(!validPacket({ ...packet, events: [{ ...hit, [field]: Infinity }] }, false))
  }
})

test('shell impulse points away from the burst and does not need a shooter', () => {
  const s = create(basePlan(), 11)
  s.tick = firstShell - 1
  s.impact = { x: 0, z: 3 }
  Object.assign(s.units[0], { x: 2, z: 3 })
  advance(s, { 0: { x: 0, z: 0, yaw: 0, pitch: 0 } })
  const hit = s.events.find((e) => e.kind === 'hit' && e.id === 0)
  assert.ok(hit.blast)
  assert.equal(hit.dx, 1)
  assert.equal(hit.dz, 0)
  assert.equal(hit.by, undefined)
})

const field = { surface: () => 0 }
test('falls preserve the authoritative unit and settle identically across render rates', () => {
  const s = create(basePlan(), 71)
  for (const [i, u] of s.units.entries()) {
    Object.assign(u, {
      x: (i % 10) - 5,
      z: 20 + Math.floor(i / 10),
      death: 851 + i,
      hp: 0,
      crouch: !!(i % 2),
      walking: !!(i % 3),
      moveYaw: i * 0.13,
    })
    const before = { ...u }
    const hit = { dx: Math.sin(i), dz: Math.cos(i), power: 1, blast: i % 4 === 0 }
    const sample = collapse(u, hit, field, s.obstacles)
    for (const t of [0, 0.16, 0.47, 0.76, 1, 1.4]) {
      const pose = sample(t)
      for (const v of [pose.hip, pose.neck, ...pose.parts.flatMap((p) => [p.knee, p.foot])]) {
        assert.ok(v.toArray().every(Number.isFinite))
        if (t > 0) assert.ok(v.y >= groundAt(field, v.x, v.z) - 0.001)
      }
      assert.ok(Math.abs(pose.rotation.length() - 1) < 0.001)
      assert.ok(pose.gun.position.toArray().every(Number.isFinite))
    }
    const skipped = collapse(u, hit, field, s.obstacles)(3)
    assert.deepEqual(sample(10).hip, skipped.hip)
    assert.deepEqual(sample(10).neck, skipped.neck)
    assert.deepEqual(u, before)
  }
})

test('a dislodged helmet travels independently and comes to rest above the surface', () => {
  const { units } = create(basePlan(), 12)
  const u = { ...units[0], death: 901, hp: 0, x: 0, z: 12, yaw: 0 }
  const hit = { dx: 1, dz: 0, power: 1 }
  assert.equal(collapse(u, hit, field, [])(1).helmet, undefined)
  const sample = collapse(u, { ...hit, head: true }, field, [])
  const position = (age) => {
    const { helmet, hip } = sample(age)
    return hip.clone().copy(helmet)
  }
  const start = position(0)
  const rest = position(2)
  assert.ok(rest.x > start.x + 0.4)
  assert.ok(rest.y >= groundAt(field, rest.x, rest.z) + 0.09)
  assert.deepEqual(rest, position(3))
})

test('the physical surface controls the nearest scar and a breach removes it', () => {
  const board = cover.find((c) => c.kind === 'timber')
  const face = {}
  const d = wall(board.x, board.top - 0.3, board.z + board.d * 0.5 + 2, 0, 0, -1, 10, [board], face)
  assert.ok(Math.abs(d - 2) < 1e-6)
  assert.equal(face.id, board.id)
  assert.deepEqual(strikeFace(board, board.x, board.top - 0.3, board.z + board.d * 0.5), { x: 0, y: 0, z: 1 })
  const marks = Object.assign(Object.create(Marks.prototype), { field, mesh: {} })
  marks.reset()
  const e = { cover: board.id, id: 2, ex: board.x, ey: board.top - 0.3, ez: board.z + board.d * 0.5 }
  for (let i = 0; i < 600; i++) assert.equal(marks.bullet(e), 'timber')
  assert.equal(marks.spots.length, 220)
  marks.breach([board.id])
  assert.equal(marks.spots.length, 0)
  marks.field = { surface: () => 30 }
  assert.equal(marks.bullet({ ...e, cover: undefined }), 'water')
  assert.equal(marks.spots.length, 0)
})

test('a nearby fatal impact has one delayed landing and leaves listener panic alone', () => {
  const samples = []
  const mix = {
    ...audio,
    active: true,
    enabled: true,
    ctx: { currentTime: 3 },
    bank: {},
    panic: 0,
    voices: 0,
    cryAt: 0,
    strikeAt: 0,
    sample(...args) {
      samples.push(args)
    },
    voice() {},
  }
  const impact = { x: 2, z: -1, y: 1.27, kind: 'hit', id: 5, power: 1, dead: true, head: true }
  for (let i = 0; i < 4; i++) mix.event(impact, { x: 0, z: 0, id: 1 }, 0, [], () => -6)
  assert.equal(mix.panic, 0)
  assert.equal(samples.filter((a) => a[0] === 'wood1' && a[5] > 0.4).length, 1)
  assert.equal(samples.filter((a) => a[0].startsWith('cry')).length, 0)
})
