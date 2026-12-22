import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import * as T from 'three'
import { bone, drive, newMotion, Rig, stand } from '../src/skeleton.js'
import { strideLength } from '../src/stride.js'

const b = await readFile(new URL('../src/assets/soldier0.bin', import.meta.url))
const header = JSON.parse(b.subarray(4, 4 + b.readUInt32LE(0)))
const rig = new Rig(header.joints, header.parents)
const guns = await readFile(new URL('../src/assets/guns.bin', import.meta.url))
const lebel = JSON.parse(guns.subarray(4, 4 + guns.readUInt32LE(0))).lebel

function march(v, { crouch = false, seconds = 4, want = {} } = {}) {
  const u = { id: 0, x: 0, z: 0, yaw: 0, cycle: 0, walking: v > 0, sprinting: v > 5, crouch, suppression: 0, recoil: 0, load: 0, jam: 0, hp: 100 }
  const g = newMotion(u),
    dt = 1 / 60,
    out = { gunP: new T.Vector3(), gunQ: new T.Quaternion() },
    frames = []
  for (let i = 0; i < seconds * 60; i++) {
    u.z -= v * dt
    if (v) u.cycle += (Math.PI * v * dt) / strideLength(crouch, v)
    g.dt = dt
    drive(g, u, dt, want)
    stand(rig, g, u, { ground: () => 0, gun: lebel, time: i * dt, out })
    if (i > 90)
      frames.push({
        feet: ['toeL', 'toeR'].map((n) => rig.p[bone[n]].clone()),
        heels: ['footL', 'footR'].map((n) => rig.p[bone[n]].clone()),
        planted: g.feet.map((f) => !f.air),
        hands: ['handL', 'handR'].map((n) => rig.p[bone[n]].clone()),
        head: rig.p[bone.head].clone(),
        gun: out.gunP.clone(),
        u: { ...u },
      })
  }
  return frames
}

test('a planted boot stays where it was put, at a walk, a run and a crouch', () => {
  for (const [v, crouch] of [[1.6, false], [3.6, false], [1.3, true]]) {
    const frames = march(v, { crouch })
    let slid = 0,
      passed = 0,
      steps = 0
    for (const side of [0, 1])
      for (let i = 1; i < frames.length; i++) {
        if (!frames[i].planted[side] || !frames[i - 1].planted[side]) {
          steps += +frames[i].planted[side]
          continue
        }
        // A boot rolls from heel to toe: one of the two is always still.
        const moved = (part) => Math.hypot(frames[i - 1][part][side].x - frames[i][part][side].x, frames[i - 1][part][side].z - frames[i][part][side].z)
        slid += Math.min(moved('feet'), moved('heels'))
        passed += v / 60
      }
    // The body moves on by v / 60 a frame. A planted boot must not follow.
    assert.ok(slid < passed * 0.1, v + ' m/s slid ' + slid + ' of ' + passed)
    assert.ok(steps >= 4, 'steps ' + steps)
  }
})
test('no pose ever breaks: finite bones, hands on the weapon, head above the hips', () => {
  for (const [v, crouch] of [[0, false], [0, true], [1.6, false], [3.6, false], [6, false]])
    for (const want of [{}, { ready: 1 }, { ready: 1, wantAim: 1 }])
      for (const f of march(v, { crouch, want, seconds: 2.5 })) {
        for (const p of [...f.feet, ...f.hands, f.head, f.gun]) assert.ok(Number.isFinite(p.x + p.y + p.z))
        assert.ok(f.head.y > (crouch ? 0.7 : 1.15) && f.head.y < 1.8, 'head ' + f.head.y)
        assert.ok(f.hands[1].distanceTo(f.gun) < 0.35, 'grip ' + f.hands[1].distanceTo(f.gun))
      }
})

test('the firing hand visits the belt, retrieves ammunition and returns to the stock', async () => {
  const { weapons, reloadTime } = await import('../src/arsenal.js')
  for (const kind of ['box', 'clip', 'single']) {
    const weapon = weapons.findIndex((w) => w.reload === kind)
    const w = weapons[weapon]
    const u = { id: 1, x: 0, z: 0, yaw: 0.8, cycle: 0, walking: false, crouch: false,
      suppression: 0, recoil: 0, load: 0, jam: 0, hp: 100, weapon, ammo: 0, handling: 1.12 }
    const g = newMotion(u)
    const out = { gunP: new T.Vector3(), gunQ: new T.Quaternion() }
    const cycle = kind === 'clip' ? w.clipTime : reloadTime(w, 0)
    for (const progress of [0.1, 0.4, 0.6, 0.9]) {
      u.load = (reloadTime(w, 0) - progress * cycle) / u.handling
      g.dt = 1 / 30
      drive(g, u, g.dt, {})
      stand(rig, g, u, { ground: () => 0, gun: lebel, time: progress, out })
      const right = rig.p[bone.handR]
      assert.equal(out.pickup, progress === 0.4 || progress === 0.6)
      if (progress === 0.4) assert.ok(right.y - rig.p[bone.pelvis].y < 0.3)
      if (progress === 0.9) assert.ok(right.distanceTo(out.gunP) < 0.3)
    }
  }
})

test('boots clear one another and complete their swing without snapping to the next step', () => {
  for (const [speed, crouch] of [[1.6, false], [3.6, false], [1.3, true], [6, false]]) {
    const frames = march(speed, { crouch })
    for (let i = 1; i < frames.length; i++) {
      const { heels } = frames[i]
      // Separation includes the width of both half-soles in the bind pose.
      assert.ok(heels[1].x - heels[0].x > 0.16)
      for (const side of [0, 1]) {
        assert.ok(heels[side].y > 0 && heels[side].y < 0.48)
        assert.ok(heels[side].distanceTo(frames[i - 1].heels[side]) < 0.08 + speed / 36)
      }
    }
  }
})
