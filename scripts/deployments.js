import { trialSeed } from './seeds.js'
import { advance, create, step } from '../src/battle.js'
import { formations } from '../src/formations.js'
import { route, objectives } from '../src/navigation.js'

const trials = 24
const results = []
for (const plan of formations) {
  let wins = 0,
    first = 0,
    time = 0
  const owned = [0, 0, 0],
    shots = [0, 0, 0]
  for (let i = 0; i < trials; i++) {
    const s = create(plan.orders(), trialSeed(i))
    let opened = false
    while (s.winner === -1) {
      advance(s)
      for (const e of s.events) {
        if (e.kind !== 'shot') continue
        if (!opened) {
          first += s.tick * step
          opened = true
        }
        shots[objectives.indexOf(route(e))]++
      }
    }
    wins += +(s.winner === 0)
    time += s.tick * step
    s.flags.forEach((f, j) => (owned[j] += f.held[0] * step))
  }
  const mean = (n) => +(n / trials).toFixed(1)
  results.push({
    plan: plan.name,
    trials,
    wins,
    seconds: mean(time),
    firstShot: mean(first),
    quarry: mean(owned[0]),
    relay: mean(owned[1]),
    mill: mean(owned[2]),
    outsideRelay: Math.round((100 * (shots[0] + shots[2])) / shots.reduce((a, b) => a + b)) + '%',
  })
}
console.log('Mean seconds held by blue. Shots assigned to the closest flag to the shooter, both sides.')
console.table(results)
