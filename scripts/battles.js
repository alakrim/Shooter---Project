// Plays whole battles without a player and prints how they go, one row for
// each kind: npm run battles [battles of each kind] [men a side]
// Every direct shot is checked on the way: he must be able to see his man.
import assert from 'node:assert/strict'
import { advance, create, identified, step } from '../src/battle.js'
import { random } from '../src/ground.js'
import { objectives } from '../src/navigation.js'
import { basePlan, holdPlan, raidPlan, takePlan } from '../src/orders.js'

const trials = Number(process.argv[2]) || 8,
  size = Number(process.argv[3]) || 25
const kinds = [
  ['bases', null, basePlan(size)],
  ['raid', null, raidPlan(size)],
  ['hold', null, holdPlan(size)],
  ...objectives.flatMap((o) => [
    ['hold', o.name, holdPlan(size, o.name)],
    ['take', o.name, takePlan(size, o.name)],
  ]),
]
const rng = random(1066)
const seeds = Array.from({ length: trials }, () => Math.floor(rng() * 2 ** 32))

// The round leaves in the middle of a tick. By the end of it the target may
// have ducked, so look at the moment the magazine goes down.
function watchShots(s) {
  for (const u of s.units) {
    let ammo = u.ammo
    Object.defineProperty(u, 'ammo', {
      get: () => ammo,
      set(rounds) {
        const t = rounds < ammo && s.units[u.target]
        if (t) assert.ok(s.tick >= u.readyAt && t.hp > 0 && t.side !== u.side && identified(u, t, s), `soldier ${u.id} fired at a man he cannot see`)
        ammo = rounds
      },
    })
  }
}
let ticks = 0,
  time = 0
const rows = kinds.map(([mode, place, orders]) => {
  const wins = [0, 0, 0]
  let contact = 0,
    seconds = 0,
    blue = 0,
    red = 0
  for (const seed of seeds) {
    const s = create(orders, seed, size, { mode, place })
    watchShots(s)
    let first = 0
    const start = performance.now()
    while (s.winner === -1) {
      advance(s)
      if (!first && s.events.some((e) => e.kind === 'shot')) first = s.tick
    }
    time += performance.now() - start
    ticks += s.tick
    wins[s.winner]++
    contact += first * step
    seconds += s.tick * step
    blue += s.alive[0]
    red += s.alive[1]
  }
  const mean = (n) => +(n / trials).toFixed(1)
  return { battle: place ? mode + ' ' + place : mode, won: wins[0], lost: wins[1], drawn: wins[2], 'first shot (s)': mean(contact), 'length (s)': mean(seconds), 'ours left': mean(blue), 'theirs left': mean(red) }
})
console.log(`${trials} battles of each kind, ${size} a side`)
console.table(rows)
console.log((time / ticks).toFixed(3) + ' ms per tick')
