import test from 'node:test'
import assert from 'node:assert/strict'
import { advance, create, identified, sight, visible, wall } from '../src/battle.js'
import { height, linkX, terrainHit } from '../src/ground.js'
import { flareLight, fogDensity, recognition } from '../src/conditions.js'
import { receive, snapshot } from '../src/protocol.js'
import { audio } from '../src/sound.js'
import { basePlan } from '../src/orders.js'

const still = { x: 0, z: 0, yaw: 0, pitch: 0 }
const barrier = { x: 0, z: 0, w: 4, d: 2, top: 2.8, kind: 'stone' }
function lane() {
  const s = create(basePlan(), 1167)
  const guard = s.units[25],
    player = s.units[0]
  for (const u of s.units) if (u !== guard && u !== player) u.hp = 0
  s.obstacles = []
  s.teams = []
  Object.assign(guard, { x: 0, z: -4, gx: 0, gz: -4, tactic: 'Hold', cd: 0, watch: null, waypoints: [] })
  Object.assign(player, { x: 0, z: 4 })
  return { s, guard, player }
}

test('the first hit can be the top of a wall, even along an axis or starting above it', () => {
  const c = [{ ...barrier, top: 1.5 }]
  assert.equal(wall(0, 2.5, 4, 0, -0.25, -1, 10, c), 4)
  assert.equal(wall(0, 1.75, 0, 0, -0.5, 1, 2, c), 0.5)
  assert.equal(wall(0, 2.5, 4, 0, -0.15, -1, 10, c), 10)
  assert.equal(wall(0, 1, 4, 0, 0, -1, 10, c), 3)
})

test('shallow shots intersect a trench lip between the old terrain samples', () => {
  const x = 0,
    z = 19,
    end = 5
  const y = height(x, z) + sight.eyeHeight(true)
  const result = terrainHit(x, y, z, 0, -0.12, -1, end)
  assert.ok(result > 0 && result < end)
  assert.ok(Math.abs(y - result * 0.12 - height(x, z - result)) < 1e-6)
  assert.equal(terrainHit(x, y, z, 0, 0, 0, end), end)
})

test('a newly hidden soldier loses the lock immediately, even between bot scans', () => {
  const { s, guard, player } = lane()
  const full = guard.ammo
  const notice = () => {
    let n = 0
    while (guard.target === -1 && n < 90) {
      advance(s, { 0: still })
      n++
    }
    return n
  }
  // It takes him a moment to make out what he is looking at.
  assert.ok(notice() > 12)
  assert.equal(guard.target, player.id)
  assert.ok(guard.readyAt > s.tick)
  // Block the exact firing tick. No smoke is present to force a scan.
  guard.readyAt = s.tick
  s.obstacles = [barrier]
  advance(s, { 0: still })
  assert.equal(guard.target, -1)
  assert.equal(guard.ammo, full)
  for (let i = 0; i < 60; i++) advance(s, { 0: still })
  assert.equal(player.hp, 100)
  assert.equal(guard.ammo, full)
  s.obstacles = []
  notice()
  assert.equal(guard.target, player.id)
  assert.equal(guard.ammo, full)
  for (let i = 0; i < 48; i++) advance(s, { 0: still })
  assert.ok(guard.ammo < full)
})

test('a crouch on the trigger tick breaks a lock over low cover', () => {
  const { s, guard, player } = lane()
  const full = guard.ammo
  s.obstacles = [{ ...barrier, top: 1.04 }]
  assert.ok(visible(guard, player, s))
  guard.target = 0
  advance(s, { 0: { ...still, crouch: true } })
  assert.equal(visible(guard, player, s), false)
  assert.equal(guard.target, -1)
  assert.equal(guard.ammo, full)
})

test('quiet flanks stay unseen behind a guard, muzzle flash draws attention but never through walls', () => {
  const { s, guard, player } = lane()
  guard.yaw = 0
  for (let i = 0; i < 30; i++) advance(s, { 0: still })
  assert.equal(guard.target, -1)
  player.recoil = 1
  for (let i = 0; i < 10 && guard.target === -1; i++) {
    player.recoil = 1
    advance(s, { 0: still })
  }
  assert.equal(guard.target, player.id)
  assert.ok(Math.abs(guard.yaw) < 0.7)
  s.obstacles = [barrier]
  assert.equal(identified(guard, player, s), false)
  advance(s, { 0: still })
  assert.equal(guard.target, -1)
})

test('shell dust blocks both views, moves downwind and clears on the same tick on a guest', () => {
  const { s, guard, player } = lane()
  const guest = create(basePlan(), 17)
  s.dust = { x: 0, z: 0, birth: 0 }
  for (const tick of [0, 20, 60, 108]) {
    s.tick = tick
    receive(guest, JSON.parse(JSON.stringify(snapshot(s))))
    assert.equal(visible(guard, player, s), tick === 0 || tick === 108)
    assert.equal(visible(guest.units[25], guest.units[0], guest), visible(guard, player, s))
  }
})

test('fog, movement, stance and illumination influence identification without changing bullet range', () => {
  const t = { x: 0, walking: true }
  const moving = recognition(0, 0, t)
  assert.ok(moving > 12 && moving < 18)
  assert.ok(recognition(0, 0, { ...t, walking: false, crouch: true }) < moving * 0.65)
  assert.ok(recognition(0, 0, { ...t, recoil: 0.4 }) > moving)
  assert.equal(flareLight(366), 1)
  assert.ok(fogDensity(366) < fogDensity(0))
  assert.ok(recognition(0, 366, t) > recognition(0, 366, { ...t, x: 48 }))
})

test('the night stays quiet until somebody meets somebody, and forward deployments make earlier contact', () => {
  function firstShot(orders) {
    const s = create(orders, 700001331)
    while (s.tick < 90 * 30) {
      advance(s)
      if (s.events.some((e) => e.kind === 'shot')) return s.tick / 30
      assert.equal(
        s.events.some((e) => e.kind === 'shell' || e.kind === 'hit'),
        false,
      )
    }
    assert.fail('Nobody met anybody')
  }
  const start = firstShot(basePlan())
  assert.ok(start > 15 && start < 75)
  assert.ok(firstShot(basePlan().map((p) => ({ ...p, z: 27 }))) < start)
})

test('both reserve trenches and their connections provide real elevation cover', () => {
  for (const sign of [-1, 1]) {
    assert.ok(height(0, 32 * sign) < height(0, 28 * sign) - 1)
    assert.ok(height(sign * linkX(-30, 25), 25 * sign) < height(-25 * sign, 25 * sign) - 1)
  }
})

test('a fresh encounter triggers a single pulse and injury takes priority', () => {
  let starts = 0
  const mix = {
    ...audio,
    lastContact: -Infinity,
    ctx: { currentTime: 3 },
    enabled: true,
    active: true,
    panic: 0,
    voice() {
      starts++
    },
  }
  for (const tick of [125, 125, 129, 160, 301]) mix.contact(tick)
  assert.equal(starts, 1)
  mix.contact(700)
  assert.equal(starts, 2)
  mix.panic = 1
  mix.contact(1100)
  assert.equal(starts, 2)
})

test('live fire stops at masonry and cannot hit or suppress around a corner', () => {
  for (const x of [0, 2.1]) {
    const { s, guard, player } = lane()
    s.obstacles = [barrier]
    // Fire straight down -z. The second round clears the corner by 10 cm
    // but the target's centre is screened despite being within 46 cm of it.
    player.x = x
    guard.x = guard.gx = x - 0.31
    player.cd = 0
    s.rng = () => 0.5
    advance(s, {
      0: { ...still, fire: true, zoom: true, yaw: -Math.atan2(sight.offset(1), 30), pitch: -0.05 },
    })
    const shot = s.events.find((e) => e.kind === 'shot')
    if (x === 0) assert.equal(shot.ez, 1)
    else assert.ok(shot.ez < guard.z)
    assert.equal(guard.hp, 100)
    assert.equal(guard.suppression, 0)
  }
})

test('private first-contact whispers rotate without repeats, with a cooldown across transfers', () => {
  const spoken = []
  const mix = {
    ...audio, active: true, panic: 0, lastContact: -Infinity, whispers: {},
    ctx: {
      currentTime: 0,
      createBufferSource: () => ({ playbackRate: {} }),
      createGain: () => ({ gain: {} }),
    },
    voice() {},
    sample() {},
    output(src, node, gain, pan, close, at, duration, offset) {
      assert.equal(close, true)
      assert.equal(src.buffer, this.whispers)
      assert.ok(duration > 0.6 && duration < 2)
      spoken.push(offset)
    },
  }
  for (let i = 0; i < 20; i++) {
    mix.ctx.currentTime = i * 18
    mix.contact(i * 540)
    mix.lastContact = -Infinity
    mix.ctx.currentTime++
    mix.contact(i * 540 + 30)
  }
  assert.equal(spoken.length, 20)
  assert.equal(new Set(spoken.slice(0, 10)).size, 10)
  assert.equal(new Set(spoken.slice(10)).size, 10)
  assert.notEqual(spoken[9], spoken[10])
})
