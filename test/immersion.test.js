import test from 'node:test'
import assert from 'node:assert/strict'
import { advance, blastShielded, cover, create, firstShell, shellTick, fuze, sight } from '../src/battle.js'
import { height } from '../src/ground.js'
import { flyby } from '../src/sound.js'
import { foley } from '../src/foley.js'
import { footfall, limbs, solveLeg, stepPose } from '../src/stride.js'
import { rainfall } from '../src/weather.js'
import { basePlan } from '../src/orders.js'

const still = { x: 0, z: 0, yaw: 0, pitch: 0, crouch: false }
test('a standing soldier behind stone takes less blast damage, a breached wall no longer protects', () => {
  const shot = (z, crouch = false) => {
    const s = create(basePlan(), 17)
    const p = s.units[0]
    Object.assign(p, { x: 12, z: -5.95 })
    s.tick = firstShell - 1
    s.impact = { x: 12, z }
    assert.ok(blastShielded(s.impact, p, cover))
    assert.ok(!blastShielded(s.impact, p, []))
    advance(s, { 0: { ...still, crouch } })
    return { lost: 100 - p.hp, suppression: p.suppression, breached: s.destroyed.includes(8) }
  }
  const blocked = shot(-10.85),
    duck = shot(-10.85, true),
    exposed = shot(-10.55)
  assert.equal(blocked.breached, false)
  assert.equal(exposed.breached, true)
  assert.ok(blocked.lost < exposed.lost * 0.26)
  assert.ok(duck.lost < blocked.lost * 0.5)
  assert.ok(blocked.suppression < exposed.suppression)
})
test('warnings repeat on the shared match clock and nearby bots brace', () => {
  const s = create(basePlan(), 17)
  s.tick = firstShell - 51
  s.broke = 1
  advance(s)
  assert.ok(s.impact)
  assert.equal(fuze(s.tick), 50 / 30)
  assert.equal(fuze(shellTick(1) - 50), 50 / 30)
  s.tick = firstShell - 5
  const p = s.units[12]
  s.impact = { x: p.x, z: p.z }
  advance(s)
  assert.ok(p.crouch)
  while (s.tick < firstShell) advance(s)
  assert.ok(p.hp > 0 && p.hp < 100)
  assert.equal(s.impact, null)
  assert.equal(fuze(s.tick), 0)
})
test('artillery runs 15% faster after the quiet opening and every impact has one warning', () => {
  assert.equal(firstShell, 705)
  assert.equal(shellTick(23), firstShell + 20 * 233)
  const s = create(basePlan(), 24, 5)
  s.drill = true
  s.broke = 1
  let count = 0
  for (let tick = firstShell - 51; tick <= 180 * 30; tick++) {
    const left = shellTick(count) - tick
    assert.ok(Math.abs(fuze(tick) - left / 30) < 1e-10)
    if (left > 50) continue
    // Sample the host clock even after an ordinary match would end.
    s.tick = tick - 1
    s.winner = -1
    advance(s)
    const strikes = s.events.filter((e) => e.kind === 'shell' && !e.frag)
    assert.equal(strikes.length, left ? 0 : 1)
    assert.equal(!!s.impact, left > 0)
    if (!left) count++
  }
  assert.equal(count, 24)
})
test('locked movement cannot march in place, planted foot offsets cancel motion', () => {
  const s = create(basePlan(), 7)
  const p = s.units[0]
  Object.assign(p, { x: 45, z: 14.82 })
  for (let i = 0; i < 20; i++) advance(s, { 0: { ...still, z: 1 } })
  assert.equal(p.walking, false)
  assert.equal(footfall(p), 0)
})
test('two rigid links always reach the ground they are given', () => {
  const leg = {}
  for (const t of [0, 0.28, 0.46, 0.66]) {
    stepPose(t * Math.PI, 1, 1.02, 1, leg)
    assert.equal(leg.lift, 0)
    assert.ok(Math.abs(leg.forward + 1.02 * t - 0.34 * 1.02) < 1e-6)
  }
  const { thigh, shin } = limbs
  for (const drop of [0.34, 0.58, 0.69]) {
    solveLeg(drop, 0.17, leg)
    assert.ok(Math.abs(thigh * Math.sin(leg.upper) + shin * Math.sin(leg.lower) - 0.17) < 0.00001)
    assert.ok(Math.abs(thigh * Math.cos(leg.upper) + shin * Math.cos(leg.lower) - drop) < 0.00001)
  }
})
test('bullet cracks follow the near ear, finite path and relative height', () => {
  const p = { x: 0, z: 0 },
    y = height(0, 0) + sight.eyeHeight(false)
  const e = { x: 0.5, y, z: -8, ex: 0.5, ey: y, ez: 6 }
  assert.ok(flyby(e, p, 0).pan > 0.7)
  assert.ok(flyby(e, p, Math.PI).pan < -0.7)
  assert.equal(flyby({ ...e, ez: -0.2 }, p, 0), null)
  assert.equal(flyby({ ...e, y: y + 2, ey: y + 2 }, p, 0), null)
  assert.equal(flyby({ ...e, ez: -8 }, p, 0), null)
})
test('weather stays in range and synthesized samples are finite, audible and fade out', () => {
  for (let tick = 0; tick <= 5400; tick++) assert.ok(rainfall(tick) >= 0 && rainfall(tick) <= 1)
  const clips = foley({
    createBuffer(_, n) {
      const data = new Float32Array(n)
      return { getChannelData: () => data }
    },
  })
  for (const clip of Object.values(clips)) {
    const samples = clip.getChannelData(0)
    assert.ok(samples.every(Number.isFinite))
    assert.ok(samples.some((v) => Math.abs(v) > 0.04))
    assert.ok(Math.abs(samples.at(-1)) < 0.01)
  }
})
