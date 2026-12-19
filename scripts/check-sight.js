import { trialSeed } from './seeds.js'
import assert from 'node:assert/strict'
import { advance, create, identified, plan } from '../src/battle.js'

let shots = 0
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
          assert.ok(t?.hp > 0 && t.side !== u.side && identified(u, t, s), label)
          assert.ok(s.tick >= u.readyAt, label)
          shots++
        }
        ammo = rounds
      },
    })
  }
  while (s.winner === -1) advance(s)
}
assert.ok(shots > 0)
console.log('24 complete matches,', shots, 'bot shots with confirmed line of sight')
