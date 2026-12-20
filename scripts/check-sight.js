import { trialSeed } from './seeds.js'
import assert from 'node:assert/strict'
import { weapons } from '../src/arsenal.js'
import { height } from '../src/ground.js'
import { advance, create, identified, plan, sight, trace } from '../src/battle.js'

let shots = 0,
  area = 0
for (let i = 0; i < 24; i++) {
  const seed = trialSeed(i)
  const s = create(plan(), seed)
  for (const u of s.units) {
    // At the end of a tick the intended target may already have moved,
    // crouched or died. Sample at the instant a round leaves the weapon.
    let ammo = u.ammo
    Object.defineProperty(u, 'ammo', {
      get: () => ammo,
      set(rounds) {
        if (rounds < ammo) {
          const t = s.units[u.target]
          const label = `seed ${seed}, tick ${s.tick}, soldier ${u.id}, target ${u.target}`
          assert.ok(s.tick >= u.readyAt, label)
          // The campaign branch introduced suppression without an individual
          // target. Check for a fresh squad report and an unobstructed path
          // up to its last 2.5 m, where rounds may impact the parapet.
          if (u.target === -1) {
            const w = weapons[u.weapon]
            assert.ok(!u.crouch && (w.auto || u.suppression >= 0.05), label)
            const y = height(u.x, u.z) + sight.eyeHeight(false)
            assert.ok(
              s.intel[u.side].some((c) => {
                const x = c.x - u.x,
                  z = c.z - u.z,
                  d = Math.hypot(x, z)
                if (s.tick - c.tick > 150 || d < 5 || d > w.range) return false
                const offset = Math.atan2(x, -z) - u.yaw
                if (Math.abs(Math.atan2(Math.sin(offset), Math.cos(offset))) > 0.2) return false
                return (
                  trace(u.x, y, u.z, x / d, (height(c.x, c.z) + 1.05 - y) / d, z / d, d, s.obstacles) >=
                  d - 2.5
                )
              }),
              label,
            )
            area++
            return
          }
          assert.ok(t?.hp > 0 && t.side !== u.side && identified(u, t, s), label)
          shots++
        }
        ammo = rounds
      },
    })
  }
  while (s.winner === -1) advance(s)
}
assert.ok(shots > 0)
console.log(
  '24 complete matches,',
  shots,
  'direct shots with confirmed line of sight,',
  area,
  'suppression shots at reported positions',
)
